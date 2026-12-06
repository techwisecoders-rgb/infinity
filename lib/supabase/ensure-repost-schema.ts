import { Pool } from "pg";

let repostSchemaEnsuredPromise: Promise<boolean> | null = null;

export function isMissingRepostSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return code === "42703" || msg.includes("reposted_post_id") || msg.includes("schema cache");
}

const REPOST_SCHEMA_SQL = `
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS reposted_post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_posts_reposted_post_id ON public.posts(reposted_post_id);
`;

export async function ensureRepostSchema(): Promise<boolean> {
  if (repostSchemaEnsuredPromise) return repostSchemaEnsuredPromise;

  repostSchemaEnsuredPromise = (async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return false;
    const pool = new Pool({
      connectionString: dbUrl,
      ssl: { rejectUnauthorized: false },
    });
    try {
      await pool.query(REPOST_SCHEMA_SQL);
      return true;
    } catch (err) {
      console.error("[ensureRepostSchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();

  const ok = await repostSchemaEnsuredPromise;
  if (!ok) repostSchemaEnsuredPromise = null;
  return ok;
}

export async function recalculateAndUpdateRepostCount(adminClient: any, postId: string): Promise<number> {
  if (!adminClient || !postId) return 0;
  const userIds = new Set<string>();

  try {
    const { data: shareRows } = await adminClient
      .from("post_shares")
      .select("user_id")
      .eq("post_id", postId)
      .eq("share_type", "repost");
    for (const row of shareRows || []) {
      if (row?.user_id) userIds.add(String(row.user_id));
    }
  } catch {}

  try {
    const { data: repostRows } = await adminClient
      .from("posts")
      .select("author_id")
      .eq("reposted_post_id", postId)
      .is("deleted_at", null);
    for (const row of repostRows || []) {
      if (row?.author_id) userIds.add(String(row.author_id));
    }
  } catch {}

  const count = userIds.size;
  try {
    await adminClient
      .from("posts")
      .update({ repost_count: count })
      .eq("id", postId);
  } catch {}

  return count;
}
