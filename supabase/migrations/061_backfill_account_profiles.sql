-- 061_backfill_account_profiles.sql
-- Backfill all existing public.profiles rows into their respective account profile tables.

CREATE TABLE IF NOT EXISTS public.users_profile (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  display_name TEXT,
  username TEXT,
  email TEXT,
  avatar_url TEXT,
  bio TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.student_profiles (user_id, name)
SELECT id, COALESCE(NULLIF(display_name, ''), NULLIF(username, ''), 'Student')
FROM public.profiles
WHERE account_type = 'student'
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.worker_profiles (user_id, name)
SELECT id, COALESCE(NULLIF(display_name, ''), NULLIF(username, ''), 'Worker')
FROM public.profiles
WHERE account_type = 'creator'
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.business_profiles (user_id, business_name)
SELECT id, COALESCE(NULLIF(display_name, ''), NULLIF(username, ''), 'Business')
FROM public.profiles
WHERE account_type = 'business'
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.users_profile (user_id, display_name, username, avatar_url, bio)
SELECT id, COALESCE(NULLIF(display_name, ''), NULLIF(username, ''), 'User'), username, avatar_url, bio
FROM public.profiles
WHERE account_type = 'personal'
ON CONFLICT (user_id) DO NOTHING;
