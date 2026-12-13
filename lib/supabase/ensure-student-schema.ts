import { Client } from "pg";

let ensureStudentSchemaPromise: Promise<boolean> | null = null;

export function isMissingStudentSchemaError(
  error: { message?: string; code?: string } | null | undefined
): boolean {
  if (!error) return false;
  const msg = String(error.message ?? "");
  const code = String(error.code ?? "");
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    code === "42703" ||
    msg.includes("schema cache") ||
    msg.includes("does not exist") ||
    msg.includes("Could not find the table")
  );
}

export async function ensureStudentSchema(): Promise<boolean> {
  if (ensureStudentSchemaPromise) {
    return ensureStudentSchemaPromise;
  }

  ensureStudentSchemaPromise = (async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      return false;
    }

    const client = new Client({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: false },
      // Bound the wait: an unreachable/blackholed DB host must fail fast instead of
      // hanging the request forever (this promise is cached module-wide).
      connectionTimeoutMillis: 8000,
      query_timeout: 15000,
    });

    try {
      await client.connect();
      await client.query(`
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

        ALTER TABLE public.student_profiles ADD COLUMN IF NOT EXISTS dob TEXT;
        ALTER TABLE public.student_profiles ADD COLUMN IF NOT EXISTS studying_in TEXT;
        ALTER TABLE public.student_profiles ADD COLUMN IF NOT EXISTS resume_url TEXT;

        CREATE TABLE IF NOT EXISTS public.student_info_posts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          section_key TEXT NOT NULL,
          title TEXT NOT NULL,
          content TEXT,
          media_url TEXT,
          tagged_accounts JSONB NOT NULL DEFAULT '[]'::jsonb,
          likes_count INTEGER NOT NULL DEFAULT 0,
          comments_count INTEGER NOT NULL DEFAULT 0,
          reposts_count INTEGER NOT NULL DEFAULT 0,
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (user_id, section_key)
        );

        CREATE INDEX IF NOT EXISTS idx_student_info_posts_user_order
          ON public.student_info_posts(user_id, sort_order, created_at);

        ALTER TABLE public.student_info_posts ENABLE ROW LEVEL SECURITY;

        DROP POLICY IF EXISTS "student_info_posts_public_read" ON public.student_info_posts;
        CREATE POLICY "student_info_posts_public_read"
          ON public.student_info_posts
          FOR SELECT
          USING (true);

        DROP POLICY IF EXISTS "student_info_posts_owner_insert" ON public.student_info_posts;
        CREATE POLICY "student_info_posts_owner_insert"
          ON public.student_info_posts
          FOR INSERT
          WITH CHECK (auth.uid() = user_id);

        DROP POLICY IF EXISTS "student_info_posts_owner_update" ON public.student_info_posts;
        CREATE POLICY "student_info_posts_owner_update"
          ON public.student_info_posts
          FOR UPDATE
          USING (auth.uid() = user_id)
          WITH CHECK (auth.uid() = user_id);

        DROP POLICY IF EXISTS "student_info_posts_owner_delete" ON public.student_info_posts;
        CREATE POLICY "student_info_posts_owner_delete"
          ON public.student_info_posts
          FOR DELETE
          USING (auth.uid() = user_id);

        CREATE OR REPLACE FUNCTION public.set_student_info_posts_updated_at()
        RETURNS TRIGGER
        LANGUAGE plpgsql
        AS $$
        BEGIN
          NEW.updated_at = NOW();
          RETURN NEW;
        END;
        $$;

        DROP TRIGGER IF EXISTS trigger_student_info_posts_updated_at ON public.student_info_posts;
        CREATE TRIGGER trigger_student_info_posts_updated_at
          BEFORE UPDATE ON public.student_info_posts
          FOR EACH ROW EXECUTE FUNCTION public.set_student_info_posts_updated_at();

        NOTIFY pgrst, 'reload schema';
      `);
      return true;
    } catch {
      return false;
    } finally {
      await client.end().catch(() => {});
    }
  })();

  const ok = await ensureStudentSchemaPromise;
  if (!ok) ensureStudentSchemaPromise = null;
  return ok;
}
