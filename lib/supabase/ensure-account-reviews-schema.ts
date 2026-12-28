import { Pool } from "pg";

let ensurePromise: Promise<boolean> | null = null;

export function isMissingAccountReviewsSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST205" ||
    code === "PGRST204" ||
    msg.includes("account_reviews") ||
    msg.includes("schema cache") ||
    msg.includes("post_type") ||
    msg.includes("media_url")
  );
}

const ACCOUNT_REVIEWS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS public.account_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reviewer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_type TEXT NOT NULL DEFAULT 'text' CHECK (post_type IN ('text', 'image', 'video')),
  media_url TEXT NOT NULL DEFAULT '',
  rating SMALLINT CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT account_reviews_no_self_review CHECK (target_user_id <> reviewer_user_id)
);

ALTER TABLE public.account_reviews
  ADD COLUMN IF NOT EXISTS post_type TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS media_url TEXT NOT NULL DEFAULT '';

ALTER TABLE public.account_reviews
  ALTER COLUMN rating DROP NOT NULL;

ALTER TABLE public.account_reviews
  DROP CONSTRAINT IF EXISTS account_reviews_unique_pair;

CREATE INDEX IF NOT EXISTS account_reviews_target_idx
  ON public.account_reviews (target_user_id, created_at DESC);

ALTER TABLE public.account_reviews ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'account_reviews' AND policyname = 'Anyone can read account reviews'
  ) THEN
    CREATE POLICY "Anyone can read account reviews"
      ON public.account_reviews FOR SELECT
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'account_reviews' AND policyname = 'Users can write their own reviews'
  ) THEN
    CREATE POLICY "Users can write their own reviews"
      ON public.account_reviews FOR INSERT
      WITH CHECK (auth.uid() = reviewer_user_id AND auth.uid() <> target_user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'account_reviews' AND policyname = 'Users can update their own reviews'
  ) THEN
    CREATE POLICY "Users can update their own reviews"
      ON public.account_reviews FOR UPDATE
      USING (auth.uid() = reviewer_user_id)
      WITH CHECK (auth.uid() = reviewer_user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'account_reviews' AND policyname = 'Users can delete their own reviews'
  ) THEN
    CREATE POLICY "Users can delete their own reviews"
      ON public.account_reviews FOR DELETE
      USING (auth.uid() = reviewer_user_id);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
`;

export function createReviewsPgPool(): Pool | null {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return null;
  return new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
    max: 3,
  });
}

export async function ensureAccountReviewsSchema(): Promise<boolean> {
  if (ensurePromise) return ensurePromise;

  ensurePromise = (async () => {
    const pool = createReviewsPgPool();
    if (!pool) return false;
    try {
      await pool.query(ACCOUNT_REVIEWS_SCHEMA_SQL);
      return true;
    } catch (err) {
      console.error("[ensureAccountReviewsSchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();

  const ok = await ensurePromise;
  if (!ok) ensurePromise = null;
  return ok;
}
