-- 056_drop_business_reviews_ratings.sql
-- Permanently remove Business Profile Reviews & Ratings columns and data.
ALTER TABLE public.business_profiles
  DROP COLUMN IF EXISTS rating_score,
  DROP COLUMN IF EXISTS review_count_text,
  DROP COLUMN IF EXISTS reviews;
