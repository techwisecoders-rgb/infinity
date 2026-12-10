import { NextResponse } from "next/server";
import { ensureAllAccountProfilesBackfilled } from "@/lib/supabase/backfill-account-profiles";
import { Pool } from "pg";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureProfileContactSchema, isMissingProfileContactSchemaError } from "@/lib/supabase/ensure-profile-contact-schema";
import { ensurePostTypesSchema, isMissingPostTypesSchemaError } from "@/lib/supabase/ensure-post-types-schema";
import { ensureRepostSchema, isMissingRepostSchemaError } from "@/lib/supabase/ensure-repost-schema";
import { ensurePostAvatarSchema, isMissingPostAvatarSchemaError } from "@/lib/supabase/ensure-post-avatar-schema";
import { ensureProductPostSchema, isMissingProductPostSchemaError } from "@/lib/supabase/ensure-product-post-schema";
import { ensureServicePostSchema, isMissingServicePostSchemaError } from "@/lib/supabase/ensure-service-post-schema";

function distributePostsRoundRobinByAccount<T extends Record<string, any>>(posts: T[]): T[] {
  if (!Array.isArray(posts) || posts.length <= 1) return posts;

  const buckets = new Map<string, T[]>();
  const accountOrder: string[] = [];

  for (const post of posts) {
    if (!post) continue;
    const accountKey = String(post.author_id || post.author?.id || post.id || "");
    if (!buckets.has(accountKey)) {
      buckets.set(accountKey, []);
      accountOrder.push(accountKey);
    }
    buckets.get(accountKey)!.push(post);
  }

  const distributed: T[] = [];
  let round = 0;
  let remaining = true;

  while (remaining) {
    remaining = false;
    for (const accountKey of accountOrder) {
      const accountPosts = buckets.get(accountKey);
      if (accountPosts && round < accountPosts.length) {
        distributed.push(accountPosts[round]);
        if (round + 1 < accountPosts.length) {
          remaining = true;
        }
      }
    }
    round += 1;
  }

  return distributed;
}

