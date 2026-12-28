import { NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { isAdminAuthenticated } from "@/lib/admin/admin-session";
import { getAdminSupabase } from "@/lib/admin/supabase-admin";

export const runtime = "nodejs";

const BUCKET_NAME = "worker-media";
const MAX_FILE_SIZE = 32 * 1024 * 1024; // 32MB (ImgBB free limit)

function isValidUuid(val: unknown): val is string {
  return (
    typeof val === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      val.trim()
    )
  );
}

async function uploadToImgBB(
  file: File,
  apiKey: string
): Promise<{ url: string; deleteUrl?: string }> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const base64Image = buffer.toString("base64");

  const form = new FormData();
  form.append("image", base64Image);
  const cleanName = (file.name || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 48);
  if (cleanName) {
    form.append("name", cleanName);
  }

  const res = await fetch(
    `https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      body: form,
    }
  );

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.success || !json?.data) {
    throw new Error(json?.error?.message || "ImgBB upload failed");
  }

  const directUrl =
    json.data.display_url || json.data.url || json.data.image?.url;
  if (!directUrl) {
    throw new Error("ImgBB did not return an image URL");
  }

  return {
    url: directUrl,
    deleteUrl: json.data.delete_url || undefined,
  };
}

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json(
      { success: false, error: "Expected multipart/form-data" },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { success: false, error: "Image file is required" },
      { status: 400 }
    );
  }

  const mime = file.type || "application/octet-stream";
  const isImage =
    mime.startsWith("image/") ||
    /\.(jpe?g|png|gif|webp|bmp|svg|avif|heic|heif|ico|jfif|tiff?)$/i.test(
      file.name || ""
    );

  if (!isImage) {
    return NextResponse.json(
      { success: false, error: "Only image files are allowed" },
      { status: 400 }
    );
  }

  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { success: false, error: "Image exceeds 32MB limit" },
      { status: 400 }
    );
  }

  const imgbbKey = String(process.env.IMGBB_API_KEY ?? "").trim();
  if (imgbbKey) {
    try {
      const uploaded = await uploadToImgBB(file, imgbbKey);
      return NextResponse.json({
        success: true,
        data: {
          url: uploaded.url,
          delete_url: uploaded.deleteUrl ?? null,
          provider: "imgbb",
        },
      });
    } catch (err) {
      console.warn(
        "[Admin ImgBB fallback to storage]",
        err instanceof Error ? err.message : err
      );
    }
  }

  // Fallback to Supabase Storage if IMGBB_API_KEY is unset or ImgBB rejects format
  const rawUserId = formData.get("user_id");
  const targetFolder = isValidUuid(rawUserId)
    ? String(rawUserId).trim()
    : "admin";
  const admin = getAdminSupabase();

  const { error: bucketErr } = await admin.storage.getBucket(BUCKET_NAME);
  if (bucketErr) {
    const { error: createErr } = await admin.storage.createBucket(BUCKET_NAME, {
      public: true,
      fileSizeLimit: MAX_FILE_SIZE,
    });
    if (
      createErr &&
      !String(createErr.message || "").toLowerCase().includes("already exists")
    ) {
      return NextResponse.json(
        { success: false, error: createErr.message },
        { status: 500 }
      );
    }
  }

  const ext =
    (file.name.split(".").pop() || "png")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toLowerCase() || "png";
  const objectPath = `${targetFolder}/enrollment-letter/${Date.now()}-${uuidv4()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: uploadErr } = await admin.storage
    .from(BUCKET_NAME)
    .upload(objectPath, buffer, {
      contentType: mime,
      upsert: true,
    });

  if (uploadErr) {
    return NextResponse.json(
      { success: false, error: uploadErr.message },
      { status: 500 }
    );
  }

  const { data: publicData } = admin.storage
    .from(BUCKET_NAME)
    .getPublicUrl(objectPath);

  return NextResponse.json({
    success: true,
    data: {
      url: publicData.publicUrl,
      path: objectPath,
      bucket: BUCKET_NAME,
      provider: "supabase",
    },
  });
}
