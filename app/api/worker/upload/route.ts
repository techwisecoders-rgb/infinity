import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { v4 as uuidv4 } from "uuid";

const BUCKET_NAME = "worker-media";
const MAX_FILE_SIZE = 32 * 1024 * 1024; // 32MB (ImgBB free limit)
const MAX_VIDEO_SIZE = 100 * 1024 * 1024; // 100MB for direct video uploads
const ALLOWED_FOLDERS = new Set(["profile", "cover", "resume", "works", "banner", "requests", "view-only"]);

function isValidUuid(val: unknown): val is string {
  return typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}

async function uploadToImgBB(file: File, apiKey: string): Promise<{ url: string; deleteUrl?: string }> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const base64Image = buffer.toString("base64");

  const form = new FormData();
  form.append("image", base64Image);
  const cleanName = (file.name || "").replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
  if (cleanName) {
    form.append("name", cleanName);
  }

  const res = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    body: form,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.success || !json?.data) {
    throw new Error(json?.error?.message || "ImgBB upload failed");
  }

  const directUrl = json.data.display_url || json.data.url || json.data.image?.url;
  if (!directUrl) {
    throw new Error("ImgBB did not return an image URL");
  }

  return {
    url: directUrl,
    deleteUrl: json.data.delete_url || undefined,
  };
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const [authRes, formData] = await Promise.all([
    supabase.auth.getUser(),
    request.formData().catch(() => null),
  ]);
  const {
    data: { user },
    error: authError,
  } = authRes;

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  if (!formData) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_FORM", message: "Expected multipart/form-data" } },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "File is required" } },
      { status: 400 }
    );
  }

  const mime = file.type || "application/octet-stream";
  const isImage = mime.startsWith("image/") || /\.(jpe?g|png|gif|webp|bmp|svg|avif|heic|heif|ico|jfif|tiff?)$/i.test(file.name || "");
  const isVideo = mime.startsWith("video/");
  const sizeLimit = isVideo ? MAX_VIDEO_SIZE : MAX_FILE_SIZE;

  if (file.size > sizeLimit) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: isVideo ? "Video exceeds 100MB limit" : "File exceeds 32MB limit" } },
      { status: 400 }
    );
  }

  if (!isImage && !isVideo && mime !== "application/pdf") {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Only image, video, and PDF files are allowed" } },
      { status: 400 }
    );
  }

  // All images MUST upload to ImgBB only (never directly to Supabase Storage)
  if (isImage) {
    const imgbbKey = String(process.env.IMGBB_API_KEY ?? "").trim();
    if (!imgbbKey) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "IMGBB_CONFIG_ERROR",
            message: "IMGBB_API_KEY is not configured. Images can only be uploaded to ImgBB.",
          },
        },
        { status: 500 }
      );
    }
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
      const msg = err instanceof Error ? err.message : "ImgBB image upload failed";
      return NextResponse.json(
        { success: false, error: { code: "IMGBB_UPLOAD_ERROR", message: msg } },
        { status: 502 }
      );
    }
  }

  // Non-image files (e.g. PDF resumes)
  const rawFolder = String(formData.get("folder") ?? "works").trim().toLowerCase();
  const folder = ALLOWED_FOLDERS.has(rawFolder) ? rawFolder : "works";
  const rawUserId = formData.get("user_id");
  const targetUserId = isValidUuid(rawUserId) ? String(rawUserId).trim() : user.id;

  const admin = createAdminClient();
  const { error: bucketErr } = await admin.storage.getBucket(BUCKET_NAME);
  if (bucketErr) {
    const { error: createErr } = await admin.storage.createBucket(BUCKET_NAME, {
      public: true,
      fileSizeLimit: MAX_FILE_SIZE,
    });
    if (createErr && !String(createErr.message || "").toLowerCase().includes("already exists")) {
      return NextResponse.json(
        { success: false, error: { code: "STORAGE_ERROR", message: createErr.message } },
        { status: 500 }
      );
    }
  }

  const ext = (file.name.split(".").pop() || "pdf").replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "pdf";
  const objectPath = `${targetUserId}/${folder}/${Date.now()}-${uuidv4()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: uploadErr } = await admin.storage
    .from(BUCKET_NAME)
    .upload(objectPath, buffer, {
      contentType: mime,
      upsert: true,
    });

  if (uploadErr) {
    return NextResponse.json(
      { success: false, error: { code: "STORAGE_ERROR", message: uploadErr.message } },
      { status: 500 }
    );
  }

  const { data: publicData } = admin.storage.from(BUCKET_NAME).getPublicUrl(objectPath);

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
