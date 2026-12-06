-- 060_student_profiles.sql
-- Create student_profiles table for persisting Student account profile details in Supabase.

CREATE TABLE IF NOT EXISTS public.student_profiles (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT,
  phone TEXT,
  location TEXT,
  institution TEXT,
  course TEXT,
  year_of_study TEXT,
  roll_number TEXT,
  dob TEXT,
  studying_in TEXT,
  bio TEXT,
  resume_url TEXT,
  profile_image TEXT,
  background_image TEXT,
  skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  interests JSONB NOT NULL DEFAULT '[]'::jsonb,
  sections JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.student_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "student_profiles_public_read" ON public.student_profiles;
CREATE POLICY "student_profiles_public_read"
  ON public.student_profiles
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "student_profiles_owner_insert" ON public.student_profiles;
CREATE POLICY "student_profiles_owner_insert"
  ON public.student_profiles
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "student_profiles_owner_update" ON public.student_profiles;
CREATE POLICY "student_profiles_owner_update"
  ON public.student_profiles
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "student_profiles_owner_delete" ON public.student_profiles;
CREATE POLICY "student_profiles_owner_delete"
  ON public.student_profiles
  FOR DELETE
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.set_student_profiles_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_student_profiles_updated_at ON public.student_profiles;
CREATE TRIGGER trigger_student_profiles_updated_at
  BEFORE UPDATE ON public.student_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_student_profiles_updated_at();

NOTIFY pgrst, 'reload schema';
