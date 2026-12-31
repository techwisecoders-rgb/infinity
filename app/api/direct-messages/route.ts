import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureDirectMessagesSchema, isMissingDmSchemaError } from "@/lib/supabase/ensure-direct-messages-schema";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const effectiveViewerId = user?.id || "";
  if (!effectiveViewerId) {
    return NextResponse.json({ success: true, data: [] });
  }

  const admin = createAdminClient();
  let { data: rows, error } = await admin
    .from("direct_messages")
    .select("id, sender_id, recipient_id, content, created_at")
    .or(`sender_id.eq.${effectiveViewerId},recipient_id.eq.${effectiveViewerId}`)
    .order("created_at", { ascending: false })
    ;

  if (isMissingDmSchemaError(error) && (await ensureDirectMessagesSchema())) {
    ({ data: rows, error } = await admin
      .from("direct_messages")
      .select("id, sender_id, recipient_id, content, created_at")
      .or(`sender_id.eq.${effectiveViewerId},recipient_id.eq.${effectiveViewerId}`)
      .order("created_at", { ascending: false })
      );
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  const latestByPeer = new Map<string, { content: string; created_at: string }>();
  for (const r of rows ?? []) {
    const peerId = String(r.sender_id) === effectiveViewerId ? String(r.recipient_id) : String(r.sender_id);
    if (!peerId || latestByPeer.has(peerId)) continue;
    latestByPeer.set(peerId, { content: String(r.content || ""), created_at: String(r.created_at || "") });
  }

  const peerIds = Array.from(latestByPeer.keys());
  if (peerIds.length === 0) {
    return NextResponse.json({ success: true, data: [] });
  }

  const [{ data: profiles }, { data: wpRows }, { data: bpRows }, { data: spRows }] = await Promise.all([
    admin.from("profiles").select("id, username, display_name, avatar_url, bio").in("id", peerIds),
    admin.from("worker_profiles").select("*").in("user_id", peerIds),
    admin.from("business_profiles").select("*").in("user_id", peerIds),
    admin.from("student_profiles").select("user_id, bio").in("user_id", peerIds),
  ]);

  const bioFallbackMap = new Map<string, string>();
  for (const wp of (wpRows ?? []) as any[]) {
    const uid = wp?.user_id ? String(wp.user_id) : "";
    const b = String(wp?.describe_work || wp?.about || wp?.bio || wp?.description || wp?.sections?.about?.text || "").trim();
    if (uid && b) bioFallbackMap.set(uid, b);
  }
  for (const bp of (bpRows ?? []) as any[]) {
    const uid = bp?.user_id ? String(bp.user_id) : "";
    const b = String(bp?.about_business || bp?.description || bp?.about || bp?.tagline || "").trim();
    if (uid && b && !bioFallbackMap.has(uid)) bioFallbackMap.set(uid, b);
  }
  for (const sp of (spRows ?? []) as any[]) {
    const uid = sp?.user_id ? String(sp.user_id) : "";
    const b = String(sp?.bio || "").trim();
    if (uid && b && !bioFallbackMap.has(uid)) bioFallbackMap.set(uid, b);
  }

  const profileMap = new Map<string, any>();
  for (const p of profiles ?? []) {
    profileMap.set(String(p.id), p);
  }

  const conversations = peerIds
    .map((pid) => {
      const p = profileMap.get(pid);
      if (!p) return null;
      const uname = String(p.username || "").replace(/^@+/, "");
      const last = latestByPeer.get(pid)!;
      return {
        id: pid,
        username: uname ? `∞${uname}` : "",
        display_name: String(p.display_name || uname || "User"),
        avatar_url: p.avatar_url || null,
        bio: String(p.bio || "").trim() || bioFallbackMap.get(pid) || "",
        last_message: last.content,
        last_at: last.created_at,
      };
    })
    .filter(Boolean);

  return NextResponse.json({ success: true, data: conversations });
}