export async function GET(request: Request) {
  void ensureAllAccountProfilesBackfilled();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const admin = createAdminClient();

  const { searchParams } = new URL(request.url);
  const rawLimit = String(searchParams.get("limit") ?? "all").trim().toLowerCase();
  const parsedLimit = rawLimit === "all" ? null : parseInt(rawLimit, 10);
  const limit = parsedLimit && Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : null;
  const feedType = searchParams.get("feed_type") || "home";
  const postTypeParam = String(searchParams.get("post_type") ?? "").trim().toLowerCase();
  const ENUM_POST_TYPES = new Set(["text", "image", "video", "audio", "file", "service", "product", "vacancy", "job", "poll"]);
  const ALLOWED_POST_TYPES = new Set(["text", "image", "video", "audio", "file", "service", "product", "vacancy", "job", "poll", "work", "join", "hire", "marketing", "freelancing", "ads", "payments", "to-let", "free"]);
  const authorIdParam = String(searchParams.get("author_id") ?? "").trim();
  const isAuthorUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(authorIdParam);

  if (feedType === "mine" && !user) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } }, { status: 401 });
  }

  const runFeedQuery = (withContactCols: boolean, withRepostCol: boolean = true, withAvatarCol: boolean = true, withProductCols: boolean = true, withServiceCols: boolean = true) => {
    const authorCols = withContactCols
      ? "id, username, display_name, avatar_url, is_verified, account_type, contact_phone, contact_email, contact_location"
      : "id, username, display_name, avatar_url, is_verified, account_type";
    const repostCol = withRepostCol ? "reposted_post_id," : "";
    const avatarTagCol = withAvatarCol ? "avatar_tag," : "";
    const productCols = withProductCols
      ? "product_initial_price, product_final_price, product_offer_percentage, product_category, product_rating,"
      : "";
    const serviceCols = withServiceCols
      ? "service_initial_price, service_final_price, service_initial_min_price, service_initial_max_price, service_final_min_price, service_final_max_price, service_category, service_rating,"
      : "";
    let q = admin
      .from("posts")
      .select(`
        id,
        author_id,
        type,
        types,
        content,
        media_url,
        visibility,
        like_count,
        comment_count,
        share_count,
        repost_count,
        ${repostCol}
        ${avatarTagCol}
        ${productCols}
        ${serviceCols}
        created_at,
        author:profiles!posts_author_id_fkey(${authorCols})
      `)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    if (limit !== null) {
      q = q.limit(limit);
    }

    if (feedType === "mine" && user) {
      q = q.eq("author_id", user.id);
    } else if (feedType === "author" && isAuthorUuid) {
      q = q.eq("author_id", authorIdParam).eq("visibility", "public");
    } else {
      q = q.eq("visibility", "public");
    }
    if (postTypeParam === "job") {
      q = q.or("type.eq.job,type.ilike.job\\,%,type.ilike.%\\,job,type.ilike.%\\, job,type.ilike.%\\,job\\,%,type.ilike.%\\, job\\,%,types.cs.{job},content.ilike.%#jobrelated%");
    } else if (ALLOWED_POST_TYPES.has(postTypeParam)) {
      q = q.or(`type.eq.${postTypeParam},type.ilike.${postTypeParam}\\,%,type.ilike.%\\,${postTypeParam},type.ilike.%\\, ${postTypeParam},type.ilike.%\\,${postTypeParam}\\,%,type.ilike.%\\, ${postTypeParam}\\,%,types.cs.{${postTypeParam}}`);
    }
    return q;
  };

  const fetchAllOrLimited = async (
    withContactCols: boolean,
    withRepostCol: boolean = true,
    withAvatarCol: boolean = true,
    withProductCols: boolean = true,
    withServiceCols: boolean = true
  ) => {
    if (limit !== null) {
      return runFeedQuery(withContactCols, withRepostCol, withAvatarCol, withProductCols, withServiceCols);
    }
    const allRows: any[] = [];
    const pageSize = 1000;
    let offset = 0;
    while (true) {
      const { data: pageData, error: pageErr } = await runFeedQuery(
        withContactCols,
        withRepostCol,
        withAvatarCol,
        withProductCols,
        withServiceCols
      ).range(offset, offset + pageSize - 1);
      if (pageErr) return { data: null, error: pageErr };
      if (Array.isArray(pageData) && pageData.length > 0) {
        allRows.push(...pageData);
      }
      if (!pageData || pageData.length < pageSize) break;
      offset += pageSize;
    }
    return { data: allRows, error: null };
  };

  let { data: posts, error } = await fetchAllOrLimited(true);
  if (error && isMissingPostTypesSchemaError(error)) {
    await ensurePostTypesSchema();
    ({ data: posts, error } = await fetchAllOrLimited(true));
  }
  if (error && isMissingPostAvatarSchemaError(error)) {
    const ensuredAv = await ensurePostAvatarSchema();
    ({ data: posts, error } = await fetchAllOrLimited(true, true, ensuredAv));
    if (error && isMissingPostAvatarSchemaError(error)) {
      ({ data: posts, error } = await fetchAllOrLimited(true, true, false));
    }
  }
  if (error && isMissingProductPostSchemaError(error)) {
    const ensuredProd = await ensureProductPostSchema();
    ({ data: posts, error } = await fetchAllOrLimited(true, true, true, ensuredProd));
    if (error && isMissingProductPostSchemaError(error)) {
      ({ data: posts, error } = await fetchAllOrLimited(true, true, true, false));
    }
  }
  if (error && isMissingServicePostSchemaError(error)) {
    const ensuredSvc = await ensureServicePostSchema();
    ({ data: posts, error } = await fetchAllOrLimited(true, true, true, true, ensuredSvc));
    if (error && isMissingServicePostSchemaError(error)) {
      ({ data: posts, error } = await fetchAllOrLimited(true, true, true, true, false));
    }
  }
  if (error && isMissingRepostSchemaError(error)) {
    const ensuredRepost = await ensureRepostSchema();
    ({ data: posts, error } = await fetchAllOrLimited(true, ensuredRepost));
    if (error && isMissingRepostSchemaError(error)) {
      ({ data: posts, error } = await fetchAllOrLimited(true, false));
    }
  }
  if (error && isMissingProfileContactSchemaError(error)) {
    const ensured = await ensureProfileContactSchema();
    ({ data: posts, error } = await fetchAllOrLimited(ensured));
    if (error && isMissingProfileContactSchemaError(error)) {
      ({ data: posts, error } = await fetchAllOrLimited(false));
    }
  }
  if (error) {
    return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: error.message } }, { status: 500 });
  }

  const postIds = (posts || []).map((p: any) => p.id);
  if (postIds.length > 0 && (posts || []).some((p: any) => p && p.avatar_tag === undefined) && process.env.DATABASE_URL) {
    try {
      await ensurePostAvatarSchema();
      const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
      const pgRes = await pool.query("SELECT id, avatar_tag FROM public.posts WHERE id = ANY($1::uuid[])", [postIds]);
      await pool.end().catch(() => {});
      const tagById = new Map<string, string>();
      for (const r of pgRes.rows || []) {
        if (r?.id && r?.avatar_tag) tagById.set(String(r.id), String(r.avatar_tag));
      }
      for (const p of posts || []) {
        if (p && p.id && tagById.has(String(p.id))) {
          (p as any).avatar_tag = tagById.get(String(p.id));
        }
      }
    } catch {}
  }
  const commentCountMap = new Map<string, number>();
  let hasLiveCommentCounts = false;
  if (postIds.length > 0) {
    try {
      const { data: commentRows, error: commentCountErr } = await admin
        .from("comments")
        .select("post_id")
        .in("post_id", postIds)
        .is("deleted_at", null)
        .limit(10000);
      if (!commentCountErr && Array.isArray(commentRows)) {
        hasLiveCommentCounts = true;
        for (const cr of commentRows) {
          const pid = String((cr as any).post_id || "");
          if (pid) commentCountMap.set(pid, (commentCountMap.get(pid) || 0) + 1);
        }
      }
    } catch {}
  }

  const repostUsersByPost = new Map<string, Set<string>>();
  let hasLiveRepostCounts = false;
  if (postIds.length > 0) {
    try {
      const [{ data: shareRows, error: shareErr }, { data: repostPostRows, error: repostPostErr }] = await Promise.all([
        admin
          .from("post_shares")
          .select("post_id, user_id")
          .in("post_id", postIds)
          .eq("share_type", "repost")
          .limit(10000),
        admin
          .from("posts")
          .select("reposted_post_id, author_id")
          .in("reposted_post_id", postIds)
          .is("deleted_at", null)
          .limit(10000),
      ]);
      if (!shareErr && Array.isArray(shareRows)) {
        hasLiveRepostCounts = true;
        for (const sr of shareRows) {
          const pid = String((sr as any).post_id || "");
          const uid = String((sr as any).user_id || "");
          if (!pid) continue;
          if (!repostUsersByPost.has(pid)) repostUsersByPost.set(pid, new Set<string>());
          if (uid) repostUsersByPost.get(pid)!.add(uid);
        }
      }
      if (!repostPostErr && Array.isArray(repostPostRows)) {
        hasLiveRepostCounts = true;
        for (const rr of repostPostRows) {
          const pid = String((rr as any).reposted_post_id || "");
          const uid = String((rr as any).author_id || "");
          if (!pid) continue;
          if (!repostUsersByPost.has(pid)) repostUsersByPost.set(pid, new Set<string>());
          if (uid) repostUsersByPost.get(pid)!.add(uid);
        }
      }
    } catch {}
  }

  let likedSet = new Set<string>();
  let bookmarkedSet = new Set<string>();
  let repostedSet = new Set<string>();
  let followedAuthorIds = new Set<string>();
  let supportedTargetKeys = new Set<string>();

  if (user && postIds.length > 0) {
    const [{ data: likes }, { data: bookmarks }, { data: reposts }, { data: followsRes }, { data: targetSupRes }, { data: netSupRes }] = await Promise.all([
      admin.from("post_likes").select("post_id").eq("user_id", user.id),
      admin.from("bookmarks").select("post_id").eq("user_id", user.id),
      admin.from("post_shares").select("post_id").eq("user_id", user.id).eq("share_type", "repost"),
      admin.from("follows").select("following_id").eq("follower_id", user.id),
      admin.from("target_supporters").select("target_key").eq("user_id", user.id),
      admin.from("network_supporters").select("network_id").eq("user_id", user.id),
    ]);
    likedSet = new Set((likes || []).map((r: any) => r.post_id));
    bookmarkedSet = new Set((bookmarks || []).map((r: any) => r.post_id));
    repostedSet = new Set((reposts || []).map((r: any) => r.post_id));
    for (const [pid, uids] of repostUsersByPost.entries()) {
      if (uids.has(String(user.id))) {
        repostedSet.add(pid);
      }
    }
    followedAuthorIds = new Set((followsRes || []).map((r: any) => String(r.following_id || "")).filter(Boolean));
    supportedTargetKeys = new Set((targetSupRes || []).map((r: any) => String(r.target_key || "").trim().toLowerCase()).filter(Boolean));
    const supNetIds = (netSupRes || []).map((r: any) => String(r.network_id || "")).filter(Boolean);
    if (supNetIds.length > 0) {
      try {
        const { data: supNets } = await admin.from("networks").select("owner_id, name, username").in("id", supNetIds);
        for (const sn of supNets || []) {
          if (sn?.owner_id) followedAuthorIds.add(String(sn.owner_id));
          if (sn?.name) supportedTargetKeys.add(String(sn.name).trim().toLowerCase());
          if (sn?.username) supportedTargetKeys.add(String(sn.username).replace(/^(?:♾️|♾|∞|@)+/u, "").trim().toLowerCase());
        }
      } catch {}
    }
  }

  const repostIds = Array.from(new Set((posts || []).map((p: any) => p.reposted_post_id).filter(Boolean)));
  const repostMap = new Map<string, any>();
  if (repostIds.length > 0) {
    const { data: origPosts } = await admin
      .from("posts")
      .select(`
        id,
        author_id,
        type,
        types,
        content,
        media_url,
        created_at,
        author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, is_verified, account_type)
      `)
      .in("id", repostIds);
    const origCreatorIdsMissingAvatar = Array.from(
      new Set(
        (origPosts || [])
          .map((op: any) => (Array.isArray(op?.author) ? op.author[0] : op?.author))
          .filter((a: any) => a && a.id && !a.avatar_url && String(a.account_type || "").toLowerCase() === "creator")
          .map((a: any) => String(a.id))
      )
    );
    const origWorkerAvatarMap = new Map<string, string>();
    if (origCreatorIdsMissingAvatar.length > 0) {
      try {
        const { data: owpRows } = await admin
          .from("worker_profiles")
          .select("user_id, profile_image")
          .in("user_id", origCreatorIdsMissingAvatar);
        if (Array.isArray(owpRows)) {
          for (const wp of owpRows as Array<{ user_id?: string; profile_image?: string | null }>) {
            if (wp?.user_id && wp?.profile_image) {
              origWorkerAvatarMap.set(String(wp.user_id), String(wp.profile_image));
            }
          }
        }
      } catch {}
    }
    for (const op of (origPosts ?? []) as any[]) {
      const rawAuthor = Array.isArray(op.author) ? op.author[0] : op.author;
      const enrichedOrigAuthor =
        rawAuthor && !rawAuthor.avatar_url && origWorkerAvatarMap.has(String(rawAuthor.id))
          ? { ...rawAuthor, avatar_url: origWorkerAvatarMap.get(String(rawAuthor.id)) }
          : rawAuthor;
      repostMap.set(String(op.id), {
        ...op,
        author: enrichedOrigAuthor,
        user_is_supporting: Boolean(
          followedAuthorIds.has(String(enrichedOrigAuthor?.id || op.author_id || "")) ||
          supportedTargetKeys.has(String(enrichedOrigAuthor?.display_name || enrichedOrigAuthor?.username || "").trim().toLowerCase())
        ),
      });
    }
  }

  const allAuthorIds = Array.from(
    new Set(
      [
        ...(posts || []).map((p: any) => p?.author?.id),
        ...Array.from(repostMap.values()).map((rp: any) => rp?.author?.id),
      ]
        .filter(Boolean)
        .map((id: any) => String(id))
    )
  );
  const workerAvatarMap = new Map<string, string>();
  const authorAvatarTagMap = new Map<string, string>();

  if (allAuthorIds.length > 0) {
    try {
      let [{ data: wpRows }, { data: bpRows, error: bpErr }] = await Promise.all([
        admin.from("worker_profiles").select("user_id, profile_image, profession, sections").in("user_id", allAuthorIds),
        admin.from("business_profiles").select("user_id, tagline, business_avatar").in("user_id", allAuthorIds),
      ]);
      if (bpErr) {
        const bpFallback = await admin.from("business_profiles").select("user_id, tagline").in("user_id", allAuthorIds);
        bpRows = bpFallback.data as any;
      }
      if (Array.isArray(wpRows)) {
        for (const wp of wpRows as Array<{ user_id?: string; profile_image?: string | null; profession?: string | null; sections?: any }>) {
          const uid = wp?.user_id ? String(wp.user_id) : "";
          if (!uid) continue;
          if (wp.profile_image) workerAvatarMap.set(uid, String(wp.profile_image));
          const secProfs = Array.isArray(wp.sections?.professions) ? wp.sections.professions : [];
          const profStr = String(wp.profession || "").trim();
          const list = secProfs.length > 0
            ? secProfs.map((s: any) => String(s || "").trim()).filter((s: string) => s && s.toLowerCase() !== "select")
            : profStr.split(",").map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== "select");
          if (list.length === 1) {
            authorAvatarTagMap.set(uid, "@" + list[0].replace(/^@+/, "").toLowerCase());
          } else {
            authorAvatarTagMap.set(uid, "@AVATAR");
          }
        }
      }
      if (Array.isArray(bpRows)) {
        for (const bp of bpRows as Array<{ user_id?: string; tagline?: string | null; business_avatar?: string | null }>) {
          const uid = bp?.user_id ? String(bp.user_id) : "";
          if (!uid) continue;
          const rawBizAvatar = String(bp.business_avatar || "").trim();
          const tl = String(bp.tagline || "").trim();
          const candidate = rawBizAvatar || ( /^@[a-z0-9_-]+$/i.test(tl) ? tl : "" );
          if (candidate && !/[,;/&]/.test(candidate)) {
            const slug = candidate.replace(/^@+/, "").trim().toLowerCase().replace(/\s+/g, "-");
            if (slug) {
              authorAvatarTagMap.set(uid, "@" + slug);
              continue;
            }
          }
          if (!authorAvatarTagMap.has(uid)) {
            authorAvatarTagMap.set(uid, "@AVATAR");
          }
        }
      }
    } catch {}
  }

  for (const [, rp] of repostMap.entries()) {
    if (rp?.author?.id) {
      const uid = String(rp.author.id);
      const acct = String(rp.author.account_type || "").toLowerCase();
      rp.author = {
        ...rp.author,
        avatar_tag: acct === "business"
          ? (authorAvatarTagMap.get(uid) || "@AVATAR")
          : (authorAvatarTagMap.get(uid) || "@AVATAR"),
      };
    }
  }

  const enriched = (posts || []).map((p: any) => ({
    ...p,
    comment_count: hasLiveCommentCounts ? (commentCountMap.get(String(p.id)) ?? 0) : Number(p.comment_count || 0),
    repost_count: hasLiveRepostCounts ? (repostUsersByPost.get(String(p.id))?.size ?? 0) : Number(p.repost_count || 0),
    ...(p.author
      ? {
          author: {
            ...p.author,
            ...(!p.author.avatar_url && workerAvatarMap.has(String(p.author.id))
              ? { avatar_url: workerAvatarMap.get(String(p.author.id)) }
              : {}),
            avatar_tag: (p.avatar_tag && String(p.avatar_tag).trim()) ? String(p.avatar_tag).trim() : (authorAvatarTagMap.get(String(p.author.id)) || "@AVATAR"),
          },
        }
      : {}),
    reposted_post: p.reposted_post_id ? (repostMap.get(String(p.reposted_post_id)) || null) : null,
    user_has_liked: likedSet.has(p.id),
    user_has_bookmarked: bookmarkedSet.has(p.id),
    user_has_reposted: repostedSet.has(p.id),
    user_is_supporting: Boolean(
      followedAuthorIds.has(String(p.author?.id || p.author_id || "")) ||
      supportedTargetKeys.has(String(p.author?.display_name || p.author?.username || "").trim().toLowerCase())
    ),
  }));

  const responsePosts = feedType === "home"
    ? distributePostsRoundRobinByAccount(enriched)
    : enriched;

  return NextResponse.json({
    success: true,
    data: responsePosts,
  });
}