import { Pool } from "pg";

let postTypesSchemaEnsuredPromise: Promise<boolean> | null = null;

export function isMissingPostTypesSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return code === "42703" || code === "22P02" || msg.includes("types") || msg.includes("post_type") || msg.includes("schema cache");
}

const POST_TYPES_SCHEMA_SQL = `
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'posts'
      AND column_name = 'type'
      AND data_type = 'USER-DEFINED'
  ) THEN
    ALTER TABLE public.posts
      ALTER COLUMN type TYPE TEXT USING type::TEXT;
    ALTER TABLE public.posts
      ALTER COLUMN type SET DEFAULT 'text';
  END IF;
END $$;

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS types TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS idx_posts_types ON public.posts USING GIN (types);
`;

export async function ensurePostTypesSchema(): Promise<boolean> {
  if (postTypesSchemaEnsuredPromise) return postTypesSchemaEnsuredPromise;

  postTypesSchemaEnsuredPromise = (async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return false;
    const pool = new Pool({
      connectionString: dbUrl,
      ssl: { rejectUnauthorized: false },
    });
    try {
      await pool.query(POST_TYPES_SCHEMA_SQL);
      return true;
    } catch (err) {
      console.error("[ensurePostTypesSchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();

  const ok = await postTypesSchemaEnsuredPromise;
  if (!ok) postTypesSchemaEnsuredPromise = null;
  return ok;
}
