import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureNetworksSchema, isMissingSchemaError } from "@/lib/supabase/ensure-networks-schema";
import { ensureUserNetwork } from "@/lib/supabase/ensure-user-network";
import { v4 as uuidv4 } from "uuid";

function isRealImageUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.includes("flaticon.com/512/149/149071.png")) return false;
  return true;
}

function normalizeImageUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (!["http:", "https:"].includes(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeNetworkUsername(value: unknown): string {
  const cleaned = String(value ?? "")
    .trim()
    .replace(/^(?:♾️|♾|∞|@)+/u, "")
    .replace(/\s+/g, "")
    .toLowerCase();
  return cleaned ? `∞${cleaned}` : "";
}

function normalizeAccountType(value: unknown): string {
  const v = String(value ?? "").trim().toLowerCase();
  return ["personal", "student", "creator", "business", "government", "company"].includes(v) ? v : "";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const fetchAll = url.searchParams.get("all") === "true";
  const accountTypeFilter = normalizeAccountType(url.searchParams.get("account_type"));
  const ownerIdParam = String(url.searchParams.get("owner_id") ?? "").trim();
  const usernameParam = normalizeNetworkUsername(url.searchParams.get("username"));

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  const admin = createAdminClient();

  if (fetchAll) {
    // Run every independent read in parallel so GET /api/networks?all=true finishes in a single round-trip
    const [
      initialNetworksRes,
      allProfilesRes,
      workerProfsRes,
      bizProfsRes,
      allSupportRes,
      allFollowRes,
      allTargetSupRes,
    ] = await Promise.all([
      admin.from("networks").select("*").order("created_at", { ascending: false }),
      admin.from("profiles").select("id, username, display_name, account_type, avatar_url, bio"),
      admin.from("worker_profiles").select("user_id, profile_image, profession, sections").then((r) => r, () => ({ data: null })),
      admin.from("business_profiles").select("user_id, tagline, description, about").then((r) => r, () => ({ data: null })),
      admin.from("network_supporters").select("network_id, user_id").then((r) => r, () => ({ data: null })),
      admin.from("follows").select("follower_id, following_id").then((r) => r, () => ({ data: null })),
      admin.from("target_supporters").select("target_key, user_id").then((r) => r, () => ({ data: null })),
    ]);

    let networks = initialNetworksRes.data;
    let error = initialNetworksRes.error;

    if (isMissingSchemaError(error) && (await ensureNetworksSchema())) {
      ({ data: networks, error } = await admin
        .from("networks")
        .select("*")
        .order("created_at", { ascending: false }));
    }

    if (error) {
      return NextResponse.json(
        { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
        { status: 500 }
      );
    }

    const ownerAvatarMap = new Map<string, string>();
    const handleAvatarMap = new Map<string, string>();
    const ownerBioMap = new Map<string, string>();
    const ownerAccountTypeMap = new Map<string, string>();
    const ownerMetaMap = new Map<string, { displayName: string; username: string }>();
    const cleanBioText = (val: unknown): string => {
      const s = String(val ?? "").replace(/\s+/g, " ").trim();
      if (!s) return "";
      if (/^Official channel for\s+/i.test(s)) return "";
      return s;
    };

    const allProfiles = Array.isArray(allProfilesRes.data) ? allProfilesRes.data : [];
    for (const p of allProfiles as Array<{ id?: string; username?: string | null; display_name?: string | null; account_type?: string | null; avatar_url?: string | null; bio?: string | null }>) {
      if (p?.id) {
        const uid = String(p.id);
        ownerMetaMap.set(uid, {
          displayName: String(p.display_name || "").trim().toLowerCase(),
          username: String(p.username || "").replace(/^(?:♾️|♾|∞|@)+/u, "").trim().toLowerCase(),
        });
        const at = String(p.account_type || "").trim().toLowerCase();
        if (at) ownerAccountTypeMap.set(uid, at);
        const pb = cleanBioText(p.bio);
        if (pb) ownerBioMap.set(uid, pb);
        if (isRealImageUrl(p?.avatar_url)) {
          ownerAvatarMap.set(uid, String(p.avatar_url));
          const h = normalizeNetworkUsername(p?.username);
          if (h) handleAvatarMap.set(h, String(p.avatar_url));
        }
      }
    }

    const workerProfs = Array.isArray((workerProfsRes as any)?.data) ? (workerProfsRes as any).data : [];
    for (const wp of workerProfs as Array<{ user_id?: string; profile_image?: string | null; profession?: string | null; sections?: any }>) {
      const uid = wp?.user_id ? String(wp.user_id) : "";
      if (!uid) continue;
      if (isRealImageUrl(wp?.profile_image) && !ownerAvatarMap.has(uid)) {
        ownerAvatarMap.set(uid, String(wp.profile_image));
      }
      if (!ownerBioMap.has(uid)) {
        const secAbout = typeof wp?.sections?.about?.text === "string" ? wp.sections.about.text : (typeof wp?.sections?.about === "string" ? wp.sections.about : "");
        const wb = cleanBioText(secAbout || wp?.profession);
        if (wb) ownerBioMap.set(uid, wb);
      }
    }

    const bizProfs = Array.isArray((bizProfsRes as any)?.data) ? (bizProfsRes as any).data : [];
    for (const bp of bizProfs as Array<{ user_id?: string; tagline?: string | null; description?: string | null; about?: string | null }>) {
      const uid = bp?.user_id ? String(bp.user_id) : "";
      if (!uid || ownerBioMap.has(uid)) continue;
      const bb = cleanBioText(bp?.tagline || bp?.description || bp?.about);
      if (bb) ownerBioMap.set(uid, bb);
    }

    // Never block GET /api/networks on sequential DB inserts for missing profiles:
    // include them immediately in the response and backfill them in parallel in the background.
    if (allProfiles.length > 0) {
      const existingUsernames = new Set(
        (networks ?? []).map((n: any) => normalizeNetworkUsername(n.username)).filter(Boolean)
      );
      const existingOwnerIds = new Set(
        (networks ?? []).map((n: any) => String(n.owner_id || "")).filter(Boolean)
      );
      const missing = allProfiles.filter((p: any) => {
        const acctType = normalizeAccountType(p.account_type) || "personal";
        if (acctType === "company") return false;
        const handle = normalizeNetworkUsername(p.username || p.display_name);
        if (!p?.id || !handle) return false;
        return !existingUsernames.has(handle) && !existingOwnerIds.has(String(p.id));
      });
      if (missing.length > 0) {
        const synthetic = missing.map((p: any) => {
          const handle = normalizeNetworkUsername(p.username || p.display_name);
          const acctType = normalizeAccountType(p.account_type) || "personal";
          const displayName = String(p.display_name || p.username || "Network").trim();
          return {
            id: `pending-${p.id}`,
            owner_id: p.id,
            account_type: acctType,
            name: displayName,
            username: handle,
            description: ownerBioMap.get(String(p.id)) || "",
            category: "General",
            image_url: isRealImageUrl(p.avatar_url) ? p.avatar_url : null,
            supporters_count: 0,
            created_at: new Date().toISOString(),
          };
        });
        networks = [...synthetic, ...(networks ?? [])];
        void Promise.allSettled(missing.map((p: any) => ensureUserNetwork(admin, p)));
      }
    }

    const viewerIdParam = String(url.searchParams.get("viewer_id") ?? "").trim();
    const isValidViewerUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(viewerIdParam);
    const effectiveViewerId = isValidViewerUuid ? viewerIdParam : (user && !authError ? user.id : "");

    const allSupportRows = (allSupportRes as any)?.data;
    const allFollowRows = (allFollowRes as any)?.data;
    const allTargetSupRows = (allTargetSupRes as any)?.data;

    const netSupUsersMap = new Map<string, Set<string>>();
    if (Array.isArray(allSupportRows)) {
      for (const row of allSupportRows as Array<{ network_id: string; user_id: string }>) {
        const nid = String(row.network_id || "");
        const uid = String(row.user_id || "");
        if (!nid || !uid) continue;
        if (!netSupUsersMap.has(nid)) netSupUsersMap.set(nid, new Set());
        netSupUsersMap.get(nid)!.add(uid);
      }
    }

    const followUsersByOwner = new Map<string, Set<string>>();
    if (Array.isArray(allFollowRows)) {
      for (const row of allFollowRows as Array<{ follower_id: string; following_id: string }>) {
        const following = String(row.following_id || "");
        const follower = String(row.follower_id || "");
        if (!following || !follower) continue;
        if (!followUsersByOwner.has(following)) followUsersByOwner.set(following, new Set());
        followUsersByOwner.get(following)!.add(follower);
      }
    }

    const targetSupUsersByKey = new Map<string, Set<string>>();
    if (Array.isArray(allTargetSupRows)) {
      for (const row of allTargetSupRows as Array<{ target_key: string; user_id: string }>) {
        const tk = String(row.target_key || "").trim().toLowerCase();
        const uid = String(row.user_id || "");
        if (!tk || !uid) continue;
        if (!targetSupUsersByKey.has(tk)) targetSupUsersByKey.set(tk, new Set());
        targetSupUsersByKey.get(tk)!.add(uid);
      }
    }

    const enriched = (networks ?? []).map((n: any) => {
      const mergedSupporters = new Set<string>();
      const directSet = netSupUsersMap.get(String(n.id));
      if (directSet) directSet.forEach(u => mergedSupporters.add(u));
      const ownerId = String(n.owner_id || "");
      const followSet = ownerId ? followUsersByOwner.get(ownerId) : null;
      if (followSet) followSet.forEach(u => mergedSupporters.add(u));
      const meta = ownerId ? ownerMetaMap.get(ownerId) : null;
      const candidateKeys = Array.from(new Set([
        String(n.name || "").trim().toLowerCase(),
        String(n.username || "").replace(/^(?:♾️|♾|∞|@)+/u, "").trim().toLowerCase(),
        meta?.displayName || "",
        meta?.username || "",
      ].filter(Boolean)));
      for (const ck of candidateKeys) {
        const tkSet = targetSupUsersByKey.get(ck);
        if (tkSet) tkSet.forEach(u => mergedSupporters.add(u));
      }
      if (ownerId) mergedSupporters.delete(ownerId);
      const count = mergedSupporters.size > 0 ? mergedSupporters.size : Number(n.supporters_count ?? 0);
      const netBio = ownerBioMap.get(ownerId) || cleanBioText(n.description) || "";
      const authoritativeType = ownerAccountTypeMap.get(ownerId) || "";
      const storedType = String(n.account_type || "").trim().toLowerCase();
      const netAcctType = (authoritativeType || storedType || "personal").trim().toLowerCase();
      if (authoritativeType && storedType !== authoritativeType && n.id && !String(n.id).startsWith("pending-")) {
        void admin.from("networks").update({ account_type: authoritativeType }).eq("id", n.id);
      }
      const isCompanySeed = netAcctType === "company";
      return {
        ...n,
        account_type: netAcctType,
        bio: netBio,
        is_company_seed: isCompanySeed,
        image_url: ownerAvatarMap.get(ownerId) || handleAvatarMap.get(normalizeNetworkUsername(n.username)) || (isRealImageUrl(n.image_url) ? n.image_url : null),
        supporters_count: count,
        is_supported: Boolean(effectiveViewerId && mergedSupporters.has(effectiveViewerId)),
      };
    });

    // Strictly deduplicate: 1 unique network per normalized username (fallback to owner_id if empty)
    const dedupedMap = new Map<string, any>();
    for (const n of enriched) {
      const normHandle = normalizeNetworkUsername(n.username);
      const ownerKey = normHandle ? `handle:${normHandle}` : (n.owner_id ? `owner:${String(n.owner_id)}` : "");
      if (!ownerKey) continue;
      const existing = dedupedMap.get(ownerKey);
      if (!existing) {
        dedupedMap.set(ownerKey, n);
      } else {
        const prevCount = Number(existing.supporters_count ?? 0);
        const currCount = Number(n.supporters_count ?? 0);
        const prevTime = existing.created_at ? new Date(existing.created_at).getTime() || 0 : 0;
        const currTime = n.created_at ? new Date(n.created_at).getTime() || 0 : 0;
        if (currCount > prevCount || (currCount === prevCount && currTime > prevTime)) {
          dedupedMap.set(ownerKey, n);
        }
      }
    }
    const deduped = Array.from(dedupedMap.values());

    const filtered = accountTypeFilter
      ? deduped.filter((n: any) => String(n.account_type || "").trim().toLowerCase() === accountTypeFilter)
      : deduped.filter((n: any) => !n.is_company_seed && String(n.account_type || "").trim().toLowerCase() !== "company");
    return NextResponse.json({ success: true, data: filtered });
  }

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const runUserQuery = async () => {
    const targetOwnerId = ownerIdParam || user.id;
    let q = admin
      .from("networks")
      .select("*")
      .order("created_at", { ascending: false });
    if (usernameParam) {
      if (accountTypeFilter) {
        q = q.or(`and(owner_id.eq.${targetOwnerId},account_type.eq.${accountTypeFilter}),username.ilike.${usernameParam}`);
      } else {
        q = q.or(`owner_id.eq.${targetOwnerId},username.ilike.${usernameParam}`);
      }
    } else {
      q = q.eq("owner_id", targetOwnerId);
      if (accountTypeFilter) {
        q = q.eq("account_type", accountTypeFilter);
      }
    }
    return q;
  };

  let { data, error } = await runUserQuery();
  if (isMissingSchemaError(error)) {
    const ensured = await ensureNetworksSchema();
    if (ensured) {
      ({ data, error } = await runUserQuery());
    } else {
      const targetOwnerId = ownerIdParam || user.id;
      let fq = admin.from("networks").select("*").order("created_at", { ascending: false });
      fq = usernameParam
        ? fq.or(`owner_id.eq.${targetOwnerId},username.ilike.${usernameParam}`)
        : fq.eq("owner_id", targetOwnerId);
      ({ data, error } = await fq);
    }
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  let rows = data ?? [];
  if (rows.length === 0) {
    const targetOwnerId = ownerIdParam || user.id;
    let { data: prof } = await admin
      .from("profiles")
      .select("id, username, display_name, account_type, avatar_url")
      .eq("id", targetOwnerId)
      .maybeSingle();
    if (!prof && targetOwnerId !== user.id) {
      ({ data: prof } = await admin
        .from("profiles")
        .select("id, username, display_name, account_type, avatar_url")
        .eq("id", user.id)
        .maybeSingle());
    }
    if (prof) {
      const created = await ensureUserNetwork(admin, prof);
      if (created) rows = [created];
    }
  }

  try {
    const ownerIds = Array.from(new Set(rows.map((r: any) => String(r?.owner_id || "")).filter(Boolean)));
    if (ownerIds.length > 0) {
      const avatarByOwner = new Map<string, string>();
      const avatarByHandle = new Map<string, string>();
      const [profRowsRes, wpRowsRes] = await Promise.all([
        admin.from("profiles").select("id, username, avatar_url").in("id", ownerIds).then((r) => r, () => ({ data: null })),
        admin.from("worker_profiles").select("user_id, profile_image").in("user_id", ownerIds).then((r) => r, () => ({ data: null })),
      ]);
      const profRows = (profRowsRes as any)?.data;
      if (Array.isArray(profRows)) {
        for (const p of profRows as Array<{ id?: string; username?: string | null; avatar_url?: string | null }>) {
          if (p?.id && isRealImageUrl(p?.avatar_url)) {
            avatarByOwner.set(String(p.id), String(p.avatar_url));
            const h = normalizeNetworkUsername(p?.username);
            if (h) avatarByHandle.set(h, String(p.avatar_url));
          }
        }
      }
      const wpRows = (wpRowsRes as any)?.data;
      if (Array.isArray(wpRows)) {
        for (const wp of wpRows as Array<{ user_id?: string; profile_image?: string | null }>) {
          if (wp?.user_id && isRealImageUrl(wp?.profile_image) && !avatarByOwner.has(String(wp.user_id))) {
            avatarByOwner.set(String(wp.user_id), String(wp.profile_image));
          }
        }
      }
      rows = rows.map((r: any) => ({
        ...r,
        image_url: avatarByOwner.get(String(r.owner_id)) || avatarByHandle.get(normalizeNetworkUsername(r.username)) || (isRealImageUrl(r.image_url) ? r.image_url : null),
      }));
    }
  } catch {}

  return NextResponse.json({ success: true, data: rows });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const name = String(body?.name ?? "").trim();
  const username = normalizeNetworkUsername(body?.username);
  const description = String(body?.description ?? "").trim();
  const category = String(body?.category ?? "General").trim() || "General";
  let accountType = normalizeAccountType(body?.account_type) || "personal";
  const rawImageUrl = body?.image_url ?? body?.image ?? "";
  const image_url = normalizeImageUrl(rawImageUrl);

  if (!name || !username || !description) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Please fill all required fields." } },
      { status: 400 }
    );
  }

  if (name.length > 60) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Network name must be 60 characters or fewer." } },
      { status: 400 }
    );
  }

  if (username.length > 32) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Username must be 30 characters or fewer." } },
      { status: 400 }
    );
  }

  if (description.length > 500) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Description must be 500 characters or fewer." } },
      { status: 400 }
    );
  }

  if (String(rawImageUrl).trim() && !image_url) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Enter a valid http or https image URL." } },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  try {
    const { data: ownerProf } = await admin
      .from("profiles")
      .select("account_type")
      .eq("id", user.id)
      .maybeSingle();
    const profType = normalizeAccountType(ownerProf?.account_type);
    if (profType) accountType = profType;
  } catch {}
  let { data: existing, error: checkError } = await admin
    .from("networks")
    .select("id")
    .ilike("username", username)
    .maybeSingle();

  if (isMissingSchemaError(checkError) && (await ensureNetworksSchema())) {
    ({ data: existing, error: checkError } = await admin
      .from("networks")
      .select("id")
      .ilike("username", username)
      .maybeSingle());
  }

  if (existing) {
    return NextResponse.json(
      { success: false, error: { code: "CONFLICT", message: "This network username already exists." } },
      { status: 409 }
    );
  }

  const insertPayload = {
    id: uuidv4(),
    owner_id: user.id,
    account_type: accountType,
    name,
    username,
    description,
    category,
    image_url,
  };

  let { data, error } = await admin
    .from("networks")
    .insert(insertPayload)
    .select("*")
    .single();

  if (isMissingSchemaError(error)) {
    const ensured = await ensureNetworksSchema();
    if (ensured) {
      ({ data, error } = await admin
        .from("networks")
        .insert(insertPayload)
        .select("*")
        .single());
    } else {
      // Drop account_type for schemas predating that column.
      const { account_type: _omit, ...fallbackInsert } = insertPayload;
      void _omit;
      ({ data, error } = await admin
        .from("networks")
        .insert(fallbackInsert)
        .select("*")
        .single());
    }
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data }, { status: 201 });
}
