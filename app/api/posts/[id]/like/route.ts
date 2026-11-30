import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const admin = createAdminClient();
  const { id: postId } = await params;

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } }, { status: 401 });
  }

  // Check if post exists and is accessible
  const { data: post } = await admin
    .from("posts")
    .select("id, author_id, visibility, like_count")
    .eq("id", postId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!post) {
    return NextResponse.json({ success: false, error: { code: "NOT_FOUND", message: "Post not found" } }, { status: 404 });
  }

  // Check visibility
  if (post.visibility === "followers") {
    const { data: follow } = await admin
      .from("follows")
      .select("id")
      .eq("follower_id", user.id)
      .eq("following_id", post.author_id)
      .maybeSingle();
    if (!follow && post.author_id !== user.id) {
      return NextResponse.json({ success: false, error: { code: "FORBIDDEN", message: "Cannot like this post" } }, { status: 403 });
    }
  } else if (post.visibility === "private" && post.author_id !== user.id) {
    return NextResponse.json({ success: false, error: { code: "FORBIDDEN", message: "Cannot like this post" } }, { status: 403 });
  }

  const existingCount = Math.max(0, Number(post.like_count ?? 0));

  const { error } = await admin.from("post_likes").insert({ post_id: postId, user_id: user.id });
  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ success: true, message: "Already liked", data: { liked: true, like_count: existingCount } });
    }
    return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: error.message } }, { status: 500 });
  }

  // Ensure posts.like_count increments by +1 from existing value (works whether or not DB trigger is installed)
  const { data: afterPost } = await admin
    .from("posts")
    .select("like_count")
    .eq("id", postId)
    .maybeSingle();
  const afterCount = Number(afterPost?.like_count ?? existingCount);
  let nextCount = Math.max(0, afterCount);
  if (afterCount <= existingCount) {
    nextCount = existingCount + 1;
    await admin.from("posts").update({ like_count: nextCount }).eq("id", postId);
  }

  return NextResponse.json({ success: true, message: "Post liked", data: { liked: true, like_count: nextCount } });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const admin = createAdminClient();
  const { id: postId } = await params;

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } }, { status: 401 });
  }

  const { data: post } = await admin
    .from("posts")
    .select("id, like_count")
    .eq("id", postId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!post) {
    return NextResponse.json({ success: false, error: { code: "NOT_FOUND", message: "Post not found" } }, { status: 404 });
  }

  const existingCount = Math.max(0, Number(post.like_count ?? 0));

  const { data: deletedRows, error } = await admin
    .from("post_likes")
    .delete()
    .eq("post_id", postId)
    .eq("user_id", user.id)
    .select("post_id");

  if (error) {
    return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: error.message } }, { status: 500 });
  }

  if (!deletedRows || deletedRows.length === 0) {
    return NextResponse.json({ success: true, message: "Post unliked", data: { liked: false, like_count: existingCount } });
  }

  const { data: afterPost } = await admin
    .from("posts")
    .select("like_count")
    .eq("id", postId)
    .maybeSingle();
  const afterCount = Number(afterPost?.like_count ?? existingCount);
  let nextCount = Math.max(0, afterCount);
  if (afterCount >= existingCount) {
    nextCount = Math.max(0, existingCount - 1);
    await admin.from("posts").update({ like_count: nextCount }).eq("id", postId);
  }

  return NextResponse.json({ success: true, message: "Post unliked", data: { liked: false, like_count: nextCount } });
}