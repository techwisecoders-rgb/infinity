import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/admin-session";
import { getAdminSupabase } from "@/lib/admin/supabase-admin";
import { deleteRequestById, updateRequestById } from "@/lib/requests/store";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  
  const { id } = await context.params;
  let body: any = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const patch: Record<string, any> = {};
  if (typeof body.status === "string" && body.status.trim()) {
    const st = body.status.trim().toLowerCase();
    if (!["pending_admin", "allotted", "completed", "declined", "cancelled"].includes(st)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }
    patch.status = st;
    if (st === "completed" || st === "declined" || st === "cancelled") {
      patch.resolved_at = new Date().toISOString();
    }
    if (st === "allotted") {
      patch.allotted_at = new Date().toISOString();
    }
  }
  if (typeof body.admin_note === "string") {
    patch.admin_note = body.admin_note.trim() || null;
  }

  try {
    const supabase = getAdminSupabase();
    const data = await updateRequestById(supabase, id, patch);
    if (!data) {
      return NextResponse.json({ error: "Request not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Update failed" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const supabase = getAdminSupabase();
    await deleteRequestById(supabase, id);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Delete failed" }, { status: 500 });
  }
}
