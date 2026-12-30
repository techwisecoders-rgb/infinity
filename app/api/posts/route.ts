import { NextResponse } from "next/server";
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

  // Sort each account's posts oldest -> newest so index 0 = 1st post, index 1 = 2nd post, index 2 = 3rd post, ...
  let maxRounds = 0;
  for (const accountKey of accountOrder) {
    const accountPosts = buckets.get(accountKey)!;
    accountPosts.sort((a, b) => {
      const ta = a?.created_at ? new Date(a.created_at).getTime() || 0 : 0;
      const tb = b?.created_at ? new Date(b.created_at).getTime() || 0 : 0;
      return ta - tb;
    });
    if (accountPosts.length > maxRounds) {
      maxRounds = accountPosts.length;
    }
  }

  // Display highest round at the top: all Nth posts, then all (N-1)th posts, ..., down to all 1st posts
  const distributed: T[] = [];
  for (let round = maxRounds - 1; round >= 0; round -= 1) {
    for (const accountKey of accountOrder) {
      const accountPosts = buckets.get(accountKey);
      if (accountPosts && round < accountPosts.length) {
        distributed.push(accountPosts[round]);
      }
    }
  }

  return distributed;
}

/** Page size for Supabase range pagination when fetching all posts. */
const FEED_PAGE_SIZE = 1000;

