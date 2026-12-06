ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS service_initial_min_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_initial_max_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_final_min_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_final_max_price NUMERIC(12, 2);

NOTIFY pgrst, 'reload schema';
