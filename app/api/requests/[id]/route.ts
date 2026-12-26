import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRequestById, updateRequestById } from "@/lib/requests/store";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json(
      { success: false, error: { code: "BAD_REQUEST", message: "Request ID is required" } },
      { status: 400 }
    );
  }

  let body: any = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid JSON body" } },
      { status: 400 }
    );
  }

  const activeAccountId = String(body.account_id || user?.id || "").trim();
  if (!activeAccountId) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const nextStatus = String(body.status || "").trim().toLowerCase();
  if (!["completed", "declined", "cancelled"].includes(nextStatus)) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Invalid status transition" } },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();
    const existing = await getRequestById(admin, id);
    if (!existing) {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "Request not found" } },
        { status: 404 }
      );
    }

    const isRecipient = String(existing.recipient_user_id || "") === activeAccountId;
    const isSender = String(existing.sender_user_id || "") === activeAccountId;
    if (!isRecipient && !isSender) {
      return NextResponse.json(
        { success: false, error: { code: "FORBIDDEN", message: "Not allowed to update this request" } },
        { status: 403 }
      );
    }
    if (nextStatus === "cancelled" && !isSender) {
      return NextResponse.json(
        { success: false, error: { code: "FORBIDDEN", message: "Only the sender can cancel a request" } },
        { status: 403 }
      );
    }
    if ((nextStatus === "completed" || nextStatus === "declined") && !isRecipient) {
      return NextResponse.json(
        { success: false, error: { code: "FORBIDDEN", message: "Only the recipient can complete or decline a request" } },
        { status: 403 }
      );
    }

    const now = new Date().toISOString();
    const updated = await updateRequestById(admin, id, {
      status: nextStatus,
      resolved_at: now,
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: err?.message || "Update failed" } },
      { status: 500 }
    );
  }
}
