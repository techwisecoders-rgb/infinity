import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/admin-session";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 32 * 1024 * 1024; // 32MB (ImgBB free limit)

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

  // All images MUST upload to ImgBB only (never directly to Supabase Storage)
  const imgbbKey = String(process.env.IMGBB_API_KEY ?? "").trim();
  if (!imgbbKey) {
    return NextResponse.json(
      {
        success: false,
        error: "IMGBB_API_KEY is not configured. Images can only be uploaded to ImgBB.",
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
    const msg = err instanceof Error ? err.message : "ImgBB upload failed";
    return NextResponse.json({ success: false, error: msg }, { status: 502 });
  }
}
