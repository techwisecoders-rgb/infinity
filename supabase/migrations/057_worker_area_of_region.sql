ALTER TABLE public.worker_profiles
  ADD COLUMN IF NOT EXISTS area_of_region TEXT,
  ADD COLUMN IF NOT EXISTS describe_work TEXT;
NOTIFY pgrst, 'reload schema';
