import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import InfinityLegacyApp from "@/components/infinity-legacy-app";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ username: string }>;
}

interface PublicProfile {
  id: string;
  username: string | null;
  display_name: string | null;
  account_type: string | null;
  avatar_url: string | null;
  bio: string | null;
}

interface PublicPostMeta {
  id: string;
  content: string | null;
  media_url: string | null;
  author?: {
    display_name?: string | null;
    username?: string | null;
    avatar_url?: string | null;
  } | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RESERVED_TOP_ROUTES = new Set([
  "api",
  "auth",
  "admin",
  "login",
  "company",
  "company-networks",
  "company-seeds",
  "build-network",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
]);

function cleanHandle(raw: string): string {
  try {
    return decodeURIComponent(raw)
      .trim()
      .replace(/^(?:♾️|♾|∞|@)+/u, "")
      .trim();
  } catch {
    return raw.trim().replace(/^(?:♾️|♾|∞|@)+/u, "").trim();
  }
}

function buildUsernameCandidates(handle: string): string[] {
  const forms = Array.from(new Set([handle, handle.toLowerCase(), handle.toUpperCase()]));
  const prefixes = ["", "∞", "♾️", "♾"];
  const out = new Set<string>();
  for (const form of forms) {
    for (const prefix of prefixes) {
      out.add(`${prefix}${form}`);
    }
  }
  return Array.from(out);
}

async function fetchPublicPostById(rawParam: string): Promise<PublicPostMeta | null> {
  const id = cleanHandle(rawParam);
  if (!UUID_REGEX.test(id)) return null;
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("posts")
      .select(`
        id,
        content,
        media_url,
        author:profiles!posts_author_id_fkey(display_name, username, avatar_url)
      `)
      .eq("id", id)
      .is("deleted_at", null)
      .limit(1)
      .maybeSingle();
    if (error || !data?.id) return null;
    return data as unknown as PublicPostMeta;
  } catch {
    return null;
  }
}

async function fetchPublicProfileByUsername(rawParam: string): Promise<PublicProfile | null> {
  const handle = cleanHandle(rawParam);
  if (!handle || handle.length > 64 || handle.includes(".")) return null;
  if (RESERVED_TOP_ROUTES.has(handle.toLowerCase())) return null;

  const admin = createAdminClient();
  const selectCols = "id, username, display_name, account_type, avatar_url, bio";
  const candidates = buildUsernameCandidates(handle);

  // 1. Exact match across case variants and all Infinity prefixes (∞, ♾️, ♾, none)
  try {
    const { data: exact, error: exactErr } = await admin
      .from("profiles")
      .select(selectCols)
      .in("username", candidates)
      .limit(1)
      .maybeSingle();
    if (exactErr) {
      console.error("[infinity-link] profiles.in lookup error:", exactErr.message);
    }
    if (exact?.id) return exact as PublicProfile;
  } catch (err) {
    console.error("[infinity-link] profiles.in exception:", err);
  }

  // 2. Individual case-insensitive matches (avoids PostgREST .or() failures with CITEXT/Unicode)
  for (const pattern of [handle, `∞${handle}`, `♾️${handle}`, `♾${handle}`, `%${handle}`]) {
    try {
      const { data: row, error } = await admin
        .from("profiles")
        .select(selectCols)
        .ilike("username", pattern)
        .limit(1)
        .maybeSingle();
      if (error) {
        console.error("[infinity-link] profiles.ilike lookup error:", error.message);
        continue;
      }
      if (row?.id) {
        if (pattern.startsWith("%")) {
          if (cleanHandle(String(row.username || "")).toLowerCase() !== handle.toLowerCase()) {
            continue;
          }
        }
        return row as PublicProfile;
      }
    } catch {
      // continue to next pattern
    }
  }

  // 3. Fallback: match against networks.username and load owner profile
  try {
    const { data: netRow } = await admin
      .from("networks")
      .select("owner_id, username")
      .in("username", candidates)
      .limit(1)
      .maybeSingle();
    if (netRow?.owner_id) {
      const { data: owner } = await admin
        .from("profiles")
        .select(selectCols)
        .eq("id", netRow.owner_id)
        .limit(1)
        .maybeSingle();
      if (owner?.id) return owner as PublicProfile;
    }
  } catch {
    // non-fatal
  }

  // 4. Fallback: case-insensitive networks.username lookup
  try {
    const { data: netIlike } = await admin
      .from("networks")
      .select("owner_id, username")
      .ilike("username", handle)
      .limit(1)
      .maybeSingle();
    if (netIlike?.owner_id) {
      const { data: owner } = await admin
        .from("profiles")
        .select(selectCols)
        .eq("id", netIlike.owner_id)
        .limit(1)
        .maybeSingle();
      if (owner?.id) return owner as PublicProfile;
    }
  } catch {
    // non-fatal
  }

  // 5. Fallback: case-insensitive display_name match
  try {
    const { data: byName } = await admin
      .from("profiles")
      .select(selectCols)
      .ilike("display_name", handle)
      .limit(1)
      .maybeSingle();
    if (byName?.id) return byName as PublicProfile;
  } catch {
    // non-fatal
  }

  return null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username } = await params;

  const post = await fetchPublicPostById(username);
  if (post) {
    const authorName = post.author?.display_name || cleanHandle(post.author?.username || "Infinity");
    const plainContent = String(post.content || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const description = plainContent
      ? plainContent.slice(0, 160)
      : `View post by ${authorName} on Infinity.`;
    const previewImg = post.media_url || post.author?.avatar_url || undefined;
    return {
      title: `${authorName} on Infinity`,
      description,
      openGraph: {
        title: `${authorName} on Infinity`,
        description,
        images: previewImg ? [previewImg] : undefined,
      },
      twitter: {
        card: post.media_url ? "summary_large_image" : "summary",
        title: `${authorName} on Infinity`,
        description,
        images: previewImg ? [previewImg] : undefined,
      },
    };
  }

  const profile = await fetchPublicProfileByUsername(username);
  if (!profile) {
    return { title: "Not found · Infinity" };
  }
  const clean = cleanHandle(profile.username || username);
  const name = profile.display_name || clean;
  const description = profile.bio || `View ${name} (∞${clean}) on Infinity.`;
  return {
    title: `${name} (∞${clean}) · Infinity`,
    description,
    openGraph: {
      title: `${name} (∞${clean}) · Infinity`,
      description,
      images: profile.avatar_url ? [profile.avatar_url] : undefined,
    },
    twitter: {
      card: "summary",
      title: `${name} (∞${clean}) · Infinity`,
      description,
      images: profile.avatar_url ? [profile.avatar_url] : undefined,
    },
  };
}

export default async function InfinityLinkPage({ params }: PageProps) {
  const { username } = await params;

  // 1. Check if the URL is a post UUID link -> open exact Comments page
  const post = await fetchPublicPostById(username);
  if (post) {
    return <InfinityLegacyApp initialPostId={post.id} />;
  }

  // 2. Otherwise resolve as an account profile link -> open exact Profile page
  const profile = await fetchPublicProfileByUsername(username);
  if (!profile) notFound();

  const clean = cleanHandle(profile.username || username);
  const displayName = String(profile.display_name || clean).trim();
  const accountType = String(profile.account_type || "personal").toLowerCase().trim();

  return (
    <InfinityLegacyApp
      initialProfile={{
        id: profile.id,
        owner_id: profile.id,
        username: clean,
        display_name: displayName,
        account_type: accountType,
        avatar_url: profile.avatar_url || null,
        bio: profile.bio || null,
      }}
    />
  );
}
