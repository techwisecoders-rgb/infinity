import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

function parseAvatarList(raw: unknown): string[] {
  const str = String(raw ?? "").trim();
  if (!str || str.toLowerCase() === "select" || str.startsWith("Write your industries")) return [];
  return str
    .split(/[,;/]+/)
    .map((s) => s.trim())
    .filter((s) => s && s.toLowerCase() !== "select")
    .map((s) => "@" + s.replace(/^@+/, "").toLowerCase().replace(/\s+/g, "-"));
}

function normToken(s: string): string {
  return String(s || "").toLowerCase().replace(/^(?:♾️|♾|∞|@)+/u, "").replace(/[\s_-]+/g, "");
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawQuery = String(url.searchParams.get("q") ?? "").trim().replace(/^(?:♾️|♾|∞|@)+/u, "");
  const viewerId = String(url.searchParams.get("viewer_id") ?? "").trim();
  const rawAccountType = String(url.searchParams.get("account_type") ?? "").trim().toLowerCase();
  const accountTypeFilter = ["personal", "student", "creator", "business", "government", "company"].includes(rawAccountType)
    ? rawAccountType
    : "";

  const admin = createAdminClient();
  const safe = rawQuery.replace(/[%_\\,().*]/g, "");
  const flexPattern = safe.replace(/[\s_-]+/g, "%");

  let profQuery = admin
    .from("profiles")
    .select("id, username, display_name, avatar_url, account_type, bio")
    .order("username", { ascending: true });

  if (accountTypeFilter) {
    profQuery = profQuery.eq("account_type", accountTypeFilter);
  }
  if (flexPattern) {
    profQuery = profQuery.or(`username.ilike.%${flexPattern}%,display_name.ilike.%${flexPattern}%`);
  }

  // Single parallel batch across profiles, worker_profiles, and business_profiles using select("*") to avoid schema-cache errors
  const [{ data: profRows, error: profErr }, { data: wpRows }, { data: bpRows }, { data: spRows }] = await Promise.all([
    profQuery,
    admin.from("worker_profiles").select("*"),
    admin.from("business_profiles").select("*"),
    admin.from("student_profiles").select("user_id, bio"),
  ]);

  if (profErr) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: "Failed to search users." } },
      { status: 500 }
    );
  }

  const profileMap = new Map<string, any>();
  for (const p of profRows ?? []) {
    if (p && p.id) profileMap.set(String(p.id), p);
  }

  const avatarListMap = new Map<string, string[]>();
  const workerPhotoMap = new Map<string, string>();
  const regionMap = new Map<string, string>();
  const bioMap = new Map<string, string>();
  const addAvatars = (uid: string, list: string[]) => {
    if (!uid || list.length === 0) return;
    const existing = avatarListMap.get(uid) || [];
    const seen = new Set(existing.map((x) => x.toLowerCase()));
    for (const item of list) {
      const k = item.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        existing.push(item);
      }
    }
    avatarListMap.set(uid, existing);
  };

  for (const wp of (wpRows ?? []) as any[]) {
    const uid = wp?.user_id ? String(wp.user_id) : "";
    if (!uid) continue;
    if (wp.profile_image) workerPhotoMap.set(uid, String(wp.profile_image));
    const secProfs = Array.isArray(wp.sections?.professions) ? wp.sections.professions : [];
    secProfs.forEach((p: any) => addAvatars(uid, parseAvatarList(p)));
    if (wp.work_avatar) addAvatars(uid, parseAvatarList(wp.work_avatar));
    if (wp.profession) addAvatars(uid, parseAvatarList(wp.profession));
    const wpRegion = String(wp.area_of_region || (wp.sections?.areaOfRegion?.text && wp.sections.areaOfRegion.text !== "Add service coverage region" ? wp.sections.areaOfRegion.text : "") || "").trim();
    if (wpRegion && !regionMap.has(uid)) regionMap.set(uid, wpRegion);
    const wpBio = String(wp.describe_work || wp.about || wp.bio || wp.description || (wp.sections?.about?.text && wp.sections.about.text !== "Add about info" ? wp.sections.about.text : "") || "").trim();
    if (wpBio && !bioMap.has(uid)) bioMap.set(uid, wpBio);
  }

  for (const bp of (bpRows ?? []) as any[]) {
    const uid = bp?.user_id ? String(bp.user_id) : "";
    if (!uid) continue;
    if (bp.business_avatar) addAvatars(uid, parseAvatarList(bp.business_avatar));
    const tl = String(bp.tagline || "").trim();
    if (tl.startsWith("@") || /[,;/]/.test(tl)) {
      addAvatars(uid, parseAvatarList(tl));
    }
    const bpRegion = String(bp.area_of_region || "").trim();
    if (bpRegion) regionMap.set(uid, bpRegion);
    const bpBio = String(bp.about_business || bp.description || bp.about || bp.tagline || "").trim();
    if (bpBio && !bioMap.has(uid)) bioMap.set(uid, bpBio);
  }

  for (const sp of (spRows ?? []) as any[]) {
    const uid = sp?.user_id ? String(sp.user_id) : "";
    const spBio = String(sp?.bio || "").trim();
    if (uid && spBio && !bioMap.has(uid)) bioMap.set(uid, spBio);
  }

  const normalizedQ = rawQuery.toLowerCase();
  const normQ = normToken(rawQuery);

  // Include accounts whose avatars match the query even if their name/username didn't match
  if (normQ) {
    const extraIds: string[] = [];
    for (const [uid, avList] of avatarListMap.entries()) {
      if (profileMap.has(uid)) continue;
      if (avList.some((a) => normToken(a).includes(normQ) || a.toLowerCase().includes(normalizedQ))) {
        extraIds.push(uid);
      }
    }
    for (const [uid, reg] of regionMap.entries()) {
      if (profileMap.has(uid) || extraIds.includes(uid)) continue;
      if (normToken(reg).includes(normQ) || reg.toLowerCase().includes(normalizedQ)) {
        extraIds.push(uid);
      }
    }
    if (extraIds.length > 0) {
      const { data: extraProfiles } = await admin
        .from("profiles")
        .select("id, username, display_name, avatar_url, account_type, bio")
        .in("id", extraIds);
      for (const ep of extraProfiles ?? []) {
        if (ep && ep.id) profileMap.set(String(ep.id), ep);
      }
    }
  }

  const filtered = Array.from(profileMap.values())
    .filter((p: any) => p && (!viewerId || String(p.id) !== viewerId) && (!accountTypeFilter || String(p.account_type || "personal").toLowerCase() === accountTypeFilter))
    .map((p: any) => {
      const uid = String(p.id);
      const uname = String(p.username || "").replace(/^(?:♾️|♾|∞|@)+/u, "");
      const avatars = avatarListMap.get(uid) || [];
      let displayAvatar = "@AVATAR";
      if (normQ && avatars.length > 0) {
        const matched = avatars.find((a) => normToken(a).includes(normQ) || a.toLowerCase().includes(normalizedQ));
        displayAvatar = matched || avatars[0];
      } else if (avatars.length >= 1) {
        displayAvatar = avatars[0];
      }

      return {
        id: uid,
        username: uname ? `∞${uname}` : "",
        raw_username: uname,
        display_name: String(p.display_name || uname || "User"),
        avatar_url: p.avatar_url || workerPhotoMap.get(uid) || null,
        account_type: p.account_type || "personal",
        avatar_tag: displayAvatar,
        avatars,
        has_multiple_avatars: avatars.length > 1,
        area_of_region: regionMap.get(uid) || "",
        bio: String(p.bio || "").trim() || bioMap.get(uid) || "",
      };
    })
    .filter((p) => Boolean(p.username || p.display_name))
    .sort((a, b) => {
      if (!normQ) return a.raw_username.localeCompare(b.raw_username);
      const score = (item: typeof a) => {
        if (normToken(item.avatar_tag).startsWith(normQ)) return 0;
        if (normToken(item.raw_username).startsWith(normQ)) return 1;
        if (normToken(item.display_name).startsWith(normQ)) return 2;
        return 3;
      };
      const diff = score(a) - score(b);
      return diff !== 0 ? diff : a.raw_username.localeCompare(b.raw_username);
    });

  return NextResponse.json({ success: true, data: filtered });
}
