import { NextResponse } from "next/server";
import { Pool } from "pg";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureBusinessContactSchema, isMissingBusinessContactSchemaError } from "@/lib/supabase/ensure-business-contact-schema";

const ALLOWED_FIELDS = [
  "banner_url",
  "business_name",
  "tagline",
  "about_business",
  "about_owner",
  "business_avatar",
  "phone_number",
  "location",
  "area_of_region",
  "mail",
  "working_hours_weekday",
  "working_hours_sunday",
  "listings",
  "delivery_places",
  "social_links",
  "rating_score",
  "review_count_text",
  "reviews",
  "staff_roles",
] as const;


async function pgGetBusinessAvatar(userId: string): Promise<string | null> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return null;
  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  try {
    await ensureBusinessContactSchema();
    const res = await pool.query(
      "SELECT business_avatar FROM public.business_profiles WHERE user_id = $1 LIMIT 1",
      [userId]
    );
    return res.rows?.[0]?.business_avatar ?? null;
  } catch {
    return null;
  } finally {
    await pool.end().catch(() => {});
  }
}

async function pgUpsertBusinessAvatar(userId: string, businessAvatar: string): Promise<Record<string, unknown> | null> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return null;
  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  try {
    await ensureBusinessContactSchema();
    const res = await pool.query(
      `INSERT INTO public.business_profiles (user_id, business_avatar, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (user_id) DO UPDATE
         SET business_avatar = EXCLUDED.business_avatar,
             updated_at = NOW()
       RETURNING *`,
      [userId, businessAvatar]
    );
    return res.rows?.[0] ?? null;
  } catch {
    return null;
  } finally {
    await pool.end().catch(() => {});
  }
}

let bizSchemaEnsured = false;
async function ensureBizSchemaOnce() {
  if (bizSchemaEnsured) return;
  const ok = await ensureBusinessContactSchema();
  if (ok) bizSchemaEnsured = true;
}

export async function GET(request: Request) {
  await ensureBizSchemaOnce();
  const url = new URL(request.url);
  const targetUserId = String(url.searchParams.get("user_id") ?? "").trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetUserId);

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  const effectiveUserId = isUuid ? targetUserId : (user && !authError ? user.id : "");
  if (!effectiveUserId) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("business_profiles")
    .select("*")
    .eq("user_id", effectiveUserId)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  if (data && (data as any).business_avatar === undefined) {
    const pgAvatar = await pgGetBusinessAvatar(effectiveUserId);
    if (pgAvatar !== null) {
      (data as any).business_avatar = pgAvatar;
    }
  }
  if (data && (data as any).area_of_region === undefined && process.env.DATABASE_URL) {
    try {
      const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
      await pool.query("ALTER TABLE public.business_profiles ADD COLUMN IF NOT EXISTS area_of_region TEXT");
      const r = await pool.query("SELECT area_of_region FROM public.business_profiles WHERE user_id = $1 LIMIT 1", [effectiveUserId]);
      await pool.end().catch(() => {});
      if (r.rows?.[0]?.area_of_region !== undefined) {
        (data as any).area_of_region = r.rows[0].area_of_region;
      }
    } catch {}
  }
  return NextResponse.json({ success: true, data: data ?? null });
}

async function upsertBusinessProfile(request: Request) {
  await ensureBizSchemaOnce();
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

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid JSON payload" } },
      { status: 400 }
    );
  }

  const payload: Record<string, unknown> = {
    user_id: user.id,
    updated_at: new Date().toISOString(),
  };

  for (const field of ALLOWED_FIELDS) {
    if (body[field] !== undefined) {
      payload[field] = body[field];
    }
  }

  const admin = createAdminClient();
  let { data, error } = await admin
    .from("business_profiles")
    .upsert(payload, { onConflict: "user_id" })
    .select()
    .single();

  if (isMissingBusinessContactSchemaError(error) && (await ensureBusinessContactSchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data, error } = await admin
      .from("business_profiles")
      .upsert(payload, { onConflict: "user_id" })
      .select()
      .single());
  }

  if (error && payload.business_avatar !== undefined && isMissingBusinessContactSchemaError(error)) {
    const pgRow = await pgUpsertBusinessAvatar(user.id, String(payload.business_avatar ?? ""));
    if (pgRow) {
      data = pgRow as any;
      error = null as any;
    }
  }

  if (error && isMissingBusinessContactSchemaError(error) && process.env.DATABASE_URL) {
    const fallbackPayload: Record<string, unknown> = { ...payload };
    const hasRegion = payload.area_of_region !== undefined;
    const regionVal = hasRegion ? String(payload.area_of_region ?? "") : null;
    const hasAvatar = payload.business_avatar !== undefined;
    const avatarVal = hasAvatar ? String(payload.business_avatar ?? "") : null;
    delete fallbackPayload.area_of_region;
    delete fallbackPayload.business_avatar;
    try {
      const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
      await pool.query("ALTER TABLE public.business_profiles ADD COLUMN IF NOT EXISTS area_of_region TEXT");
      await pool.query("ALTER TABLE public.business_profiles ADD COLUMN IF NOT EXISTS business_avatar TEXT");
      await pool.end().catch(() => {});
    } catch {}
    ({ data, error } = await admin
      .from("business_profiles")
      .upsert(fallbackPayload, { onConflict: "user_id" })
      .select()
      .single());
    if (!error && (hasRegion || hasAvatar)) {
      try {
        const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
        if (hasRegion) {
          await pool.query("UPDATE public.business_profiles SET area_of_region = $1, updated_at = NOW() WHERE user_id = $2", [regionVal, user.id]);
          if (data) (data as any).area_of_region = regionVal;
        }
        if (hasAvatar) {
          await pool.query("UPDATE public.business_profiles SET business_avatar = $1, updated_at = NOW() WHERE user_id = $2", [avatarVal, user.id]);
          if (data) (data as any).business_avatar = avatarVal;
        }
        await pool.end().catch(() => {});
      } catch {}
    }
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  if (payload.phone_number !== undefined || payload.location !== undefined || payload.mail !== undefined) {
    try {
      const profPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof payload.phone_number === "string") profPatch.contact_phone = payload.phone_number.trim();
      if (typeof payload.location === "string") profPatch.contact_location = payload.location.trim();
      if (typeof payload.mail === "string") profPatch.contact_email = payload.mail.trim();
      await admin.from("profiles").update(profPatch).eq("id", user.id);
    } catch {}
  }

  return NextResponse.json({
    success: true,
    data,
    message: "Business profile saved successfully",
  });
}

export async function PUT(request: Request) {
  return upsertBusinessProfile(request);
}

export async function PATCH(request: Request) {
  return upsertBusinessProfile(request);
}
