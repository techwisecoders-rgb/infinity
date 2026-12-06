import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recalculateAndUpdateRepostCount } from "@/lib/supabase/ensure-repost-schema";

const shareSchema = z.object({
  share_type: z.enum(["repost", "quote", "external"]).default("repost"),
  quote_content: z.string().trim().max(1000).optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const { id: postId } = await params;

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = shareSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid share payload" } }, { status: 400 });
  }

  const admin = createAdminClient();

  if (parsed.data.share_type === "repost") {
    const { data: existing } = await admin
      .from("post_shares")
      .select("id")
      .eq("post_id", postId)
      .eq("user_id", user.id)
      .eq("share_type", "repost")
      .limit(1)
      .maybeSingle();
    if (existing) {
      const repost_count = await recalculateAndUpdateRepostCount(admin, postId);
      return NextResponse.json({ success: true, repost_count, message: "Post already reposted" });
    }
  }

  const { error } = await admin.from("post_shares").insert({
    post_id: postId,
    user_id: user.id,
    share_type: parsed.data.share_type,
    quote_content: parsed.data.quote_content || null,
  });

  if (error) {
    return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: error.message } }, { status: 500 });
  }

  const repost_count = parsed.data.share_type === "repost"
    ? await recalculateAndUpdateRepostCount(admin, postId)
    : undefined;

  return NextResponse.json({ success: true, repost_count, message: "Post shared" });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const { id: postId } = await params;

  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } }, { status: 401 });
  }

  const admin = createAdminClient();

  const { error } = await admin
    .from("post_shares")
    .delete()
    .eq("post_id", postId)
    .eq("user_id", user.id)
    .eq("share_type", "repost");

  if (error) {
    return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: error.message } }, { status: 500 });
  }

  try {
    await admin
      .from("posts")
      .update({ deleted_at: new Date().toISOString() })
      .eq("author_id", user.id)
      .eq("reposted_post_id", postId)
      .is("deleted_at", null);
  } catch {}

  const repost_count = await recalculateAndUpdateRepostCount(admin, postId);

  return NextResponse.json({ success: true, repost_count, message: "Repost removed" });
}
