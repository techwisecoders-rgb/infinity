-- Account-level Reviews & Feedback (opened from the yellow Star icon on every profile header)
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
