import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { InfinityLinkActions } from "@/components/infinity-link-actions";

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

interface PublicPost {
  id: string;
  content: string | null;
  media_url?: string | null;
  media_urls?: string[] | null;
  likes_count?: number | null;
  created_at?: string | null;
}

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

function accountTypeBadge(accountType?: string | null): string {
  switch (String(accountType || "").toLowerCase()) {
    case "student":
      return "STUDENT";
    case "creator":
      return "WORK";
    case "business":
      return "BUSINESS";
    case "government":
      return "GOVERNMENT";
    case "company":
      return "COMPANY";
    default:
      return "USER";
  }
}

async function fetchPublicProfileByUsername(rawParam: string): Promise<PublicProfile | null> {
  const handle = cleanHandle(rawParam);
  if (!handle || handle.length > 64 || handle.includes(".")) return null;

  const admin = createAdminClient();
  const candidates = [handle, `∞${handle}`, handle.toLowerCase(), `∞${handle.toLowerCase()}`];

  const { data: exact } = await admin
    .from("profiles")
    .select("id, username, display_name, account_type, avatar_url, bio")
    .in("username", candidates)
    .limit(1)
    .maybeSingle();

  if (exact?.id) return exact as PublicProfile;

  const { data: ilikeMatch } = await admin
    .from("profiles")
    .select("id, username, display_name, account_type, avatar_url, bio")
    .or(`username.ilike.${handle},username.ilike.∞${handle}`)
    .limit(1)
    .maybeSingle();

  return (ilikeMatch as PublicProfile) || null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username } = await params;
  const profile = await fetchPublicProfileByUsername(username);
  if (!profile) {
    return { title: "Profile not found · Infinity" };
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

export default async function InfinityProfileLinkPage({ params }: PageProps) {
  const { username } = await params;
  const profile = await fetchPublicProfileByUsername(username);
  if (!profile) notFound();

  const admin = createAdminClient();
  const clean = cleanHandle(profile.username || username);
  const displayName = String(profile.display_name || clean).trim();
  const badge = accountTypeBadge(profile.account_type);
  const isWorkOrBiz = badge === "WORK" || badge === "BUSINESS";

  let supportersCount = 0;
  try {
    const { data: netRow } = await admin
      .from("networks")
      .select("supporters_count")
      .eq("owner_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (netRow && typeof netRow.supporters_count === "number") {
      supportersCount = netRow.supporters_count;
    }
  } catch {
    // non-fatal
  }

  let posts: PublicPost[] = [];
  let totalLikes = 0;
  try {
    const { data: postRows } = await admin
      .from("posts")
      .select("id, content, media_url, media_urls, likes_count, created_at")
      .eq("author_id", profile.id)
      .or("visibility.eq.public,visibility.is.null")
      .order("created_at", { ascending: false })
      .limit(12);
    if (Array.isArray(postRows)) {
      posts = postRows as PublicPost[];
      totalLikes = posts.reduce((sum, p) => sum + Number(p.likes_count || 0), 0);
    }
  } catch {
    // non-fatal
  }

  return (
    <div
      style={{
        minHeight: "100svh",
        width: "100%",
        background: "#000000",
        display: "flex",
        justifyContent: "center",
      }}
    >
      <main
        style={{
          minHeight: "100svh",
          width: "min(430px, 100%)",
          background: "#05070a",
          color: "#f8fafc",
          fontFamily: "'Segoe UI', Roboto, sans-serif",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 0 28px rgba(0, 0, 0, 0.75)",
        }}
      >
        {/* TOP COVER / HEADER */}
        <div
          style={{
            height: "148px",
            background: isWorkOrBiz
              ? "#f5d538"
              : "linear-gradient(135deg, #071929 0%, #0b2e44 50%, #0e1c2f 100%)",
            position: "relative",
            borderBottom: "1px solid rgba(0, 240, 255, 0.25)",
          }}
        >
          <Link
            href="/"
            style={{
              position: "absolute",
              top: "12px",
              left: "12px",
              padding: "6px 12px",
              borderRadius: "999px",
              background: "rgba(5, 7, 15, 0.78)",
              border: "1px solid rgba(0, 240, 255, 0.45)",
              color: "#e2faff",
              fontSize: "0.78rem",
              fontWeight: 800,
              textDecoration: "none",
              letterSpacing: "0.5px",
            }}
          >
            ∞ INFINITY
          </Link>
        </div>

        {/* PROFILE CARD */}
        <section style={{ padding: "0 16px 16px", display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: "-44px", gap: "12px" }}>
            <div
              style={{
                width: "88px",
                height: "88px",
                borderRadius: "50%",
                overflow: "hidden",
                border: "3px solid #00f0ff",
                background: isWorkOrBiz ? "#ffffff" : "#111827",
                boxShadow: "0 0 18px rgba(0, 240, 255, 0.3)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: isWorkOrBiz ? "#0f172a" : "#e2faff",
                fontSize: "2rem",
                fontWeight: 900,
                flexShrink: 0,
              }}
            >
              {profile.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.avatar_url}
                  alt={displayName}
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
              ) : (
                displayName.charAt(0).toUpperCase() || "I"
              )}
            </div>

            <span
              style={{
                padding: "4px 10px",
                borderRadius: "999px",
                border: "1px solid rgba(0, 240, 255, 0.45)",
                background: "rgba(0, 240, 255, 0.1)",
                color: "#67e8f9",
                fontSize: "0.7rem",
                fontWeight: 800,
                letterSpacing: "0.7px",
                marginBottom: "6px",
              }}
            >
              {badge}
            </span>
          </div>

          <div>
            <h1 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 900, color: "#f8fafc", lineHeight: 1.2 }}>
              {displayName}
            </h1>
            <div style={{ fontSize: "0.92rem", color: "#94a3b8", fontWeight: 600, marginTop: "2px" }}>
              ∞{clean}
            </div>
            {profile.bio ? (
              <p style={{ margin: "8px 0 0", fontSize: "0.9rem", color: "#cbd5e1", lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
                {profile.bio}
              </p>
            ) : null}
          </div>

          {/* STATS ROW */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              padding: "10px 6px",
              borderTop: "1px solid rgba(255, 255, 255, 0.08)",
              borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
              textAlign: "center",
            }}
          >
            <div>
              <div style={{ fontSize: "1.05rem", fontWeight: 900, color: "#00f0ff" }}>{supportersCount}</div>
              <div style={{ fontSize: "0.68rem", fontWeight: 700, color: "#94a3b8", letterSpacing: "0.6px" }}>SUPPORTERS</div>
            </div>
            <div>
              <div style={{ fontSize: "1.05rem", fontWeight: 900, color: "#00f0ff" }}>{totalLikes}</div>
              <div style={{ fontSize: "0.68rem", fontWeight: 700, color: "#94a3b8", letterSpacing: "0.6px" }}>LIKES</div>
            </div>
            <div>
              <div style={{ fontSize: "1.05rem", fontWeight: 900, color: "#00f0ff" }}>{posts.length}</div>
              <div style={{ fontSize: "0.68rem", fontWeight: 700, color: "#94a3b8", letterSpacing: "0.6px" }}>POSTS</div>
            </div>
          </div>

          {/* COPY & SHARE INFINITY LINK */}
          <InfinityLinkActions username={clean} displayName={displayName} />

          <Link
            href="/"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: "42px",
              borderRadius: "8px",
              background: "linear-gradient(100deg, #19cada 0%, #318cff 67%, #5a7dff 100%)",
              color: "#03111b",
              fontWeight: 800,
              fontSize: "0.9rem",
              textDecoration: "none",
              letterSpacing: "0.3px",
            }}
          >
            Open in Infinity ↗
          </Link>
        </section>

        {/* RECENT PUBLIC POSTS */}
        <section style={{ padding: "8px 16px 32px", flex: 1 }}>
          <h2 style={{ margin: "0 0 10px", fontSize: "0.78rem", fontWeight: 800, letterSpacing: "1px", color: "#67e8f9", textTransform: "uppercase" }}>
            Public Posts
          </h2>

          {posts.length === 0 ? (
            <div
              style={{
                padding: "32px 12px",
                textAlign: "center",
                border: "1px dashed rgba(255, 255, 255, 0.12)",
                borderRadius: "10px",
                color: "#8c8c94",
                fontFamily: "Georgia, 'Times New Roman', serif",
                fontSize: "1.1rem",
                letterSpacing: "0.8px",
              }}
            >
              NOT YET ADDED
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {posts.map((post) => {
                const img =
                  post.media_url ||
                  (Array.isArray(post.media_urls) && post.media_urls.length > 0 ? post.media_urls[0] : null);
                return (
                  <article
                    key={post.id}
                    style={{
                      background: "#0f141c",
                      border: "1px solid rgba(255, 255, 255, 0.08)",
                      borderRadius: "10px",
                      overflow: "hidden",
                    }}
                  >
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={img}
                        alt=""
                        style={{ width: "100%", maxHeight: "320px", objectFit: "cover", display: "block" }}
                      />
                    ) : null}
                    {post.content ? (
                      <p style={{ margin: 0, padding: "10px 12px", fontSize: "0.9rem", color: "#e2e8f0", lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
                        {post.content}
                      </p>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
