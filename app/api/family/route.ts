import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureFamilySchema, isMissingFamilySchemaError } from "@/lib/supabase/ensure-family-schema";
import { v4 as uuidv4 } from "uuid";

const BUCKET_NAME = "family-media";
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const HOUSE3_SLOT = 2;

function parseHouse3Urls(raw: string): [string, string] {
  const s = String(raw || "").trim();
  if (!s) return ["", ""];
  if (s.startsWith("[")) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) {
        return [String(parsed[0] || ""), String(parsed[1] || "")];
      }
    } catch {}
  }
  return [s, ""];
}

function serializeHouse3Urls(pair: [string, string]): string {
  const [a, b] = pair;
  if (!b) return a || "";
  return JSON.stringify([a || "", b]);
}

async function uploadToImgBB(file: File, apiKey: string): Promise<string | null> {
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const form = new FormData();
    form.append("image", buffer.toString("base64"));
    if (file.name) form.append("name", file.name.replace(/\.[^.]+$/, ""));
    const res = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      body: form,
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.success && json?.data) {
      return json.data.display_url || json.data.url || json.data.image?.url || null;
    }
  } catch {}
  return null;
}

async function uploadToSupabaseStorage(
  admin: ReturnType<typeof createAdminClient>,
  slotIndex: number,
  file: File
): Promise<string | null> {
  try {
    const { data: buckets } = await admin.storage.listBuckets();
    if (!buckets?.some((b) => b.name === BUCKET_NAME)) {
      await admin.storage.createBucket(BUCKET_NAME, { public: true }).catch(() => {});
    }
    const ext = (file.name.split(".").pop() || "jpg").replace(/[^a-zA-Z0-9]/g, "") || "jpg";
    const path = `slot-${slotIndex}/${Date.now()}-${uuidv4()}.${ext}`;
    const buf = Buffer.from(await file.arrayBuffer());
    const { error } = await admin.storage.from(BUCKET_NAME).upload(path, buf, {
      contentType: file.type || "image/jpeg",
      upsert: false,
    });
    if (!error) {
      const { data: pub } = admin.storage.from(BUCKET_NAME).getPublicUrl(path);
      if (pub?.publicUrl) return pub.publicUrl;
    }
  } catch {}
  return null;
}

export async function GET() {
  const admin = createAdminClient();
  let { data, error } = await admin
    .from("family")
    .select("slot_index, photo_url")
    .order("slot_index", { ascending: true });

  if (isMissingFamilySchemaError(error) && (await ensureFamilySchema())) {
    ({ data, error } = await admin
      .from("family")
      .select("slot_index, photo_url")
      .order("slot_index", { ascending: true }));
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  const photos = ["", "", "", "", ""];
  let house3Extra = "";
  for (const row of data || []) {
    const idx = Number(row.slot_index);
    if (Number.isInteger(idx) && idx >= 0 && idx <= 4) {
      if (idx === HOUSE3_SLOT) {
        const [first, second] = parseHouse3Urls(String(row.photo_url || ""));
        photos[idx] = first;
        house3Extra = second;
      } else {
        photos[idx] = String(row.photo_url || "");
      }
    }
  }

  return NextResponse.json({ success: true, data: photos, house3Extra });
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const slotRaw = formData.get("slot_index");
    const slotIndex = Number(slotRaw);
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 4) {
      return NextResponse.json(
        { success: false, error: { code: "INVALID_SLOT", message: "slot_index must be 0 to 4" } },
        { status: 400 }
      );
    }

    const subRaw = formData.get("sub_index");
    const subIndex = Number(subRaw) === 1 && slotIndex === HOUSE3_SLOT ? 1 : 0;

    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { success: false, error: { code: "MISSING_FILE", message: "Image file is required" } },
        { status: 400 }
      );
    }
    if (!String(file.type || "").startsWith("image/")) {
      return NextResponse.json(
        { success: false, error: { code: "INVALID_FILE_TYPE", message: "Only image files are allowed" } },
        { status: 400 }
      );
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { success: false, error: { code: "FILE_TOO_LARGE", message: "Image must be 10 MB or smaller" } },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const admin = createAdminClient();
    const imgbbKey = process.env.IMGBB_API_KEY || "";
    let photoUrl: string | null = null;
    if (imgbbKey) {
      photoUrl = await uploadToImgBB(file, imgbbKey);
    }
    if (!photoUrl) {
      photoUrl = await uploadToSupabaseStorage(admin, slotIndex, file);
    }
    if (!photoUrl) {
      return NextResponse.json(
        { success: false, error: { code: "UPLOAD_FAILED", message: "Failed to upload family photo" } },
        { status: 500 }
      );
    }

    let valueToStore = photoUrl;
    if (slotIndex === HOUSE3_SLOT) {
      const { data: existingRow } = await admin
        .from("family")
        .select("photo_url")
        .eq("slot_index", HOUSE3_SLOT)
        .maybeSingle();
      const pair = parseHouse3Urls(String(existingRow?.photo_url || ""));
      pair[subIndex] = photoUrl;
      valueToStore = serializeHouse3Urls(pair);
    }

    const payload = {
      slot_index: slotIndex,
      photo_url: valueToStore,
      updated_by: user?.id || null,
      updated_at: new Date().toISOString(),
    };

    let { error } = await admin.from("family").upsert(payload, { onConflict: "slot_index" });
    if (isMissingFamilySchemaError(error) && (await ensureFamilySchema())) {
      ({ error } = await admin.from("family").upsert(payload, { onConflict: "slot_index" }));
    }

    if (error) {
      return NextResponse.json(
        { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      data: { slot_index: slotIndex, sub_index: subIndex, photo_url: photoUrl },
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: { code: "SERVER_ERROR", message: err instanceof Error ? err.message : "Upload failed" } },
      { status: 500 }
    );
  }
}
