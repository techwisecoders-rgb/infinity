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
  "staff_roles",
] as const;

let sharedPool: Pool | null = null;
function getSharedPool(): Pool | null {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return null;
  if (!sharedPool) {
    sharedPool = new Pool({
      connectionString: dbUrl,
      ssl: dbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
      max: 5,
    });
  }
  return sharedPool;
}

async function pgGetBusinessAvatar(userId: string): Promise<string | null> {
  const pool = getSharedPool();
  if (!pool) return null;
  try {
    const res = await pool.query(
      "SELECT business_avatar FROM public.business_profiles WHERE user_id = $1 LIMIT 1",
      [userId]
    );
    return res.rows?.[0]?.business_avatar ?? null;
  } catch {
    return null;
  }
}

async function pgUpsertBusinessAvatar(userId: string, businessAvatar: string): Promise<Record<string, unknown> | null> {
  const pool = getSharedPool();
  if (!pool) return null;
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
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const targetUserId = String(url.searchParams.get("user_id") ?? "").trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetUserId);

  let effectiveUserId = isUuid ? targetUserId : "";
  if (!effectiveUserId) {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    effectiveUserId = user && !authError ? user.id : "";
  }

  if (!effectiveUserId) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const admin = createAdminClient();
  const [bpRes, profRes] = await Promise.all([
    admin
      .from("business_profiles")
      .select("*")
      .eq("user_id", effectiveUserId)
      .maybeSingle(),
    admin
      .from("profiles")
      .select("display_name, username")
      .eq("id", effectiveUserId)
      .maybeSingle(),
  ]);
  let { data, error } = bpRes;

  if (isMissingBusinessContactSchemaError(error) && (await ensureBusinessContactSchema())) {
    ({ data, error } = await admin
      .from("business_profiles")
      .select("*")
      .eq("user_id", effectiveUserId)
      .maybeSingle());
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  const profileName = String(profRes.data?.display_name ?? "").trim();
  const profileUsername = String(profRes.data?.username ?? "").trim();

  if (data) {
    if ((data as any).business_avatar === undefined) {
      const pgAvatar = await pgGetBusinessAvatar(effectiveUserId);
      if (pgAvatar !== null) {
        (data as any).business_avatar = pgAvatar;
      }
    }
    const existingBizName = String((data as any).business_name ?? "").trim();
    if ((!existingBizName || existingBizName.toUpperCase() === "BUSINESS NAME") && profileName) {
      (data as any).business_name = profileName;
    }
    if (profileUsername) {
      (data as any).username = profileUsername;
    }
    return NextResponse.json({ success: true, data });
  }

  if (profileName || profileUsername) {
    return NextResponse.json({
      success: true,
      data: {
        user_id: effectiveUserId,
        business_name: profileName,
        username: profileUsername,
      },
    });
  }
  return NextResponse.json({ success: true, data: null });
}

async function upsertBusinessProfile(request: Request) {
  const supabase = await createClient();
  const [authResult, bodyResult] = await Promise.all([
    supabase.auth.getUser(),
    request.json().catch(() => null),
  ]);

  const {
    data: { user },
    error: authError,
  } = authResult;

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  if (!bodyResult || typeof bodyResult !== "object") {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid JSON payload" } },
      { status: 400 }
    );
  }
  const body = bodyResult as Record<string, unknown>;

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

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  if (
    payload.phone_number !== undefined ||
    payload.location !== undefined ||
    payload.mail !== undefined ||
    payload.business_name !== undefined
  ) {
    const profPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof payload.phone_number === "string") profPatch.contact_phone = payload.phone_number.trim();
    if (typeof payload.location === "string") profPatch.contact_location = payload.location.trim();
    if (typeof payload.mail === "string") profPatch.contact_email = payload.mail.trim();
    if (typeof payload.business_name === "string") {
      const cleanedBizName = payload.business_name.trim();
      if (cleanedBizName && cleanedBizName.toUpperCase() !== "BUSINESS NAME") {
        profPatch.display_name = cleanedBizName;
      }
    }
    void admin.from("profiles").update(profPatch).eq("id", user.id);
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

export async function POST(request: Request) {
  return upsertBusinessProfile(request);
}
