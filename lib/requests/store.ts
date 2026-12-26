import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export type AccountRequestRow = {
  id: string;
  sender_user_id: string | null;
  sender_account_type: string;
  sender_display_name: string | null;
  sender_username: string | null;
  sender_contact_phone: string | null;
  sender_contact_email: string | null;
  recipient_user_id: string | null;
  recipient_account_type: string | null;
  recipient_display_name: string | null;
  recipient_username: string | null;
  title: string;
  description: string;
  category: string;
  urgency: string;
  status: string;
  parent_request_id: string | null;
  admin_note: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  allotted_at: string | null;
  resolved_at: string | null;
};

const FALLBACK_KEY = "account_requests_store";

function isMissingTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || err.details || "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    msg.includes("could not find the table") ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

async function readFallbackRows(supabase: SupabaseClient): Promise<AccountRequestRow[]> {
  const { data } = await supabase
    .from("platform_settings")
    .select("value")
    .eq("key", FALLBACK_KEY)
    .maybeSingle();

  const val = data?.value as any;
  if (Array.isArray(val?.items)) return val.items as AccountRequestRow[];
  if (Array.isArray(val)) return val as AccountRequestRow[];
  return [];
}

async function writeFallbackRows(
  supabase: SupabaseClient,
  rows: AccountRequestRow[]
): Promise<void> {
  const { error } = await supabase.from("platform_settings").upsert(
    {
      key: FALLBACK_KEY,
      value: { items: rows },
      description: "Automatic fallback store for account_requests when migration 071 has not been applied.",
      is_public: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" }
  );
  if (error) throw new Error(error.message);
}

export async function listAllRequests(supabase: SupabaseClient): Promise<AccountRequestRow[]> {
  const { data, error } = await supabase
    .from("account_requests")
    .select("*")
    .order("created_at", { ascending: false });

  if (!error) {
    return (data || []) as AccountRequestRow[];
  }
  if (!isMissingTableError(error)) {
    throw new Error(error.message);
  }
  const rows = await readFallbackRows(supabase);
  return rows.sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );
}

export async function getRequestById(
  supabase: SupabaseClient,
  id: string
): Promise<AccountRequestRow | null> {
  const { data, error } = await supabase
    .from("account_requests")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!error) {
    return (data as AccountRequestRow | null) || null;
  }
  if (!isMissingTableError(error)) {
    throw new Error(error.message);
  }
  const rows = await readFallbackRows(supabase);
  return rows.find((r) => String(r.id) === String(id)) || null;
}

export async function insertRequests(
  supabase: SupabaseClient,
  items: Array<Partial<AccountRequestRow> & { title: string }>
): Promise<AccountRequestRow[]> {
  const now = new Date().toISOString();
  const normalized: AccountRequestRow[] = items.map((item) => ({
    id: item.id || crypto.randomUUID(),
    sender_user_id: item.sender_user_id ?? null,
    sender_account_type: item.sender_account_type || "personal",
    sender_display_name: item.sender_display_name ?? null,
    sender_username: item.sender_username ?? null,
    sender_contact_phone: item.sender_contact_phone ?? null,
    sender_contact_email: item.sender_contact_email ?? null,
    recipient_user_id: item.recipient_user_id ?? null,
    recipient_account_type: item.recipient_account_type ?? null,
    recipient_display_name: item.recipient_display_name ?? null,
    recipient_username: item.recipient_username ?? null,
    title: item.title,
    description: item.description ?? "",
    category: item.category || "general",
    urgency: item.urgency === "urgent" ? "urgent" : "normal",
    status: item.status || "pending_admin",
    parent_request_id: item.parent_request_id ?? null,
    admin_note: item.admin_note ?? null,
    metadata: item.metadata || {},
    created_at: item.created_at || now,
    updated_at: item.updated_at || now,
    allotted_at: item.allotted_at ?? null,
    resolved_at: item.resolved_at ?? null,
  }));

  const { data, error } = await supabase
    .from("account_requests")
    .insert(normalized)
    .select("*");

  if (!error) {
    return (data || normalized) as AccountRequestRow[];
  }
  if (!isMissingTableError(error)) {
    throw new Error(error.message);
  }
  const existing = await readFallbackRows(supabase);
  await writeFallbackRows(supabase, [...normalized, ...existing]);
  return normalized;
}

export async function updateRequestById(
  supabase: SupabaseClient,
  id: string,
  patch: Partial<AccountRequestRow>
): Promise<AccountRequestRow | null> {
  const fullPatch = { ...patch, updated_at: new Date().toISOString() };
  const { data, error } = await supabase
    .from("account_requests")
    .update(fullPatch)
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (!error) {
    return (data as AccountRequestRow | null) || null;
  }
  if (!isMissingTableError(error)) {
    throw new Error(error.message);
  }
  const rows = await readFallbackRows(supabase);
  let updated: AccountRequestRow | null = null;
  const nextRows = rows.map((r) => {
    if (String(r.id) === String(id)) {
      updated = { ...r, ...fullPatch } as AccountRequestRow;
      return updated;
    }
    return r;
  });
  if (updated) {
    await writeFallbackRows(supabase, nextRows);
  }
  return updated;
}

export async function deleteRequestById(
  supabase: SupabaseClient,
  id: string
): Promise<void> {
  const { error } = await supabase.from("account_requests").delete().eq("id", id);
  if (!error) return;
  if (!isMissingTableError(error)) {
    throw new Error(error.message);
  }
  const rows = await readFallbackRows(supabase);
  await writeFallbackRows(
    supabase,
    rows.filter((r) => String(r.id) !== String(id))
  );
}
