-- 053_work_avatar.sql
-- Allocate dedicated work_avatar column on worker_profiles.

ALTER TABLE public.worker_profiles
  ADD COLUMN IF NOT EXISTS work_avatar TEXT;
