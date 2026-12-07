import { NextResponse } from "next/server";
import { Pool } from "pg";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { v4 as uuidv4 } from "uuid";
import { ensureRepostSchema, isMissingRepostSchemaError, recalculateAndUpdateRepostCount } from "@/lib/supabase/ensure-repost-schema";
import { ensurePostTypesSchema, isMissingPostTypesSchemaError } from "@/lib/supabase/ensure-post-types-schema";
import { ensurePostAvatarSchema, isMissingPostAvatarSchemaError } from "@/lib/supabase/ensure-post-avatar-schema";
import { ensureProductPostSchema, isMissingProductPostSchemaError } from "@/lib/supabase/ensure-product-post-schema";
import { ensureServicePostSchema, isMissingServicePostSchemaError } from "@/lib/supabase/ensure-service-post-schema";

function normalizeMediaUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (!["http:", "https:"].includes(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const [authRes, body] = await Promise.all([
    supabase.auth.getUser(),
    request.json().catch(() => ({})),
  ]);
  const { data: { user }, error: authError } = authRes;
  if (authError || !user) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } }, { status: 401 });
  }

  const {
    type, types, content, media_url, visibility = "public", location, latitude, longitude,
    media_ids = [], scheduled_at, reposted_post_id = null, avatar_tag = null, author_id = null,
    product_initial_price = null, product_final_price = null, product_category = null, product_rating = null,
    service_initial_price = null, service_final_price = null,
    service_initial_min_price = null, service_initial_max_price = null,
    service_final_min_price = null, service_final_max_price = null,
    service_category = null, service_rating = null
  } = body;

  const parseNum = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(String(v).replace(/[^0-9.]/g, ""));
    return Number.isFinite(n) ? n : null;
  };
  const parsedInitialPrice = parseNum(product_initial_price);
  const parsedFinalPrice = parseNum(product_final_price);
  const computedOfferPct =
    parsedInitialPrice !== null && parsedFinalPrice !== null && parsedInitialPrice > 0 && parsedInitialPrice > parsedFinalPrice
      ? Math.round(((parsedInitialPrice - parsedFinalPrice) / parsedInitialPrice) * 100)
      : (parsedInitialPrice !== null && parsedFinalPrice !== null ? 0 : null);
  const normalizedProductCategory = typeof product_category === "string" && product_category.trim()
    ? product_category.trim().slice(0, 120)
    : null;
  const parsedProductRating = parseNum(product_rating);
  const parsedServiceInitialMinPrice = parseNum(service_initial_min_price);
  const parsedServiceInitialMaxPrice = parseNum(service_initial_max_price);
  const parsedServiceFinalMinPrice = parseNum(service_final_min_price);
  const parsedServiceFinalMaxPrice = parseNum(service_final_max_price);
  const parsedServiceInitialPrice = parseNum(service_initial_price) ?? parsedServiceInitialMinPrice;
  const parsedServiceFinalPrice = parseNum(service_final_price) ?? parsedServiceFinalMaxPrice ?? parsedServiceFinalMinPrice;
  const normalizedServiceCategory = typeof service_category === "string" && service_category.trim()
    ? service_category.trim().slice(0, 120)
    : null;
  const parsedServiceRating = parseNum(service_rating);
  const normalizedAvatarTag = (() => {
    const raw = String(avatar_tag ?? "").trim();
    if (!raw) return null;
    if (raw.toUpperCase() === "AVATAR" || raw.toUpperCase() === "@AVATAR") return "@AVATAR";
    if (raw.toLowerCase() === "self" || raw.toLowerCase() === "@self") return "@Self";
    const cleaned = raw.replace(/^(?:♾️|♾|∞|@)+/u, "").trim().toLowerCase().replace(/\s+/g, "-");
    return cleaned ? `@${cleaned}` : "@AVATAR";
  })();
  const validTypes = ["text", "image", "video", "audio", "file", "service", "product", "vacancy", "job", "poll"];
  const allAllowedTypes = new Set([...validTypes, "work", "join", "hire", "marketing", "freelancing", "ads", "payments", "to-let", "free"]);
  const rawTypesList = Array.isArray(types)
    ? types
    : (typeof type === "string" ? type.split(",") : []);
  const normalizedTypes = Array.from(new Set(
    rawTypesList.map((t: unknown) => String(t ?? "").trim().toLowerCase()).filter((t: string) => allAllowedTypes.has(t))
  ));
  if (normalizedTypes.length === 0) {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid post type" } }, { status: 400 });
  }
  const primaryEnumType = normalizedTypes.find((t) => validTypes.includes(t)) || "text";
  const joinedType = normalizedTypes.join(",");
  if (content && content.length > 50000) {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Post too long. Max 50000 characters" } }, { status: 400 });
  }
  if (media_ids.length > 10) {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Too many media items. Max 10" } }, { status: 400 });
  }
  if (!["public", "followers", "private", "close_friends"].includes(visibility)) {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid visibility" } }, { status: 400 });
  }

  const normalizedRepostId = typeof reposted_post_id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reposted_post_id.trim())
    ? reposted_post_id.trim()
    : null;

  const normalizedMediaUrl = normalizeMediaUrl(media_url);
  if (media_url && !normalizedMediaUrl) {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Enter a valid http or https media URL." } }, { status: 400 });
  }

  const adminClient = createAdminClient();
  let effectiveAuthorId = user.id;
  const requestedAuthorId = typeof author_id === "string" ? author_id.trim() : "";
  if (requestedAuthorId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestedAuthorId) && requestedAuthorId !== user.id) {
    const { data: targetProfile } = await adminClient
      .from("profiles")
      .select("id")
      .eq("id", requestedAuthorId)
      .maybeSingle();
    if (targetProfile?.id) {
      effectiveAuthorId = String(targetProfile.id);
    }
  }
  if (media_ids.length > 0) {
    const { data: media } = await adminClient.from("media").select("id, owner_id").in("id", media_ids);
    if (!media || media.length !== media_ids.length) {
      return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid media IDs" } }, { status: 400 });
    }
    if (media.some((m: any) => m.owner_id !== user.id)) {
      return NextResponse.json({ success: false, error: { code: "FORBIDDEN", message: "You don't own some media" } }, { status: 403 });
    }
  }

  if (normalizedRepostId) {
    const { data: existingRepost } = await adminClient
      .from("posts")
      .select(`
        *,
        author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, is_verified, account_type)
      `)
      .eq("author_id", user.id)
      .eq("reposted_post_id", normalizedRepostId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingRepost) {
      const { data: origPost } = await adminClient
        .from("posts")
        .select(`
          id, author_id, type, types, content, media_url, created_at,
          author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, is_verified, account_type)
        `)
        .eq("id", normalizedRepostId)
        .maybeSingle();
      return NextResponse.json({
        success: true,
        data: { ...existingRepost, reposted_post: origPost || null },
        message: "Post already reposted",
      });
    }
  }

  const postId = uuidv4();
  const now = new Date().toISOString();
  const publishedAt = scheduled_at ? null : now;

  const runInsert = (includeTypesCol: boolean, useJoinedType: boolean, includeRepostCol: boolean, includeAvatarCol: boolean = true, includeProductCols: boolean = true, includeServiceCols: boolean = true) =>
    adminClient
      .from("posts")
      .insert({
        id: postId,
        author_id: effectiveAuthorId,
        type: useJoinedType ? joinedType : primaryEnumType,
        ...(includeTypesCol ? { types: normalizedTypes } : {}),
        ...(includeRepostCol && normalizedRepostId ? { reposted_post_id: normalizedRepostId } : {}),
        ...(includeAvatarCol && normalizedAvatarTag ? { avatar_tag: normalizedAvatarTag } : {}),
        ...(includeProductCols && parsedInitialPrice !== null ? { product_initial_price: parsedInitialPrice } : {}),
        ...(includeProductCols && parsedFinalPrice !== null ? { product_final_price: parsedFinalPrice } : {}),
        ...(includeProductCols && computedOfferPct !== null ? { product_offer_percentage: computedOfferPct } : {}),
        ...(includeProductCols && normalizedProductCategory ? { product_category: normalizedProductCategory } : {}),
        ...(includeProductCols && parsedProductRating !== null ? { product_rating: parsedProductRating } : {}),
        ...(includeServiceCols && parsedServiceInitialPrice !== null ? { service_initial_price: parsedServiceInitialPrice } : {}),
        ...(includeServiceCols && parsedServiceFinalPrice !== null ? { service_final_price: parsedServiceFinalPrice } : {}),
        ...(includeServiceCols && parsedServiceInitialMinPrice !== null ? { service_initial_min_price: parsedServiceInitialMinPrice } : {}),
        ...(includeServiceCols && parsedServiceInitialMaxPrice !== null ? { service_initial_max_price: parsedServiceInitialMaxPrice } : {}),
        ...(includeServiceCols && parsedServiceFinalMinPrice !== null ? { service_final_min_price: parsedServiceFinalMinPrice } : {}),
        ...(includeServiceCols && parsedServiceFinalMaxPrice !== null ? { service_final_max_price: parsedServiceFinalMaxPrice } : {}),
        ...(includeServiceCols && normalizedServiceCategory ? { service_category: normalizedServiceCategory } : {}),
        ...(includeServiceCols && parsedServiceRating !== null ? { service_rating: parsedServiceRating } : {}),
        content: content || null,
        media_url: normalizedMediaUrl,
        visibility,
        location: location || null,
        latitude: latitude || null,
        longitude: longitude || null,
        scheduled_at: scheduled_at || null,
        published_at: publishedAt,
      })
      .select(`
        *,
        author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, is_verified, account_type)
      `)
      .single();

  let includeTypes = true;
  let includeJoined = true;
  let includeRepost = true;

  let includeAvatar = true;
  let { data: post, error: postError } = await runInsert(includeTypes, includeJoined, includeRepost, includeAvatar);
  if (postError && isMissingPostTypesSchemaError(postError)) {
    const ensured = await ensurePostTypesSchema();
    includeTypes = ensured;
    includeJoined = ensured;
    ({ data: post, error: postError } = await runInsert(includeTypes, includeJoined, includeRepost));
    if (postError && isMissingPostTypesSchemaError(postError)) {
      includeTypes = false;
      includeJoined = false;
      ({ data: post, error: postError } = await runInsert(includeTypes, includeJoined, includeRepost));
    }
  }
  if (postError && isMissingRepostSchemaError(postError)) {
    const ensuredRepost = await ensureRepostSchema();
    includeRepost = ensuredRepost;
    ({ data: post, error: postError } = await runInsert(includeTypes, includeJoined, includeRepost));
  }

  if (postError && isMissingPostAvatarSchemaError(postError)) {
    const ensuredAv = await ensurePostAvatarSchema();
    if (ensuredAv) {
      await new Promise((r) => setTimeout(r, 200));
      ({ data: post, error: postError } = await runInsert(includeTypes, includeJoined, includeRepost, true));
    }
    if (postError && isMissingPostAvatarSchemaError(postError)) {
      includeAvatar = false;
      ({ data: post, error: postError } = await runInsert(includeTypes, includeJoined, includeRepost, false));
    }
  }

  let includeProductCols = true;
  if (postError && isMissingProductPostSchemaError(postError)) {
    const ensuredProd = await ensureProductPostSchema();
    if (ensuredProd) {
      await new Promise((r) => setTimeout(r, 200));
      ({ data: post, error: postError } = await runInsert(includeTypes, includeJoined, includeRepost, includeAvatar, true));
    }
    if (postError && isMissingProductPostSchemaError(postError)) {
      includeProductCols = false;
      ({ data: post, error: postError } = await runInsert(includeTypes, includeJoined, includeRepost, includeAvatar, false));
    }
  }

  let includeServiceCols = true;
  if (postError && isMissingServicePostSchemaError(postError)) {
    const ensuredSvc = await ensureServicePostSchema();
    if (ensuredSvc) {
      await new Promise((r) => setTimeout(r, 200));
      ({ data: post, error: postError } = await runInsert(includeTypes, includeJoined, includeRepost, includeAvatar, includeProductCols, true));
    }
    if (postError && isMissingServicePostSchemaError(postError)) {
      includeServiceCols = false;
      ({ data: post, error: postError } = await runInsert(includeTypes, includeJoined, includeRepost, includeAvatar, includeProductCols, false));
    }
  }

  if (postError) {
    return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: postError.message } }, { status: 500 });
  }

  if (!includeServiceCols && post?.id && process.env.DATABASE_URL && (parsedServiceInitialPrice !== null || parsedServiceFinalPrice !== null || parsedServiceInitialMinPrice !== null || parsedServiceInitialMaxPrice !== null || parsedServiceFinalMinPrice !== null || parsedServiceFinalMaxPrice !== null || normalizedServiceCategory || parsedServiceRating !== null)) {
    try {
      const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
      await pool.query(
        "UPDATE public.posts SET service_initial_price = $1, service_final_price = $2, service_initial_min_price = $3, service_initial_max_price = $4, service_final_min_price = $5, service_final_max_price = $6, service_category = $7, service_rating = $8 WHERE id = $9",
        [parsedServiceInitialPrice, parsedServiceFinalPrice, parsedServiceInitialMinPrice, parsedServiceInitialMaxPrice, parsedServiceFinalMinPrice, parsedServiceFinalMaxPrice, normalizedServiceCategory, parsedServiceRating, post.id]
      );
      await pool.end().catch(() => {});
      (post as any).service_initial_price = parsedServiceInitialPrice;
      (post as any).service_final_price = parsedServiceFinalPrice;
      (post as any).service_initial_min_price = parsedServiceInitialMinPrice;
      (post as any).service_initial_max_price = parsedServiceInitialMaxPrice;
      (post as any).service_final_min_price = parsedServiceFinalMinPrice;
      (post as any).service_final_max_price = parsedServiceFinalMaxPrice;
      (post as any).service_category = normalizedServiceCategory;
      (post as any).service_rating = parsedServiceRating;
    } catch {}
  }

  if (!includeProductCols && post?.id && process.env.DATABASE_URL && (parsedInitialPrice !== null || parsedFinalPrice !== null || normalizedProductCategory || parsedProductRating !== null)) {
    try {
      const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
      await pool.query(
        "UPDATE public.posts SET product_initial_price = $1, product_final_price = $2, product_offer_percentage = $3, product_category = $4, product_rating = $5 WHERE id = $6",
        [parsedInitialPrice, parsedFinalPrice, computedOfferPct, normalizedProductCategory, parsedProductRating, post.id]
      );
      await pool.end().catch(() => {});
      (post as any).product_initial_price = parsedInitialPrice;
      (post as any).product_final_price = parsedFinalPrice;
      (post as any).product_offer_percentage = computedOfferPct;
      (post as any).product_category = normalizedProductCategory;
      (post as any).product_rating = parsedProductRating;
    } catch {}
  }

  if (!includeAvatar && normalizedAvatarTag && post?.id && process.env.DATABASE_URL) {
    try {
      const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
      await pool.query("UPDATE public.posts SET avatar_tag = $1 WHERE id = $2", [normalizedAvatarTag, post.id]);
      await pool.end().catch(() => {});
      (post as any).avatar_tag = normalizedAvatarTag;
    } catch {}
  }

  if (media_ids.length > 0) {
    const postMedia = media_ids.map((mediaId: string, index: number) => ({ post_id: postId, media_id: mediaId, display_order: index }));
    const { error: pmError } = await adminClient.from("post_media").insert(postMedia);
    if (pmError) {
      await adminClient.from("posts").delete().eq("id", postId);
      return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: pmError.message } }, { status: 500 });
    }
  }

  void processTags(adminClient, postId, content, user.id);

  let repostedPostData: any = null;
  if (normalizedRepostId) {
    try {
      const { data: existingShare } = await adminClient
        .from("post_shares")
        .select("id")
        .eq("post_id", normalizedRepostId)
        .eq("user_id", user.id)
        .eq("share_type", "repost")
        .limit(1)
        .maybeSingle();
      if (!existingShare) {
        await adminClient.from("post_shares").insert({
          post_id: normalizedRepostId,
          user_id: user.id,
          share_type: "repost",
        });
      }
      await recalculateAndUpdateRepostCount(adminClient, normalizedRepostId);
    } catch {}
    const { data: origPost } = await adminClient
      .from("posts")
      .select(`
        id, author_id, type, types, content, media_url, created_at,
        author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, is_verified, account_type)
      `)
      .eq("id", normalizedRepostId)
      .maybeSingle();
    repostedPostData = origPost || null;
  }

  return NextResponse.json({
    success: true,
    data: post ? { ...post, reposted_post: repostedPostData } : post,
    message: "Post created successfully",
  });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } }, { status: 401 });
  }

  const { id, content, media_url } = await request.json();
  if (!id) {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Post ID is required" } }, { status: 400 });
  }

  const updates: Record<string, any> = { updated_at: new Date().toISOString(), is_edited: true };
  if (content !== undefined) updates.content = content || null;
  if (media_url !== undefined) {
    const normalized = normalizeMediaUrl(media_url);
    if (media_url && !normalized) {
      return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Enter a valid http or https media URL." } }, { status: 400 });
    }
    updates.media_url = normalized;
  }

  const adminClient = createAdminClient();
  const { data: post, error } = await adminClient
    .from("posts")
    .update(updates)
    .eq("id", id)
    .eq("author_id", user.id)
    .select(`
      *,
      author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, is_verified)
    `)
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: error.message } }, { status: 500 });
  }

  return NextResponse.json({ success: true, data: post, message: "Post updated successfully" });
}

