-- 052_post_avatar_tag.sql
-- Store chosen @avatar on each post.

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS avatar_tag TEXT;
