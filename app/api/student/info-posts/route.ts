import { NextResponse } from "next/server";
import { Pool } from "pg";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureStudentSchema, isMissingStudentSchemaError } from "@/lib/supabase/ensure-student-schema";

function isValidUuid(val: unknown): val is string {
  return typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}

let schemaEnsured = false;
async function ensureSchemaOnce() {
  if (schemaEnsured) return;
  const ok = await ensureStudentSchema();
  if (ok) schemaEnsured = true;
}

async function pgUpsertStudentInfoPost(payload: {
  user_id: string;
  section_key: string;
  title: string;
  content?: string;
  media_url?: string | null;
  tagged_accounts?: unknown[];
  sort_order?: number;
}) {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return null;
  const pool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
  });
  try {
    await ensureStudentSchema();
    const hasContent = payload.content !== undefined;
    const hasMedia = payload.media_url !== undefined;
    const hasTagged = payload.tagged_accounts !== undefined;
    const res = await pool.query(
      `INSERT INTO public.student_info_posts (user_id, section_key, title, content, media_url, tagged_accounts, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
       ON CONFLICT (user_id, section_key) DO UPDATE SET
         title = EXCLUDED.title,
         content = CASE WHEN $8 THEN EXCLUDED.content ELSE COALESCE(public.student_info_posts.content, '') END,
         media_url = CASE WHEN $9 THEN EXCLUDED.media_url ELSE public.student_info_posts.media_url END,
         tagged_accounts = CASE WHEN $10 THEN EXCLUDED.tagged_accounts ELSE public.student_info_posts.tagged_accounts END,
         sort_order = EXCLUDED.sort_order,
         updated_at = NOW()
       RETURNING *`,
      [
        payload.user_id,
        payload.section_key,
        payload.title,
        payload.content ?? "",
        payload.media_url ?? null,
        JSON.stringify(payload.tagged_accounts ?? []),
        payload.sort_order ?? 0,
        hasContent,
        hasMedia,
        hasTagged,
      ]
    );
    return res.rows?.[0] ?? null;
  } catch {
    return null;
  } finally {
    await pool.end().catch(() => {});
  }
}

export async function GET(request: Request) {
  await ensureSchemaOnce();
  const url = new URL(request.url);
  const requestedUserId = String(url.searchParams.get("user_id") ?? "").trim();

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (!isValidUuid(requestedUserId) && (authError || !user)) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const targetUserId = isValidUuid(requestedUserId) ? requestedUserId : user!.id;
  const admin = createAdminClient();

  let { data, error } = await admin
    .from("student_info_posts")
    .select("*")
    .eq("user_id", targetUserId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (isMissingStudentSchemaError(error) && (await ensureStudentSchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data, error } = await admin
      .from("student_info_posts")
      .select("*")
      .eq("user_id", targetUserId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }));
  }

  if (error) {
    if (isMissingStudentSchemaError(error)) {
      return NextResponse.json({ success: true, data: [] });
    }
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data: data || [] });
}

export async function PUT(request: Request) {
  await ensureSchemaOnce();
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

  const body = await request.json().catch(() => ({}));
  const targetUserId = isValidUuid(body?.user_id) ? String(body.user_id).trim() : user.id;
  const sectionKey = String(body?.section_key ?? "").trim();
  if (!sectionKey) {
    return NextResponse.json(
      { success: false, error: { code: "BAD_REQUEST", message: "section_key is required" } },
      { status: 400 }
    );
  }

  const payload: Record<string, unknown> = {
    user_id: targetUserId,
    section_key: sectionKey,
    title: String(body?.title ?? sectionKey).trim() || sectionKey,
    content: "content" in body ? String(body.content ?? "") : "",
  };
  if ("media_url" in body) {
    payload.media_url = body.media_url ? String(body.media_url) : null;
  }
  if ("tagged_accounts" in body) {
    payload.tagged_accounts = Array.isArray(body.tagged_accounts) ? body.tagged_accounts : [];
  }
  if (typeof body?.sort_order === "number" && Number.isFinite(body.sort_order)) {
    payload.sort_order = body.sort_order;
  }

  const admin = createAdminClient();
  let { data, error } = await admin
    .from("student_info_posts")
    .upsert(payload, { onConflict: "user_id,section_key" })
    .select("*")
    .single();

  if (isMissingStudentSchemaError(error) && (await ensureStudentSchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data, error } = await admin
      .from("student_info_posts")
      .upsert(payload, { onConflict: "user_id,section_key" })
      .select("*")
      .single());
  }

  if (error) {
    const pgRow = await pgUpsertStudentInfoPost({
      user_id: targetUserId,
      section_key: sectionKey,
      title: String(payload.title),
      content: "content" in body ? String(body.content ?? "") : undefined,
      media_url: "media_url" in body ? (payload.media_url as string | null) : undefined,
      tagged_accounts: "tagged_accounts" in body ? (payload.tagged_accounts as unknown[]) : undefined,
      sort_order: typeof payload.sort_order === "number" ? payload.sort_order : 0,
    });
    if (pgRow) {
      data = pgRow;
      error = null;
    }
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  // Keep student_profiles in sync as a secondary mirror without blocking response
  try {
    if (sectionKey === "describe_yourself" && "content" in body) {
      await admin
        .from("student_profiles")
        .upsert({ user_id: targetUserId, bio: String(payload.content ?? "") }, { onConflict: "user_id" });
    } else if (sectionKey === "resume" && "media_url" in payload) {
      await admin
        .from("student_profiles")
        .upsert({ user_id: targetUserId, resume_url: payload.media_url }, { onConflict: "user_id" });
    } else {
      const { data: existingProf } = await admin
        .from("student_profiles")
        .select("sections")
        .eq("user_id", targetUserId)
        .maybeSingle();
      const prevSections =
        existingProf?.sections && typeof existingProf.sections === "object" && !Array.isArray(existingProf.sections)
          ? (existingProf.sections as Record<string, unknown>)
          : {};
      const nextVal =
        sectionKey === "certifications_url"
          ? (payload.media_url ?? null)
          : sectionKey === "tagged_friends" || sectionKey === "tagged_teachers"
            ? (payload.tagged_accounts ?? [])
            : (payload.content ?? "");
      await admin
        .from("student_profiles")
        .upsert(
          { user_id: targetUserId, sections: { ...prevSections, [sectionKey]: nextVal } },
          { onConflict: "user_id" }
        );
    }
  } catch {}

  return NextResponse.json({ success: true, data });
}
