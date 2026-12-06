ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS product_initial_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS product_final_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS product_offer_percentage NUMERIC(5, 2),
  ADD COLUMN IF NOT EXISTS product_category TEXT,
  ADD COLUMN IF NOT EXISTS product_rating NUMERIC(3, 1);

NOTIFY pgrst, 'reload schema';
