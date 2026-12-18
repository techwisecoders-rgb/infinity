import { NextResponse } from "next/server";
import { Pool } from "pg";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ensureProfilePrivacySchema,
  isMissingProfilePrivacySchemaError,
} from "@/lib/supabase/ensure-profile-privacy-schema";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_HIDDEN_STATS = new Set(["supporters", "likes", "comments", "reposts"]);

function sanitizeHiddenStats(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const key = String(item ?? "").trim().toLowerCase();
    if (ALLOWED_HIDDEN_STATS.has(key) && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

async function saveViaPgFallback(userId: string, hiddenStats: string[]): Promise<boolean> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return false;
  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  try {
    await pool.query(
      "ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS hidden_stats JSONB DEFAULT '[]'::jsonb;"
    );
    await pool.query(
      "UPDATE public.profiles SET hidden_stats = $1::jsonb, updated_at = NOW() WHERE id = $2::uuid;",
      [JSON.stringify(hiddenStats), userId]
    );
    return true;
  } catch (err) {
    console.error("[profile/privacy pg fallback] Failed:", err);
    return false;
  } finally {
    await pool.end().catch(() => {});
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestedUserId = String(url.searchParams.get("user_id") ?? "").trim();
  const isUuid = UUID_REGEX.test(requestedUserId);

  let effectiveUserId = isUuid ? requestedUserId : "";
  if (!effectiveUserId) {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (!authError && user) {
      effectiveUserId = user.id;
    }
  }

  if (!effectiveUserId) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const admin = createAdminClient();
  let { data, error } = await admin
    .from("profiles")
    .select("id, hidden_stats")
    .eq("id", effectiveUserId)
    .maybeSingle();

  if (isMissingProfilePrivacySchemaError(error) && (await ensureProfilePrivacySchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data, error } = await admin
      .from("profiles")
      .select("id, hidden_stats")
      .eq("id", effectiveUserId)
      .maybeSingle());
  }

  if (error) {
    if (isMissingProfilePrivacySchemaError(error)) {
      return NextResponse.json({
        success: true,
        data: { id: effectiveUserId, hidden_stats: [] },
      });
    }
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    data: {
      id: effectiveUserId,
      hidden_stats: sanitizeHiddenStats((data as any)?.hidden_stats),
    },
  });
}

async function upsertProfilePrivacy(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Please sign in to save hide settings." } },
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

  const hiddenStats = sanitizeHiddenStats(body.hidden_stats);
  const admin = createAdminClient();
  const updatePayload: Record<string, unknown> = {
    hidden_stats: hiddenStats,
    updated_at: new Date().toISOString(),
  };

  let { data, error } = await admin
    .from("profiles")
    .update(updatePayload)
    .eq("id", user.id)
    .select("id, hidden_stats")
    .single();

  if (isMissingProfilePrivacySchemaError(error)) {
    const okSchema = await ensureProfilePrivacySchema();
    if (okSchema) {
      await new Promise((r) => setTimeout(r, 250));
      ({ data, error } = await admin
        .from("profiles")
        .update(updatePayload)
        .eq("id", user.id)
        .select("id, hidden_stats")
        .single());
    }
    if (error && (await saveViaPgFallback(user.id, hiddenStats))) {
      return NextResponse.json({
        success: true,
        data: { id: user.id, hidden_stats: hiddenStats },
      });
    }
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({
    success: true,
    data: {
      id: String((data as any)?.id ?? user.id),
      hidden_stats: sanitizeHiddenStats((data as any)?.hidden_stats),
    },
  });
}

export async function POST(request: Request) {
  return upsertProfilePrivacy(request);
}

export async function PUT(request: Request) {
  return upsertProfilePrivacy(request);
}