export async function GET(request: Request) {
  const admin = createAdminClient();

  const { searchParams } = new URL(request.url);
  const rawLimit = String(searchParams.get("limit") ?? "all").trim().toLowerCase();
  const isFetchAll = !rawLimit || rawLimit === "all";
  const parsedLimit = isFetchAll ? null : parseInt(rawLimit, 10);
  const limit =
    parsedLimit && Number.isFinite(parsedLimit) && parsedLimit > 0
      ? parsedLimit
      : null;

  // Auth is only needed for the "mine" feed and for per-user flags
  // (liked/bookmarked/following). Anonymous home/author requests skip the
  // Supabase Auth network call entirely; when a session cookie exists the
  // check runs concurrently with the feed query below.
  const needsAuth =
    String(searchParams.get("feed_type") || "home") === "mine" ||
    request.headers.get("cookie")?.includes("-auth-token") === true;
  const userPromise = needsAuth
    ? createClient()
        .then((supabase) => supabase.auth.getUser())
        .then(({ data }) => data.user ?? null)
        .catch(() => null)
    : Promise.resolve(null);
  let user: Awaited<typeof userPromise> = null;
  const feedType = searchParams.get("feed_type") || "home";
  const postTypeParam = String(searchParams.get("post_type") ?? "").trim().toLowerCase();
  const ALLOWED_POST_TYPES = new Set(["text", "image", "video", "audio", "file", "service", "product", "vacancy", "job", "poll", "work", "join", "hire", "marketing", "freelancing", "ads", "payments", "to-let", "free"]);
  const authorIdParam = String(searchParams.get("author_id") ?? "").trim();
  const isAuthorUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(authorIdParam);

  // NOTE: the "mine" 401 check happens after `user` is resolved below,
  // just before the first feed query.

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
    if (limit !== null) { q = q.limit(limit); }

    if (feedType === "mine" && user) {
      q = q.eq("author_id", user.id);
    } else if (feedType === "author" && isAuthorUuid) {
      q = q.eq("author_id", authorIdParam).or("visibility.eq.public,visibility.is.null");
    } else {
      q = q.or("visibility.eq.public,visibility.is.null");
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
    let from = 0;
    while (true) {
      const to = from + FEED_PAGE_SIZE - 1;
      const { data, error } = await runFeedQuery(
        withContactCols,
        withRepostCol,
        withAvatarCol,
        withProductCols,
        withServiceCols
      ).range(from, to);
      if (error) {
        return { data: null, error };
      }
      const batch = Array.isArray(data) ? data : [];
      allRows.push(...batch);
      if (batch.length < FEED_PAGE_SIZE) {
        break;
      }
      from += FEED_PAGE_SIZE;
    }
    return { data: allRows, error: null };
  };

  // Resolve auth: sequential for "mine" (the query filters by user.id);
  // overlapped with the feed query for home/author feeds.
  if (feedType === "mine") {
    user = await userPromise;
    if (!user) {
      return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } }, { status: 401 });
    }
  }
  const firstFetchPromise = fetchAllOrLimited(true);
  if (feedType !== "mine") {
    user = await userPromise;
  }
  let { data: posts, error } = await firstFetchPromise;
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

  // Performance: the old code spun up a brand-new raw pg Pool + connection
  // on every feed request just to backfill avatar_tag when the column was
  // absent from the select. That is removed: when avatar_tag is missing,
  // ensurePostAvatarSchema() below (in the error-retry chain / main query
  // select) handles it, and the author avatar-tag maps further down provide
  // a fallback tag per post. No per-request connection churn.
  const commentCountMap = new Map<string, number>();
  let hasLiveCommentCounts = false;
  const repostUsersByPost = new Map<string, Set<string>>();
  let hasLiveRepostCounts = false;
  if (postIds.length > 0) {
    try {
      // Comment counts, repost shares and repost posts are independent —
      // run them concurrently instead of sequentially.
      const [
        { data: commentRows, error: commentCountErr },
        { data: shareRows, error: shareErr },
        { data: repostPostRows, error: repostPostErr },
      ] = await Promise.all([
        admin
          .from("comments")
          .select("post_id")
          .in("post_id", postIds)
          .is("deleted_at", null),
        admin
          .from("post_shares")
          .select("post_id, user_id")
          .in("post_id", postIds)
          .eq("share_type", "repost"),
        admin
          .from("posts")
          .select("reposted_post_id, author_id")
          .in("reposted_post_id", postIds)
          .is("deleted_at", null),
      ]);
      if (!commentCountErr && Array.isArray(commentRows)) {
        hasLiveCommentCounts = true;
        for (const cr of commentRows) {
          const pid = String((cr as any).post_id || "");
          if (pid) commentCountMap.set(pid, (commentCountMap.get(pid) || 0) + 1);
        }
      }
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
    // Performance: likes/bookmarks/reposts are constrained to the posts in
    // this page (the old code fetched the viewer's entire history on every
    // feed request). Follows/supports still load fully — they're small and
    // needed to compute per-author support flags across the page.
    const [{ data: likes }, { data: bookmarks }, { data: reposts }, { data: followsRes }, { data: targetSupRes }, { data: netSupRes }] = await Promise.all([
      admin.from("post_likes").select("post_id").eq("user_id", user.id).in("post_id", postIds),
      admin.from("bookmarks").select("post_id").eq("user_id", user.id).in("post_id", postIds),
      admin.from("post_shares").select("post_id").eq("user_id", user.id).eq("share_type", "repost").in("post_id", postIds),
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
        like_count,
        comment_count,
        repost_count,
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
    const origLikedSet = new Set<string>();
    const origRepostedSet = new Set<string>();
    if (!authError && user && repostIds.length > 0) {
      try {
        const [{ data: origLikes }, { data: origReposts }] = await Promise.all([
          admin.from("post_likes").select("post_id").eq("user_id", user.id).in("post_id", repostIds),
          admin.from("post_shares").select("post_id").eq("user_id", user.id).eq("share_type", "repost").in("post_id", repostIds),
        ]);
        for (const r of origLikes || []) if (r?.post_id) origLikedSet.add(String(r.post_id));
        for (const r of origReposts || []) if (r?.post_id) origRepostedSet.add(String(r.post_id));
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
        like_count: Number(op.like_count || 0),
        comment_count: Number(op.comment_count || 0),
        repost_count: Number(op.repost_count || 0),
        user_has_liked: origLikedSet.has(String(op.id)),
        user_has_reposted: origRepostedSet.has(String(op.id)),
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
      const [{ data: wpRows }, { data: bpRowsInitial, error: bpErr }] = await Promise.all([
        admin.from("worker_profiles").select("user_id, profile_image, profession, sections").in("user_id", allAuthorIds),
        admin.from("business_profiles").select("user_id, tagline, business_avatar").in("user_id", allAuthorIds),
      ]);
      let bpRows = bpRowsInitial;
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


function normalizeMediaUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim();
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (!["http:", "https:"].includes(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function toFiniteNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

async function processPostTags(adminClient: any, postId: string, content: string | null, userId: string) {
  if (!content) return;
  try {
    const tags = Array.from(new Set((content.match(/#[\w\u0080-\uFFFF]+/g) || []).map((m) => m.slice(1).toLowerCase())));
    for (const tag of tags) {
      const { data: ex } = await adminClient.from("hashtags").select("id").eq("tag", tag).maybeSingle();
      let hid = ex?.id;
      if (!hid) {
        const ins = await adminClient.from("hashtags").insert({ tag, post_count: 0 }).select("id").single();
        hid = ins.data?.id;
      }
      if (hid) {
        await adminClient.from("post_hashtags").upsert({ post_id: postId, hashtag_id: hid }, { onConflict: "post_id,hashtag_id" });
      }
    }
    const mentions = Array.from(new Set((content.match(/(?:♾️|♾|@)[\w.]+/gu) || []).map((m) => m.replace(/^(?:♾️|♾|@)+/u, "").toLowerCase())));
    for (const un of mentions) {
      const { data: u } = await adminClient.from("profiles").select("id").in("username", [`♾️${un}`, un]).maybeSingle();
      if (u && u.id !== userId) {
        await adminClient.from("mentions").upsert({ post_id: postId, mentioned_user_id: u.id }, { onConflict: "post_id,mentioned_user_id" });
        await adminClient.from("notifications").insert({ user_id: u.id, type: "mention", title: "New mention", body: "Someone mentioned you", reference_id: postId, reference_type: "post" });
      }
    }
  } catch {}
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } }, { status: 401 });
  }

  let body: Record<string, any> = {};
  try {
    body = (await request.json()) as Record<string, any>;
  } catch {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid JSON body" } }, { status: 400 });
  }

  const {
    type,
    types,
    content,
    media_url,
    visibility = "public",
    location,
    latitude,
    longitude,
    media_ids = [],
    scheduled_at,
    reposted_post_id = null,
    avatar_tag,
    product_initial_price,
    product_final_price,
    product_offer_percentage,
    product_category,
    product_rating,
    service_initial_price,
    service_final_price,
    service_initial_min_price,
    service_initial_max_price,
    service_final_min_price,
    service_final_max_price,
    service_category,
    service_rating,
  } = body;

  const validTypes = new Set(["text", "image", "video", "audio", "file", "service", "product", "vacancy", "job", "poll"]);
  const rawType = String(type || "text").trim().toLowerCase();
  const typesArray = Array.isArray(types)
    ? types.map((t: unknown) => String(t || "").trim().toLowerCase()).filter(Boolean)
    : [];
  const safeType = validTypes.has(rawType)
    ? rawType
    : (typesArray.find((t) => validTypes.has(t)) || "text");

  if (!validTypes.has(safeType)) {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid post type" } }, { status: 400 });
  }
  if (typeof content === "string" && content.length > 50000) {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Post too long. Max 50000 characters" } }, { status: 400 });
  }
  const safeMediaIds = Array.isArray(media_ids) ? media_ids : [];
  if (safeMediaIds.length > 10) {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Too many media items. Max 10" } }, { status: 400 });
  }
  const safeVisibility = typeof visibility === "string" && ["public", "followers", "private", "close_friends"].includes(visibility)
    ? visibility
    : "public";

  const normalizedMediaUrl = normalizeMediaUrl(media_url);
  if (media_url && !normalizedMediaUrl) {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Enter a valid http or https media URL." } }, { status: 400 });
  }

  const adminClient = createAdminClient();
  if (safeMediaIds.length > 0) {
    const { data: media } = await adminClient.from("media").select("id, owner_id").in("id", safeMediaIds);
    if (!media || media.length !== safeMediaIds.length) {
      return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid media IDs" } }, { status: 400 });
    }
    if (media.some((m: any) => m.owner_id !== user.id)) {
      return NextResponse.json({ success: false, error: { code: "FORBIDDEN", message: "You don't own some media" } }, { status: 403 });
    }
  }

  const postId = crypto.randomUUID();
  const now = new Date().toISOString();
  const publishedAt = scheduled_at ? null : now;

  const baseInsert: Record<string, any> = {
    id: postId,
    author_id: user.id,
    type: safeType,
    content: typeof content === "string" ? content : (content || null),
    media_url: normalizedMediaUrl,
    visibility: safeVisibility,
    location: location || null,
    latitude: latitude || null,
    longitude: longitude || null,
    scheduled_at: scheduled_at || null,
    published_at: publishedAt,
  };

  let withTypes = typesArray.length > 0;
  let withRepost = Boolean(reposted_post_id);
  let withAvatar = typeof avatar_tag === "string" && avatar_tag.trim().length > 0;
  let withProduct =
    product_initial_price !== undefined ||
    product_final_price !== undefined ||
    product_offer_percentage !== undefined ||
    Boolean(product_category) ||
    product_rating !== undefined;
  let withService =
    service_initial_price !== undefined ||
    service_final_price !== undefined ||
    service_initial_min_price !== undefined ||
    service_initial_max_price !== undefined ||
    service_final_min_price !== undefined ||
    service_final_max_price !== undefined ||
    Boolean(service_category) ||
    service_rating !== undefined;

  const buildPayload = () => {
    const payload: Record<string, any> = { ...baseInsert };
    if (withTypes) payload.types = typesArray;
    if (withRepost && reposted_post_id) payload.reposted_post_id = reposted_post_id;
    if (withAvatar) payload.avatar_tag = String(avatar_tag).trim();
    if (withProduct) {
      payload.product_initial_price = toFiniteNumberOrNull(product_initial_price);
      payload.product_final_price = toFiniteNumberOrNull(product_final_price);
      payload.product_offer_percentage = toFiniteNumberOrNull(product_offer_percentage);
      payload.product_category = product_category ? String(product_category).trim() : null;
      payload.product_rating = toFiniteNumberOrNull(product_rating);
    }
    if (withService) {
      payload.service_initial_price = toFiniteNumberOrNull(service_initial_price);
      payload.service_final_price = toFiniteNumberOrNull(service_final_price);
      payload.service_initial_min_price = toFiniteNumberOrNull(service_initial_min_price);
      payload.service_initial_max_price = toFiniteNumberOrNull(service_initial_max_price);
      payload.service_final_min_price = toFiniteNumberOrNull(service_final_min_price);
      payload.service_final_max_price = toFiniteNumberOrNull(service_final_max_price);
      payload.service_category = service_category ? String(service_category).trim() : null;
      payload.service_rating = toFiniteNumberOrNull(service_rating);
    }
    return payload;
  };

  const runInsert = () =>
    adminClient
      .from("posts")
      .insert(buildPayload())
      .select(`
        *,
        author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, is_verified, account_type)
      `)
      .single();

  let { data: post, error: postError } = await runInsert();
  if (postError && withTypes && isMissingPostTypesSchemaError(postError)) {
    const ok = await ensurePostTypesSchema();
    withTypes = ok;
    ({ data: post, error: postError } = await runInsert());
    if (postError && isMissingPostTypesSchemaError(postError)) {
      withTypes = false;
      ({ data: post, error: postError } = await runInsert());
    }
  }
  if (postError && withAvatar && isMissingPostAvatarSchemaError(postError)) {
    const ok = await ensurePostAvatarSchema();
    withAvatar = ok;
    ({ data: post, error: postError } = await runInsert());
    if (postError && isMissingPostAvatarSchemaError(postError)) {
      withAvatar = false;
      ({ data: post, error: postError } = await runInsert());
    }
  }
  if (postError && withProduct && isMissingProductPostSchemaError(postError)) {
    const ok = await ensureProductPostSchema();
    withProduct = ok;
    ({ data: post, error: postError } = await runInsert());
    if (postError && isMissingProductPostSchemaError(postError)) {
      withProduct = false;
      ({ data: post, error: postError } = await runInsert());
    }
  }
  if (postError && withService && isMissingServicePostSchemaError(postError)) {
    const ok = await ensureServicePostSchema();
    withService = ok;
    ({ data: post, error: postError } = await runInsert());
    if (postError && isMissingServicePostSchemaError(postError)) {
      withService = false;
      ({ data: post, error: postError } = await runInsert());
    }
  }
  if (postError && withRepost && isMissingRepostSchemaError(postError)) {
    const ok = await ensureRepostSchema();
    withRepost = ok;
    ({ data: post, error: postError } = await runInsert());
    if (postError && isMissingRepostSchemaError(postError)) {
      withRepost = false;
      ({ data: post, error: postError } = await runInsert());
    }
  }

  if (postError) {
    return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: postError.message } }, { status: 500 });
  }

  if (safeMediaIds.length > 0) {
    const postMedia = safeMediaIds.map((mediaId: string, index: number) => ({ post_id: postId, media_id: mediaId, display_order: index }));
    const { error: pmError } = await adminClient.from("post_media").insert(postMedia);
    if (pmError) {
      await adminClient.from("posts").delete().eq("id", postId);
      return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: pmError.message } }, { status: 500 });
    }
  }

  await processPostTags(adminClient, postId, typeof content === "string" ? content : null, user.id);

  return NextResponse.json({ success: true, data: post, message: "Post created successfully" });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } }, { status: 401 });
  }

  let body: Record<string, any> = {};
  try {
    body = (await request.json()) as Record<string, any>;
  } catch {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid JSON body" } }, { status: 400 });
  }

  const { id, content, media_url } = body;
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
      author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, is_verified, account_type)
    `)
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: error.message } }, { status: 500 });
  }

  return NextResponse.json({ success: true, data: post, message: "Post updated successfully" });
}
