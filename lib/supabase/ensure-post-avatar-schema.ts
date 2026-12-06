import { Pool } from "pg";

let postAvatarSchemaPromise: Promise<boolean> | null = null;

export function isMissingPostAvatarSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return code === "42703" || msg.includes("avatar_tag") || msg.includes("schema cache");
}

const POST_AVATAR_SCHEMA_SQL = `
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS avatar_tag TEXT;
NOTIFY pgrst, 'reload schema';
`;

export async function ensurePostAvatarSchema(): Promise<boolean> {
  if (postAvatarSchemaPromise) return postAvatarSchemaPromise;
  postAvatarSchemaPromise = (async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return false;
    const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
    try {
      await pool.query(POST_AVATAR_SCHEMA_SQL);
      return true;
    } catch (err) {
      console.error("[ensurePostAvatarSchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();
  const ok = await postAvatarSchemaPromise;
  if (!ok) postAvatarSchemaPromise = null;
  return ok;
}
