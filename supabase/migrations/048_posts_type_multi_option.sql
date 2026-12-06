-- Allow posts.type column to store multiple comma-separated post type options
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
