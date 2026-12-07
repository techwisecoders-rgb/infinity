import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureStudentSchema, isMissingStudentSchemaError } from "@/lib/supabase/ensure-student-schema";

const ALLOWED_FIELDS = [
  "name",
  "phone",
  "location",
  "institution",
  "course",
  "year_of_study",
  "roll_number",
  "dob",
  "studying_in",
  "bio",
  "resume_url",
  "profile_image",
  "background_image",
  "skills",
  "interests",
  "sections",
] as const;

function isValidUuid(val: unknown): val is string {
  return typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}

let studentSchemaEnsured = false;
async function ensureStudentSchemaOnce() {
  if (studentSchemaEnsured) return;
  const ok = await ensureStudentSchema();
  if (ok) studentSchemaEnsured = true;
}

export async function GET(request: Request) {
  await ensureStudentSchemaOnce();
  const url = new URL(request.url);
  const requestedUserId = String(url.searchParams.get("user_id") ?? "").trim();

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (!isValidUuid(requestedUserId)) {
    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
        { status: 401 }
      );
    }
  }

  const targetUserId = isValidUuid(requestedUserId) ? requestedUserId : user!.id;
  const admin = createAdminClient();

  let { data, error } = await admin
    .from("student_profiles")
    .select("*")
    .eq("user_id", targetUserId)
    .maybeSingle();

  if (isMissingStudentSchemaError(error) && (await ensureStudentSchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data, error } = await admin
      .from("student_profiles")
      .select("*")
      .eq("user_id", targetUserId)
      .maybeSingle());
  }

  if (error) {
    if (isMissingStudentSchemaError(error)) {
      return NextResponse.json({ success: true, data: null });
    }
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data: data || null });
}

export async function PUT(request: Request) {
  await ensureStudentSchemaOnce();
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
  const targetUserId = isValidUuid(body?.user_id) ? body.user_id.trim() : user.id;

  const payload: Record<string, unknown> = { user_id: targetUserId };
  for (const field of ALLOWED_FIELDS) {
    if (body && field in body) {
      payload[field] = body[field];
    }
  }

  const admin = createAdminClient();
  if (
    payload.sections &&
    typeof payload.sections === "object" &&
    !Array.isArray(payload.sections)
  ) {
    const { data: existing } = await admin
      .from("student_profiles")
      .select("sections")
      .eq("user_id", targetUserId)
      .maybeSingle();
    const prevSections =
      existing?.sections && typeof existing.sections === "object" && !Array.isArray(existing.sections)
        ? (existing.sections as Record<string, unknown>)
        : {};
    payload.sections = {
      ...prevSections,
      ...(payload.sections as Record<string, unknown>),
    };
  }

  let { data, error } = await admin
    .from("student_profiles")
    .upsert(payload, { onConflict: "user_id" })
    .select("*")
    .single();

  if (isMissingStudentSchemaError(error) && (await ensureStudentSchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data, error } = await admin
      .from("student_profiles")
      .upsert(payload, { onConflict: "user_id" })
      .select("*")
      .single());
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  if ("bio" in payload) {
    try {
      await admin
        .from("student_info_posts")
        .upsert(
          {
            user_id: targetUserId,
            section_key: "describe_yourself",
            title: "Describe About Yourself",
            content: payload.bio === null ? null : String(payload.bio ?? ""),
            sort_order: 1,
          },
          { onConflict: "user_id,section_key" }
        );
    } catch {}
  }

  return NextResponse.json({ success: true, data });
}
