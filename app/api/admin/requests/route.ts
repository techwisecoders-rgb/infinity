import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/admin-session";
import { getAdminSupabase } from "@/lib/admin/supabase-admin";
import {
  getRequestById,
  insertRequests,
  listAllRequests,
  updateRequestById,
} from "@/lib/requests/store";


export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getAdminSupabase();
  const url = new URL(request.url);
  const box = (url.searchParams.get("box") || "received").toLowerCase();

  try {
    const all = await listAllRequests(supabase);
    const received = all.filter(
      (r) => !r.parent_request_id && r.sender_account_type !== "admin"
    );
    const sent = all.filter(
      (r) => Boolean(r.parent_request_id) || r.sender_account_type === "admin"
    );
    const pendingCount = received.filter((r) => r.status === "pending_admin").length;

    return NextResponse.json({
      success: true,
      received,
      sent,
      data: box === "sent" ? sent : box === "all" ? [...received, ...sent] : received,
      counts: {
        received: received.length,
        pending: pendingCount,
        sent: sent.length,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Server error loading requests" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: any = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const recipientIds: string[] = Array.isArray(body.recipient_user_ids)
    ? body.recipient_user_ids.map((x: unknown) => String(x || "").trim()).filter(Boolean)
    : body.recipient_user_id
    ? [String(body.recipient_user_id).trim()].filter(Boolean)
    : [];

  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const category = String(body.category || "general").trim() || "general";
  const urgency = String(body.urgency || "normal").toLowerCase() === "urgent" ? "urgent" : "normal";
  const adminNote = String(body.admin_note || "").trim() || null;
  const parentRequestId = String(body.parent_request_id || "").trim() || null;

  if (!title) {
    return NextResponse.json({ error: "Request title is required." }, { status: 400 });
  }
  if (recipientIds.length === 0) {
    return NextResponse.json({ error: "Select at least one recipient account." }, { status: 400 });
  }

  try {
    const supabase = getAdminSupabase();
    const parentRow = parentRequestId ? await getRequestById(supabase, parentRequestId) : null;

    const { data: recipients, error: recErr } = await supabase
      .from("profiles")
      .select("id, username, display_name, account_type")
      .in("id", recipientIds);

    if (recErr) {
      return NextResponse.json({ error: recErr.message }, { status: 500 });
    }

    const recipientMap = new Map<string, any>();
    for (const r of recipients || []) {
      if (r && r.id) recipientMap.set(String(r.id), r);
    }

    const now = new Date().toISOString();
    const items = recipientIds.map((rid) => {
      const rec = recipientMap.get(rid);
      return {
        sender_user_id: parentRow?.sender_user_id || null,
        sender_account_type: parentRow?.sender_account_type || "admin",
        sender_display_name: parentRow?.sender_display_name || "Infinity Admin",
        sender_username: parentRow?.sender_username || "admin",
        sender_contact_phone: parentRow?.sender_contact_phone || null,
        sender_contact_email: parentRow?.sender_contact_email || null,
        recipient_user_id: rid,
        recipient_account_type: rec?.account_type || "personal",
        recipient_display_name: rec?.display_name || rec?.username || "Account",
        recipient_username: rec?.username || null,
        title,
        description,
        category,
        urgency,
        status: "allotted",
        parent_request_id: parentRequestId,
        admin_note: adminNote,
        allotted_at: now,
      };
    });

    const created = await insertRequests(supabase, items);

    if (parentRequestId) {
      await updateRequestById(supabase, parentRequestId, {
        status: "allotted",
        admin_note: adminNote ?? parentRow?.admin_note ?? null,
        allotted_at: now,
      });
    }

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to send request" }, { status: 500 });
  }
}
