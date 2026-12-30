import type { SupabaseClient } from "@supabase/supabase-js";
import { v4 as uuidv4 } from "uuid";
import { ensureNetworksSchema, isMissingSchemaError } from "@/lib/supabase/ensure-networks-schema";

export interface NetworkProfileInput {
  id: string;
  username?: string | null;
  display_name?: string | null;
  account_type?: string | null;
  avatar_url?: string | null;
}

function normalizeHandle(raw: unknown): string {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(/^(?:♾️|♾|∞|@)+/u, "")
    .replace(/\s+/g, "")
    .toLowerCase();
  return cleaned ? `∞${cleaned}` : "";
}

function normalizeAccountType(raw: unknown): string {
  const v = String(raw ?? "").trim().toLowerCase();
  return ["personal", "student", "creator", "business", "government", "company"].includes(v) ? v : "personal";
}

export async function ensureUserNetwork(admin: SupabaseClient, profile: NetworkProfileInput) {
  if (!profile?.id) return null;

  const accountType = normalizeAccountType(profile.account_type);
  const handle = normalizeHandle(profile.username || profile.display_name || `user_${profile.id.slice(0, 8)}`);
  if (!handle) return null;

  let { data: existing, error: findErr } = await admin
    .from("networks")
    .select("*")
    .or(`owner_id.eq.${profile.id},username.ilike.${handle}`)
    .order("created_at", { ascending: false })
    .limit(1);

  if (isMissingSchemaError(findErr)) {
    const ensured = await ensureNetworksSchema();
    if (ensured) {
      ({ data: existing, error: findErr } = await admin
        .from("networks")
        .select("*")
        .or(`owner_id.eq.${profile.id},username.ilike.${handle}`)
        .order("created_at", { ascending: false })
        .limit(1));
    } else {
      ({ data: existing, error: findErr } = await admin
        .from("networks")
        .select("*")
        .or(`owner_id.eq.${profile.id},username.ilike.${handle}`)
        .order("created_at", { ascending: false })
        .limit(1));
    }
  }

  const defaultCategory =
    accountType === "business"
      ? "Business"
      : accountType === "creator"
        ? "Jobs & Careers"
        : accountType === "student"
          ? "Education"
          : accountType === "government"
            ? "Government"
            : accountType === "company"
              ? "Company"
              : "General";

  if (Array.isArray(existing) && existing.length > 0) {
    const row = existing[0];
    const rowType = String(row.account_type || "").trim().toLowerCase();
    if (rowType !== accountType) {
      const updates: Record<string, string> = { account_type: accountType };
      const rowCat = String(row.category || "").trim();
      if (!rowCat || ["General", "Business", "Jobs & Careers", "Education", "Government", "Company"].includes(rowCat)) {
        updates.category = defaultCategory;
      }
      const { data: synced } = await admin
        .from("networks")
        .update(updates)
        .eq("id", row.id)
        .select("*")
        .maybeSingle();
      if (synced) return synced;
      return { ...row, ...updates };
    }
    return row;
  }

  const displayName = String(profile.display_name || handle.replace(/^(?:♾️|♾|∞|@)+/u, "")).trim().slice(0, 60) || handle;
  const category = defaultCategory;

  const payload = {
    id: uuidv4(),
    owner_id: profile.id,
    account_type: accountType,
    name: displayName,
    username: handle.slice(0, 32),
    description: `Official channel for ${displayName}`,
    category,
    image_url: profile.avatar_url || null,
  };

  let { data: created, error: insErr } = await admin
    .from("networks")
    .insert(payload)
    .select("*")
    .single();

  if (isMissingSchemaError(insErr)) {
    const ensured = await ensureNetworksSchema();
    if (ensured) {
      ({ data: created, error: insErr } = await admin
        .from("networks")
        .insert(payload)
        .select("*")
        .single());
    } else {
      // Drop account_type for schemas predating that column.
      const { account_type: _omit, ...fallbackPayload } = payload;
      void _omit;
      ({ data: created, error: insErr } = await admin
        .from("networks")
        .insert(fallbackPayload)
        .select("*")
        .single());
    }
  }

  if (insErr) {
    // Handle race condition if another request inserted concurrently
    const { data: retry } = await admin
      .from("networks")
      .select("*")
      .or(`owner_id.eq.${profile.id},username.ilike.${handle}`)
      .limit(1);
    return Array.isArray(retry) && retry.length > 0 ? retry[0] : null;
  }

  return created;
}
