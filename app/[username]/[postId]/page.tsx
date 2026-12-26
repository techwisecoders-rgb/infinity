import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import InfinityLegacyApp from "@/components/infinity-legacy-app";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ username: string; postId: string }>;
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

async function fetchPublicPostById(rawId: string): Promise<PublicPostMeta | null> {
  const id = cleanHandle(rawId);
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

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { postId } = await params;
  const post = await fetchPublicPostById(postId);
  if (!post) {
    return { title: "Post not found · Infinity" };
  }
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

export default async function InfinityUserPostPage({ params }: PageProps) {
  const { postId } = await params;
  const post = await fetchPublicPostById(postId);
  if (!post) notFound();

  return <InfinityLegacyApp initialPostId={post.id} />;
}