async function processTags(adminClient: any, postId: string, content: string | null, userId: string) {
  if (!content) return;
  const tags = [...new Set((content.match(/#[\w\u0080-\uFFFF]+/g) || []).map(m => m.slice(1).toLowerCase()))];
  for (const tag of tags) {
    const { data: ex } = await adminClient.from("hashtags").select("id").eq("tag", tag).maybeSingle();
    const hid = ex?.id || (await adminClient.from("hashtags").insert({ tag, post_count: 0 }).select("id").single()).data?.id;
    if (hid) {
      await adminClient.from("post_hashtags").upsert({ post_id: postId, hashtag_id: hid }, { onConflict: "post_id,hashtag_id" });
    }
  }
  const mentions = [...new Set((content.match(/(?:♾️|♾|@)[\w.]+/gu) || []).map(m => m.replace(/^(?:♾️|♾|@)+/u, "").toLowerCase()))];
  for (const un of mentions) {
    const { data: u } = await adminClient.from("profiles").select("id").in("username", [`♾️${un}`, un]).maybeSingle();
    if (u && u.id !== userId) {
      await adminClient.from("mentions").upsert({ post_id: postId, mentioned_user_id: u.id }, { onConflict: "post_id,mentioned_user_id" });
      await adminClient.from("notifications").insert({ user_id: u.id, type: "mention", title: "New mention", body: "Someone mentioned you", reference_id: postId, reference_type: "post" });
    }
  }
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } }, { status: 401 });
  }
  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    const { data, error } = await supabase.rpc("get_post_with_details", { p_post_id: id, p_viewer_id: user.id });
    if (error || !data?.length) {
      return NextResponse.json({ success: false, error: { code: "NOT_FOUND", message: "Post not found" } }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: data[0] });
  }
  return NextResponse.redirect(new URL("/api/posts/feed", request.url));
}