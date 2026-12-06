ALTER TABLE public.business_profiles
  ADD COLUMN IF NOT EXISTS area_of_region TEXT;
NOTIFY pgrst, 'reload schema';
