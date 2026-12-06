-- Separate table for Student Info POST-style sections

CREATE TABLE IF NOT EXISTS public.student_info_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  section_key TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT,
  media_url TEXT,
  tagged_accounts JSONB NOT NULL DEFAULT '[]'::jsonb,
  likes_count INTEGER NOT NULL DEFAULT 0,
  comments_count INTEGER NOT NULL DEFAULT 0,
  reposts_count INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, section_key)
);

CREATE INDEX IF NOT EXISTS idx_student_info_posts_user_order
  ON public.student_info_posts(user_id, sort_order, created_at);

ALTER TABLE public.student_info_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "student_info_posts_public_read" ON public.student_info_posts;
CREATE POLICY "student_info_posts_public_read"
  ON public.student_info_posts
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "student_info_posts_owner_insert" ON public.student_info_posts;
CREATE POLICY "student_info_posts_owner_insert"
  ON public.student_info_posts
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "student_info_posts_owner_update" ON public.student_info_posts;
CREATE POLICY "student_info_posts_owner_update"
  ON public.student_info_posts
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "student_info_posts_owner_delete" ON public.student_info_posts;
CREATE POLICY "student_info_posts_owner_delete"
  ON public.student_info_posts
  FOR DELETE
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.set_student_info_posts_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_student_info_posts_updated_at ON public.student_info_posts;
CREATE TRIGGER trigger_student_info_posts_updated_at
  BEFORE UPDATE ON public.student_info_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_student_info_posts_updated_at();
