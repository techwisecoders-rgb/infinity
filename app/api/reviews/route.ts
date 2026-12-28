import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeInfinityUsername, stripUsernamePrefix } from "@/lib/auth/username";
import {
  createReviewsPgPool,
  ensureAccountReviewsSchema,
  isMissingAccountReviewsSchemaError,
} from "@/lib/supabase/ensure-account-reviews-schema";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_POST_TYPES = new Set(["text", "image", "video"]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const WEBSITE_FEEDBACK_KEY = "website_feedback_reviews";
const WEBSITE_TARGET_PROFILE = {
  id: "website",
  display_name: "Infinity Website",
  username: "companyinfinity",
  avatar_url: "",
  account_type: "website",
};

async function readWebsiteFeedbackRows(admin: ReturnType<typeof createAdminClient>): Promise<any[]> {
  const { data, error } = await admin
    .from("platform_settings")
    .select("value")
    .eq("key", WEBSITE_FEEDBACK_KEY)
    .maybeSingle();
  if (error || !data || !data.value) return [];
  let parsed: any = data.value;
  if (typeof parsed === "string") {
    try { parsed = JSON.parse(parsed); } catch { return []; }
  }
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.items)) return parsed.items;
  return [];
}

async function writeWebsiteFeedbackRows(admin: ReturnType<typeof createAdminClient>, items: any[]): Promise<void> {
  const { error } = await admin.from("platform_settings").upsert(
    {
      key: WEBSITE_FEEDBACK_KEY,
      value: { items },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  );
  if (error) throw new Error(error.message || "Failed to save website feedback");
}


function cleanAccountName(displayName: unknown, username: unknown, fallback = "User"): string {
  const dn = String(displayName ?? "").trim();
  const un = String(username ?? "").trim().replace(/^[∞@\s]+/, "");
  if (dn && !EMAIL_RE.test(dn)) return dn;
  if (un && !EMAIL_RE.test(un)) return un;
  if (dn && EMAIL_RE.test(dn)) return dn.split("@")[0] || fallback;
  return fallback;
}

function cleanHandle(raw: unknown): string {
  return String(raw ?? "").trim().replace(/^[∞@\s]+/, "");
}


async function resolveTargetUserId(
  admin: ReturnType<typeof createAdminClient>,
  rawUserId: string,
  rawUsername: string,
): Promise<string> {
  if (rawUserId && UUID_RE.test(rawUserId)) {
    return rawUserId;
  }
  const cleanUser = rawUsername.trim();
  if (!cleanUser) return "";
  const normalized = normalizeInfinityUsername(cleanUser);
  const body = stripUsernamePrefix(normalized);
  const { data } = await admin
    .from("profiles")
    .select("id")
    .in("username", [cleanUser, normalized, body])
    .maybeSingle();
  return String(data?.id ?? "");
}

async function pgListReviews(targetUserId: string): Promise<any[] | null> {
  const pool = createReviewsPgPool();
  if (!pool) return null;
  try {
    const res = await pool.query(
      `SELECT id, target_user_id, reviewer_user_id,
              COALESCE(post_type, 'text') AS post_type,
              COALESCE(media_url, '') AS media_url,
              rating, COALESCE(comment, '') AS comment,
              created_at, updated_at
       FROM public.account_reviews
       WHERE target_user_id = $1
       ORDER BY created_at DESC`,
      [targetUserId],
    );
    return res.rows ?? [];
  } catch (err) {
    console.warn("[reviews GET pg fallback]", err);
    return null;
  } finally {
    await pool.end().catch(() => {});
  }
}

async function pgInsertReview(args: {
  targetUserId: string;
  reviewerUserId: string;
  postType: string;
  mediaUrl: string;
  comment: string;
  rating: number | null;
}): Promise<any | null> {
  const pool = createReviewsPgPool();
  if (!pool) return null;
  try {
    const res = await pool.query(
      `INSERT INTO public.account_reviews
         (target_user_id, reviewer_user_id, post_type, media_url, comment, rating, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
       RETURNING *`,
      [args.targetUserId, args.reviewerUserId, args.postType, args.mediaUrl, args.comment, args.rating],
    );
    return res.rows?.[0] ?? null;
  } catch (err) {
    console.warn("[reviews POST pg fallback]", err);
    return null;
  } finally {
    await pool.end().catch(() => {});
  }
}

async function pgDeleteReview(reviewId: string, reviewerUserId: string): Promise<boolean> {
  const pool = createReviewsPgPool();
  if (!pool) return false;
  try {
    await pool.query(
      "DELETE FROM public.account_reviews WHERE id = $1 AND reviewer_user_id = $2",
      [reviewId, reviewerUserId],
    );
    return true;
  } catch {
    return false;
  } finally {
    await pool.end().catch(() => {});
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const scope = String(url.searchParams.get("scope") ?? "").trim().toLowerCase();
  const rawTargetId = String(url.searchParams.get("user_id") ?? "").trim();
  const rawUsername = String(url.searchParams.get("username") ?? "").trim();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const viewerId = user?.id ?? "";

  const admin = createAdminClient();

  if (scope === "website" || rawTargetId === "website") {
    const rawItems = await readWebsiteFeedbackRows(admin);
    const reviewerIds = Array.from(new Set(rawItems.map((r) => String(r.reviewer_user_id || "")).filter(Boolean)));
    const profileMap = new Map<string, any>();
    if (reviewerIds.length > 0) {
      const { data: profs } = await admin
        .from("profiles")
        .select("id, display_name, username, avatar_url, account_type, contact_phone, contact_email, contact_location")
        .in("id", reviewerIds);
      for (const p of profs ?? []) profileMap.set(String(p.id), p);
    }
    const reviews = rawItems
      .slice()
      .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
      .map((r) => {
        const prof = profileMap.get(String(r.reviewer_user_id)) ?? {};
        return {
          id: r.id,
          target_user_id: "website",
          reviewer_user_id: r.reviewer_user_id,
          post_type: ALLOWED_POST_TYPES.has(String(r.post_type)) ? String(r.post_type) : "text",
          media_url: String(r.media_url ?? ""),
          rating: r.rating !== null && r.rating !== undefined ? Number(r.rating) : null,
          comment: String(r.comment ?? ""),
          created_at: r.created_at,
          updated_at: r.updated_at || r.created_at,
          reviewer_name: cleanAccountName(prof.display_name, prof.username, "User"),
          reviewer_username: cleanHandle(prof.username),
          reviewer_avatar_url: String(prof.avatar_url || ""),
          reviewer_account_type: String(prof.account_type || "personal"),
          reviewer_phone: String(prof.contact_phone || ""),
          reviewer_email: String(prof.contact_email || ""),
          reviewer_location: String(prof.contact_location || ""),
          target_name: "Infinity Website",
          target_username: "companyinfinity",
          target_avatar_url: "",
          is_mine: Boolean(viewerId && String(r.reviewer_user_id) === viewerId),
        };
      });
    return NextResponse.json({
      success: true,
      data: {
        scope: "website",
        target_user_id: "website",
        target_profile: WEBSITE_TARGET_PROFILE,
        total_count: reviews.length,
        reviews,
        is_own_account: false,
      },
    });
  }
  let targetUserId = await resolveTargetUserId(admin, rawTargetId, rawUsername);
  if (!targetUserId && viewerId) {
    targetUserId = viewerId;
  }

  if (!targetUserId) {
    return NextResponse.json({
      success: true,
      data: {
        target_user_id: "",
        total_count: 0,
        reviews: [],
        target_profile: null,
        is_own_account: false,
      },
    });
  }

  const { data: targetProf } = await admin
    .from("profiles")
    .select("id, display_name, username, avatar_url, account_type, contact_phone, contact_email, contact_location")
    .eq("id", targetUserId)
    .maybeSingle();

  let { data: rows, error } = await admin
    .from("account_reviews")
    .select("id, target_user_id, reviewer_user_id, post_type, media_url, rating, comment, created_at, updated_at")
    .eq("target_user_id", targetUserId)
    .order("created_at", { ascending: false });

  if (isMissingAccountReviewsSchemaError(error)) {
    const healed = await ensureAccountReviewsSchema();
    if (healed) {
      ({ data: rows, error } = await admin
        .from("account_reviews")
        .select("id, target_user_id, reviewer_user_id, post_type, media_url, rating, comment, created_at, updated_at")
        .eq("target_user_id", targetUserId)
        .order("created_at", { ascending: false }));
    }
    if (error) {
      const pgRows = await pgListReviews(targetUserId);
      if (pgRows !== null) {
        rows = pgRows;
        error = null;
      } else {
        // Never leak schema cache error to UI; gracefully return empty reviews list.
        rows = [];
        error = null;
      }
    }
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 },
    );
  }

  const reviewRows = Array.isArray(rows) ? rows : [];
  const reviewerIds = Array.from(new Set(reviewRows.map((r) => String(r.reviewer_user_id || "")).filter(Boolean)));
  const profileMap = new Map<string, any>();

  if (reviewerIds.length > 0) {
    const { data: profs } = await admin
      .from("profiles")
      .select("id, display_name, username, avatar_url, account_type, contact_phone, contact_email, contact_location")
      .in("id", reviewerIds);
    for (const p of profs ?? []) {
      profileMap.set(String(p.id), p);
    }
  }

  const reviews = reviewRows.map((r) => {
    const prof = profileMap.get(String(r.reviewer_user_id)) ?? {};
    return {
      id: r.id,
      target_user_id: r.target_user_id,
      reviewer_user_id: r.reviewer_user_id,
      post_type: ALLOWED_POST_TYPES.has(String(r.post_type)) ? String(r.post_type) : "text",
      media_url: String(r.media_url ?? ""),
      rating: r.rating !== null && r.rating !== undefined ? Number(r.rating) : null,
      comment: String(r.comment ?? ""),
      created_at: r.created_at,
      updated_at: r.updated_at,
      reviewer_name: cleanAccountName(prof.display_name, prof.username, "User"),
      reviewer_username: cleanHandle(prof.username),
      reviewer_avatar_url: String(prof.avatar_url || ""),
      reviewer_account_type: String(prof.account_type || "personal"),
      reviewer_phone: String(prof.contact_phone || ""),
      reviewer_email: String(prof.contact_email || ""),
      reviewer_location: String(prof.contact_location || ""),
      target_name: cleanAccountName(targetProf?.display_name, targetProf?.username, "Account"),
      target_username: cleanHandle(targetProf?.username),
      target_avatar_url: String(targetProf?.avatar_url || ""),
      is_mine: Boolean(viewerId && String(r.reviewer_user_id) === viewerId),
    };
  });

  return NextResponse.json({
    success: true,
    data: {
      target_user_id: targetUserId,
      target_profile: targetProf
        ? {
            ...targetProf,
            display_name: cleanAccountName(targetProf.display_name, targetProf.username, "Account"),
            username: cleanHandle(targetProf.username),
          }
        : null,
      total_count: reviews.length,
      reviews,
      is_own_account: Boolean(viewerId && viewerId === targetUserId),
    },
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Please sign in to publish a review." } },
      { status: 401 },
    );
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid request payload." } },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const targetUserId = await resolveTargetUserId(
    admin,
    String((body as any).target_user_id ?? "").trim(),
    String((body as any).username ?? "").trim(),
  );

  const rawType = String((body as any).post_type ?? "text").trim().toLowerCase();
  const postType = ALLOWED_POST_TYPES.has(rawType) ? rawType : "text";
  const mediaUrl = String((body as any).media_url ?? "").trim();
  const comment = String((body as any).comment ?? "").trim().slice(0, 4000);
  const rawRating = (body as any).rating;
  const rating =
    rawRating !== undefined && rawRating !== null && rawRating !== ""
      ? Math.max(1, Math.min(5, Math.round(Number(rawRating))))
      : null;

  const isWebsiteScope =
    String((body as any).scope ?? "").trim().toLowerCase() === "website" ||
    String((body as any).target_user_id ?? "").trim().toLowerCase() === "website";

  if (isWebsiteScope) {
    if (!comment && !mediaUrl) {
      return NextResponse.json(
        { success: false, error: { code: "EMPTY_REVIEW", message: "Write your review or attach an image/video." } },
        { status: 400 },
      );
    }
    const claimedReviewerId = String((body as any).reviewer_user_id ?? "").trim();
    let effectiveReviewerId = user.id;
    if (claimedReviewerId && UUID_RE.test(claimedReviewerId) && claimedReviewerId !== user.id) {
      const { data: revProf } = await admin.from("profiles").select("id").eq("id", claimedReviewerId).maybeSingle();
      if (revProf?.id) effectiveReviewerId = String(revProf.id);
    }
    const now = new Date().toISOString();
    const newItem = {
      id: (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      target_user_id: "website",
      reviewer_user_id: effectiveReviewerId,
      post_type: postType,
      media_url: mediaUrl,
      comment,
      rating: Number.isFinite(rating as number) ? rating : null,
      created_at: now,
      updated_at: now,
    };
    const items = await readWebsiteFeedbackRows(admin);
    items.unshift(newItem);
    await writeWebsiteFeedbackRows(admin, items);
    return NextResponse.json({ success: true, data: newItem });
  }

  if (!targetUserId) {
    return NextResponse.json(
      { success: false, error: { code: "TARGET_REQUIRED", message: "Please select the account to review." } },
      { status: 400 },
    );
  }
  const claimedReviewerId = String((body as any).reviewer_user_id ?? "").trim();
  let effectiveReviewerId = user.id;
  if (claimedReviewerId && UUID_RE.test(claimedReviewerId) && claimedReviewerId !== user.id) {
    // Allow posting from the explicitly selected multi-account session profile if it exists
    const { data: revProf } = await admin
      .from("profiles")
      .select("id")
      .eq("id", claimedReviewerId)
      .maybeSingle();
    if (revProf?.id) {
      effectiveReviewerId = String(revProf.id);
    }
  }

  if (targetUserId === user.id || targetUserId === effectiveReviewerId || (claimedReviewerId && claimedReviewerId === targetUserId)) {
    return NextResponse.json(
      { success: false, error: { code: "SELF_REVIEW", message: "You cannot review your own account." } },
      { status: 400 },
    );
  }
  if (!comment && !mediaUrl) {
    return NextResponse.json(
      { success: false, error: { code: "EMPTY_REVIEW", message: "Write your review or attach an image/video." } },
      { status: 400 },
    );
  }

  let { data, error } = await admin
    .from("account_reviews")
    .insert({
      target_user_id: targetUserId,
      reviewer_user_id: effectiveReviewerId,
      post_type: postType,
      media_url: mediaUrl,
      comment,
      rating: Number.isFinite(rating as number) ? rating : null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (isMissingAccountReviewsSchemaError(error)) {
    const healed = await ensureAccountReviewsSchema();
    if (healed) {
      ({ data, error } = await admin
        .from("account_reviews")
        .insert({
          target_user_id: targetUserId,
          reviewer_user_id: effectiveReviewerId,
          post_type: postType,
          media_url: mediaUrl,
          comment,
          rating: Number.isFinite(rating as number) ? rating : null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select()
        .single());
    }
    if (error) {
      const pgRow = await pgInsertReview({
        targetUserId,
        reviewerUserId: effectiveReviewerId,
        postType,
        mediaUrl,
        comment,
        rating: Number.isFinite(rating as number) ? rating : null,
      });
      if (pgRow) {
        data = pgRow;
        error = null;
      }
    }
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 },
    );
  }

  return NextResponse.json({ success: true, data });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Please sign in first." } },
      { status: 401 },
    );
  }

  const url = new URL(request.url);
  const scope = String(url.searchParams.get("scope") ?? "").trim().toLowerCase();
  const reviewId = String(url.searchParams.get("id") ?? "").trim();
  if (scope === "website" && reviewId) {
    const viewerIdParam = String(url.searchParams.get("reviewer_user_id") ?? "").trim();
    const allowedOwners = new Set([user.id, ...(viewerIdParam && UUID_RE.test(viewerIdParam) ? [viewerIdParam] : [])]);
    const admin = createAdminClient();
    const items = await readWebsiteFeedbackRows(admin);
    const nextItems = items.filter((r) => !(String(r.id) === reviewId && allowedOwners.has(String(r.reviewer_user_id))));
    await writeWebsiteFeedbackRows(admin, nextItems);
    return NextResponse.json({ success: true });
  }
  if (!reviewId || !UUID_RE.test(reviewId)) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Valid review id is required." } },
      { status: 400 },
    );
  }

  const viewerIdParam = String(url.searchParams.get("reviewer_user_id") ?? "").trim();
  const deleteOwnerId = viewerIdParam && UUID_RE.test(viewerIdParam) ? viewerIdParam : user.id;

  const admin = createAdminClient();
  let { error } = await admin
    .from("account_reviews")
    .delete()
    .eq("id", reviewId)
    .in("reviewer_user_id", Array.from(new Set([user.id, deleteOwnerId])));

  if (isMissingAccountReviewsSchemaError(error)) {
    await ensureAccountReviewsSchema();
    const ok = await pgDeleteReview(reviewId, deleteOwnerId);
    if (ok) error = null;
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 },
    );
  }

  return NextResponse.json({ success: true });
}
