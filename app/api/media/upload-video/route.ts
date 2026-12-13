import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { v4 as uuidv4 } from "uuid";

const BUCKET_NAME = "post-videos";
const MAX_VIDEO_SIZE = 50 * 1024 * 1024; // 50MB

const ALLOWED_MIME_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-msvideo",
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const rl = checkRateLimit(`upload-video:${user.id}`, 20, 60_000);
  if (!rl.allowed) return await rateLimitedResponse(rl.retryAfterSeconds);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_FORM", message: "Expected multipart/form-data" } },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Video file is required" } },
      { status: 400 }
    );
  }

  if (file.size > MAX_VIDEO_SIZE) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Video exceeds 50MB limit" } },
      { status: 400 }
    );
  }

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Unsupported video type" } },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const ownerId = user.id;
  let uploadedUrl: string | null = null;

  try {
    const { data: buckets } = await admin.storage.listBuckets();
    if (!buckets?.some((b) => b.name === BUCKET_NAME)) {
      await admin.storage.createBucket(BUCKET_NAME, { public: true }).catch(() => {});
    }
    const ext = (file.name.split(".").pop() || "mp4").replace(/[^a-zA-Z0-9]/g, "");
    const path = `${ownerId}/${Date.now()}-${uuidv4()}.${ext}`;
    const buf = Buffer.from(await file.arrayBuffer());
    const { error } = await admin.storage.from(BUCKET_NAME).upload(path, buf, {
      contentType: file.type || "video/mp4",
      upsert: false,
    });
    if (!error) {
      const { data: pub } = admin.storage.from(BUCKET_NAME).getPublicUrl(path);
      if (pub?.publicUrl) uploadedUrl = pub.publicUrl;
    }
  } catch {}

  if (!uploadedUrl && file.size <= 4 * 1024 * 1024) {
    const buf = Buffer.from(await file.arrayBuffer());
    uploadedUrl = `data:${file.type || "video/mp4"};base64,${buf.toString("base64")}`;
  }

  if (!uploadedUrl) {
    return NextResponse.json(
      { success: false, error: { code: "UPLOAD_ERROR", message: "Could not upload video" } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data: { url: uploadedUrl } }, { status: 201 });
}
