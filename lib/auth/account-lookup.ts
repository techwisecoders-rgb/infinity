import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export type AccountType = "personal" | "student" | "creator" | "business" | "government" | "company";

export interface ProfileRecord {
  id: string;
  username: string | null;
  display_name: string | null;
  account_type: AccountType;
  email?: string | null;
  [key: string]: unknown;
}

export function getAccountTypeLabel(accountType: string): string {
  switch (accountType) {
    case "personal":
      return "User";
    case "student":
      return "Student";
    case "creator":
      return "Work";
    case "business":
      return "Business";
    case "government":
      return "Government";
    case "company":
      return "Company";
    default:
      return accountType;
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Supabase auth.users.email is globally unique. When the same real email is used
 * across multiple account types (User, Student, Work, Business, Government), the first account
 * can hold the real email in auth.users while additional account types use a
 * deterministic scoped auth email, with the real email stored in profiles.email
 * and user_metadata.real_email.
 */
export function buildScopedAuthEmail(email: string, accountType: AccountType): string {
  const normalized = normalizeEmail(email);
  const [localPart = "user"] = normalized.split("@");
  const safeLocal = localPart.replace(/[^a-z0-9._-]/g, "").slice(0, 24) || "user";
  const hash = crypto.createHash("sha256").update(`${normalized}:${accountType}`).digest("hex").slice(0, 12);
  return `${safeLocal}+${accountType}.${hash}@infinity-acct.local`;
}

export async function findProfileByEmailAndType(
  admin: SupabaseClient,
  email: string,
  accountType: AccountType,
): Promise<ProfileRecord | null> {
  const normalized = normalizeEmail(email);

  const { data: directMatch, error: directError } = await admin
    .from("profiles")
    .select("*")
    .ilike("email", normalized)
    .eq("account_type", accountType)
    .maybeSingle();

  if (!directError && directMatch) {
    return directMatch as ProfileRecord;
  }

  // Fallback for legacy rows where profiles.email has not yet been backfilled.
  const { data: legacyAuthId, error: rpcError } = await admin.rpc("get_auth_user_id_by_email", {
    p_email: normalized,
  });

  if (!rpcError && legacyAuthId) {
    const { data: legacyProfile } = await admin
      .from("profiles")
      .select("*")
      .eq("id", legacyAuthId)
      .maybeSingle();

    if (legacyProfile && legacyProfile.account_type === accountType) {
      return legacyProfile as ProfileRecord;
    }
  }

  // Also check deterministic scoped auth email in case profiles.email was null.
  const scopedEmail = buildScopedAuthEmail(normalized, accountType);
  const { data: scopedAuthId, error: scopedRpcError } = await admin.rpc("get_auth_user_id_by_email", {
    p_email: scopedEmail,
  });

  if (!scopedRpcError && scopedAuthId) {
    const { data: scopedProfile } = await admin
      .from("profiles")
      .select("*")
      .eq("id", scopedAuthId)
      .maybeSingle();

    if (scopedProfile && scopedProfile.account_type === accountType) {
      return scopedProfile as ProfileRecord;
    }
  }

  return null;
}

export async function findProfilesByEmail(
  admin: SupabaseClient,
  email: string,
): Promise<ProfileRecord[]> {
  const normalized = normalizeEmail(email);
  const results = new Map<string, ProfileRecord>();

  const { data: directMatches, error: directError } = await admin
    .from("profiles")
    .select("*")
    .ilike("email", normalized);

  if (!directError && Array.isArray(directMatches)) {
    for (const row of directMatches) {
      if (row?.id) results.set(row.id, row as ProfileRecord);
    }
  }

  const { data: legacyAuthId } = await admin.rpc("get_auth_user_id_by_email", {
    p_email: normalized,
  });
  if (legacyAuthId && !results.has(legacyAuthId)) {
    const { data: legacyProfile } = await admin
      .from("profiles")
      .select("*")
      .eq("id", legacyAuthId)
      .maybeSingle();
    if (legacyProfile?.id) {
      results.set(legacyProfile.id, legacyProfile as ProfileRecord);
    }
  }

  return Array.from(results.values());
}
