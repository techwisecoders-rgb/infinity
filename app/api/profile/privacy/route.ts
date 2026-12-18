import { NextResponse } from "next/server";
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
    ({ data, error } = await admin
      .from("profiles")
      .select("id, hidden_stats")
      .eq("id", effectiveUserId)
      .maybeSingle());
  }

  if (error) {
    // Gracefully return empty list if schema column isn't available yet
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
      hidden_stats: sanitizeHiddenStats((data as { hidden_stats?: unknown } | null)?.hidden_stats),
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

  const hiddenStats = sanitizeHiddenStats(body.hidden_stats);
  const admin = createAdminClient();
  const updatePayload = {
    hidden_stats: hiddenStats,
    updated_at: new Date().toISOString(),
  };

  let { data, error } = await admin
    .from("profiles")
    .update(updatePayload)
    .eq("id", user.id)
    .select("id, hidden_stats")
    .single();

  if (isMissingProfilePrivacySchemaError(error) && (await ensureProfilePrivacySchema())) {
    ({ data, error } = await admin
      .from("profiles")
      .update(updatePayload)
      .eq("id", user.id)
      .select("id, hidden_stats")
      .single());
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
      id: String((data as { id?: string } | null)?.id ?? user.id),
      hidden_stats: sanitizeHiddenStats((data as { hidden_stats?: unknown } | null)?.hidden_stats),
    },
  });
}

export async function POST(request: Request) {
  return upsertProfilePrivacy(request);
}

export async function PUT(request: Request) {
  return upsertProfilePrivacy(request);
}
