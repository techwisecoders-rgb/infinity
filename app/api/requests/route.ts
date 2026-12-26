import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { insertRequests, listAllRequests } from "@/lib/requests/store";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const url = new URL(request.url);
  const requestedAccountId = String(url.searchParams.get("account_id") || "").trim();
  const activeAccountId = requestedAccountId || user?.id || "";

  if (!activeAccountId) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }
  
  const admin = createAdminClient();
  const box = (url.searchParams.get("box") || "received").toLowerCase();
  const requestedType = String(url.searchParams.get("account_type") || "").trim().toLowerCase();

  try {
    // Verify the activeAccountId exists when provided separately from cookie user
    if (requestedAccountId && (!user || requestedAccountId !== user.id)) {
      const { data: prof } = await admin
        .from("profiles")
        .select("id")
        .eq("id", requestedAccountId)
        .maybeSingle();
      if (!prof) {
        return NextResponse.json(
          { success: false, error: { code: "UNAUTHORIZED", message: "Account not found" } },
          { status: 401 }
        );
      }
    }

    const all = await listAllRequests(admin);
    const matchesRecType = (r: any) =>
      !requestedType || !r.recipient_account_type || String(r.recipient_account_type).toLowerCase() === requestedType;
    const matchesSendType = (r: any) =>
      !requestedType || !r.sender_account_type || String(r.sender_account_type).toLowerCase() === requestedType;

    const received = all.filter(
      (r) =>
        String(r.recipient_user_id || "") === activeAccountId &&
        matchesRecType(r) &&
        r.status === "allotted"
    );
    const sent = all.filter(
      (r) =>
        String(r.sender_user_id || "") === activeAccountId &&
        matchesSendType(r) &&
        !r.parent_request_id &&
        (r.status === "pending_admin" || r.status === "allotted")
    );
    const past = all
      .filter((r) => {
        const isMyRec = String(r.recipient_user_id || "") === activeAccountId && matchesRecType(r);
        const isMySent = String(r.sender_user_id || "") === activeAccountId && matchesSendType(r) && !r.parent_request_id;
        return (isMyRec || isMySent) && ["completed", "declined", "cancelled"].includes(r.status);
      })
      .sort(
        (a, b) =>
          new Date(b.resolved_at || b.updated_at || b.created_at || 0).getTime() -
          new Date(a.resolved_at || a.updated_at || a.created_at || 0).getTime()
      );

    const data = box === "sent" ? sent : box === "past" ? past : received;
    return NextResponse.json({
      success: true,
      data,
      counts: {
        received: received.length,
        sent: sent.length,
        past: past.length,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: "SERVER_ERROR", message: err?.message || "Failed to load requests" } },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let body: any = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid JSON body" } },
      { status: 400 }
    );
  }

  const activeSenderId = String(body.sender_user_id || user?.id || "").trim();
  if (!activeSenderId) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const category = String(body.category || "general").trim() || "general";
  const urgency = String(body.urgency || "normal").toLowerCase() === "urgent" ? "urgent" : "normal";

  if (!title) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Request title is required." } },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("profiles")
      .select("id, username, display_name, account_type, contact_phone, contact_email")
      .eq("id", activeSenderId)
      .maybeSingle();

    if (!profile) {
      return NextResponse.json(
        { success: false, error: { code: "UNAUTHORIZED", message: "Active account not found." } },
        { status: 401 }
      );
    }

    const senderAccountType =
      String(body.sender_account_type || profile.account_type || "personal").trim().toLowerCase() || "personal";

    const [inserted] = await insertRequests(admin, [
      {
        sender_user_id: profile.id,
        sender_account_type: senderAccountType,
        sender_display_name: profile.display_name || profile.username || "User",
        sender_username: profile.username || null,
        sender_contact_phone: profile.contact_phone || null,
        sender_contact_email: profile.contact_email || null,
        title,
        description,
        category,
        urgency,
        status: "pending_admin",
        metadata: body.metadata && typeof body.metadata === "object" ? body.metadata : {},
      },
    ]);

    return NextResponse.json({ success: true, data: inserted }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: err?.message || "Failed to save request" } },
      { status: 500 }
    );
  }
}
