import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function getAdminSupabase(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY"
    );
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export interface PurgeStepResult {
  table: string;
  column: string;
  ok: boolean;
  error?: string;
}

async function safeDeleteEq(
  supabase: SupabaseClient,
  table: string,
  column: string,
  value: string
): Promise<PurgeStepResult> {
  const { error } = await supabase.from(table).delete().eq(column, value);
  if (error) {
    return { table, column, ok: false, error: error.message };
  }
  return { table, column, ok: true };
}

async function safeDeleteIn(
  supabase: SupabaseClient,
  table: string,
  column: string,
  values: string[]
): Promise<PurgeStepResult> {
  if (values.length === 0) {
    return { table, column, ok: true };
  }
  const { error } = await supabase.from(table).delete().in(column, values);
  if (error) {
    return { table, column, ok: false, error: error.message };
  }
  return { table, column, ok: true };
}

export async function purgeUserAccountCompletely(userId: string) {
  const supabase = getAdminSupabase();
  const report: PurgeStepResult[] = [];

  // Fetch auth user email first so email-keyed records (e.g., otp_codes) can be wiped
  let userEmail: string | null = null;
  try {
    const { data: authRes } = await supabase.auth.admin.getUserById(userId);
    userEmail = authRes?.user?.email ?? null;
  } catch {
    // Continue even if auth user is already missing
  }

  // Collect user's posts, comments, stories, networks, teams, conversations, and media IDs
  const [
    { data: userPosts },
    { data: userComments },
    { data: userStories },
    { data: userNetworks },
    { data: userTeams },
    { data: userMedia },
  ] = await Promise.all([
    supabase.from("posts").select("id").eq("author_id", userId),
    supabase.from("comments").select("id").eq("author_id", userId),
    supabase.from("stories").select("id").eq("author_id", userId),
    supabase.from("networks").select("id").eq("owner_id", userId),
    supabase.from("teams").select("id").eq("owner_id", userId),
    supabase.from("media").select("id").eq("owner_id", userId),
  ]);

  const postIds = (userPosts || []).map((r) => String(r.id));
  const commentIds = (userComments || []).map((r) => String(r.id));
  const storyIds = (userStories || []).map((r) => String(r.id));
  const networkIds = (userNetworks || []).map((r) => String(r.id));
  const teamIds = (userTeams || []).map((r) => String(r.id));
  const mediaIds = (userMedia || []).map((r) => String(r.id));

  // Clear child rows tied to the user's posts
  if (postIds.length > 0) {
    const { data: postPolls } = await supabase
      .from("polls")
      .select("id")
      .in("post_id", postIds);
    const pollIds = (postPolls || []).map((p) => String(p.id));

    if (pollIds.length > 0) {
      report.push(await safeDeleteIn(supabase, "poll_votes", "poll_id", pollIds));
      report.push(await safeDeleteIn(supabase, "poll_options", "poll_id", pollIds));
      report.push(await safeDeleteIn(supabase, "polls", "id", pollIds));
    }

    const { data: postComments } = await supabase
      .from("comments")
      .select("id")
      .in("post_id", postIds);
    const postCommentIds = (postComments || []).map((c) => String(c.id));
    if (postCommentIds.length > 0) {
      report.push(await safeDeleteIn(supabase, "comment_likes", "comment_id", postCommentIds));
      report.push(await safeDeleteIn(supabase, "comment_reactions", "comment_id", postCommentIds));
      report.push(await safeDeleteIn(supabase, "mentions", "comment_id", postCommentIds));
      report.push(await safeDeleteIn(supabase, "comments", "id", postCommentIds));
    }

    for (const tbl of [
      "post_likes",
      "post_reactions",
      "post_shares",
      "post_views",
      "post_media",
      "post_hashtags",
      "bookmarks",
      "mentions",
    ]) {
      report.push(await safeDeleteIn(supabase, tbl, "post_id", postIds));
    }
  }

  // Clear child rows tied to user's own comments on other people's posts
  if (commentIds.length > 0) {
    report.push(await safeDeleteIn(supabase, "comment_likes", "comment_id", commentIds));
    report.push(await safeDeleteIn(supabase, "comment_reactions", "comment_id", commentIds));
    report.push(await safeDeleteIn(supabase, "mentions", "comment_id", commentIds));
  }

  // Clear child rows tied to user's stories
  if (storyIds.length > 0) {
    report.push(await safeDeleteIn(supabase, "story_views", "story_id", storyIds));
    report.push(await safeDeleteIn(supabase, "story_reactions", "story_id", storyIds));
    report.push(await safeDeleteIn(supabase, "story_media", "story_id", storyIds));
  }

  // Clear child rows tied to user's networks and teams
  if (networkIds.length > 0) {
    report.push(await safeDeleteIn(supabase, "network_messages", "network_id", networkIds));
    report.push(await safeDeleteIn(supabase, "network_supporters", "network_id", networkIds));
  }
  if (teamIds.length > 0) {
    report.push(await safeDeleteIn(supabase, "team_messages", "team_id", teamIds));
    report.push(await safeDeleteIn(supabase, "team_members", "team_id", teamIds));
  }

  // Clear media processing jobs tied to user's media
  if (mediaIds.length > 0) {
    report.push(await safeDeleteIn(supabase, "media_processing_jobs", "media_id", mediaIds));
    report.push(await safeDeleteIn(supabase, "message_attachments", "media_id", mediaIds));
    report.push(await safeDeleteIn(supabase, "post_media", "media_id", mediaIds));
    report.push(await safeDeleteIn(supabase, "story_media", "media_id", mediaIds));
  }

  // Ordered user-column deletions matching the exact database schema
  const userTargets: Array<[string, string]> = [
    ["comment_likes", "user_id"],
    ["comment_reactions", "user_id"],
    ["comments", "author_id"],
    ["post_likes", "user_id"],
    ["post_reactions", "user_id"],
    ["post_shares", "user_id"],
    ["post_views", "viewer_id"],
    ["bookmarks", "user_id"],
    ["mentions", "mentioned_user_id"],
    ["poll_votes", "user_id"],
    ["posts", "author_id"],
    ["story_views", "viewer_id"],
    ["story_reactions", "user_id"],
    ["stories", "author_id"],
    ["direct_messages", "sender_id"],
    ["direct_messages", "recipient_id"],
    ["message_reactions", "user_id"],
    ["message_read_receipts", "user_id"],
    ["messages", "sender_id"],
    ["conversation_members", "user_id"],
    ["conversations", "created_by"],
    ["follows", "follower_id"],
    ["follows", "following_id"],
    ["follow_requests", "requester_id"],
    ["follow_requests", "target_id"],
    ["blocked_users", "blocker_id"],
    ["blocked_users", "blocked_id"],
    ["muted_users", "muter_id"],
    ["muted_users", "muted_id"],
    ["network_messages", "sender_id"],
    ["network_supporters", "user_id"],
    ["target_supporters", "user_id"],
    ["networks", "owner_id"],
    ["team_messages", "sender_id"],
    ["team_members", "user_id"],
    ["team_members", "invited_by"],
    ["teams", "owner_id"],
    ["business_catalog_items", "user_id"],
    ["business_profiles", "user_id"],
    ["worker_profiles", "user_id"],
    ["product_orders", "buyer_user_id"],
    ["service_orders", "buyer_user_id"],
    ["myself_items", "owner_id"],
    ["notifications", "user_id"],
    ["notification_preferences", "user_id"],
    ["push_subscriptions", "user_id"],
    ["search_history", "user_id"],
    ["reported_content", "reporter_id"],
    ["moderation_actions", "moderator_id"],
    ["moderation_actions", "target_user_id"],
    ["media_upload_sessions", "user_id"],
    ["media", "owner_id"],
    ["storage_usage", "user_id"],
    ["admin_roles", "user_id"],
    ["admin_roles", "granted_by"],
    ["user_credentials", "user_id"],
    ["user_privacy_settings", "user_id"],
    ["user_settings", "user_id"],
    ["profiles", "id"],
  ];

  for (const [table, column] of userTargets) {
    report.push(await safeDeleteEq(supabase, table, column, userId));
  }

  if (userEmail) {
    report.push(await safeDeleteEq(supabase, "otp_codes", "email", userEmail.toLowerCase()));
    report.push(await safeDeleteEq(supabase, "network_supporters", "user_email", userEmail.toLowerCase()));
    report.push(await safeDeleteEq(supabase, "target_supporters", "user_email", userEmail.toLowerCase()));
  }

  // Finally remove user from Supabase Auth
  const { error: authError } = await supabase.auth.admin.deleteUser(userId);
  if (authError && !authError.message.toLowerCase().includes("not found")) {
    throw new Error(`Auth user deletion failed: ${authError.message}`);
  }

  return {
    success: true,
    userId,
    email: userEmail,
    purgedTables: report.filter((r) => r.ok).length,
    report,
  };
}
