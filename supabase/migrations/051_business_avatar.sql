-- 051_business_avatar.sql
-- Add business_avatar column to business_profiles for storing business industries/avatar.

ALTER TABLE public.business_profiles
  ADD COLUMN IF NOT EXISTS business_avatar TEXT;
