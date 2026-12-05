ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS service_initial_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_final_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_category TEXT,
  ADD COLUMN IF NOT EXISTS service_rating NUMERIC(3, 1);

NOTIFY pgrst, 'reload schema';
