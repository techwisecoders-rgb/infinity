ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS types TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS idx_posts_types ON public.posts USING GIN (types);
