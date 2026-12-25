import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const postId = String(id || "").trim();

  if (!UUID_REGEX.test(postId)) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Invalid post ID" } },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  const runQuery = (withContactCols: boolean) => {
    const authorCols = withContactCols
      ? "id, username, display_name, avatar_url, is_verified, account_type, contact_phone, contact_email, contact_location"
      : "id, username, display_name, avatar_url, is_verified, account_type";

    return admin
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
        created_at,
        author:profiles!posts_author_id_fkey(${authorCols})
      `)
      .eq("id", postId)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle();
  };

  let { data, error } = await runQuery(true);
  if (error) {
    const retry = await runQuery(false);
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    console.error("[post-link] Failed to fetch post:", error.message);
    return NextResponse.json(
      { success: false, error: { code: "DB_ERROR", message: "Failed to load post" } },
      { status: 500 }
    );
  }

  if (!data) {
    return NextResponse.json(
      { success: false, error: { code: "NOT_FOUND", message: "Post not found" } },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, data });
}
