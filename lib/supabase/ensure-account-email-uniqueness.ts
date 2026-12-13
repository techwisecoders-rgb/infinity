import { Pool } from "pg";

let ensureEmailUniquenessPromise: Promise<boolean> | null = null;

export async function ensureAccountEmailUniquenessSchema(): Promise<boolean> {
  if (ensureEmailUniquenessPromise) return ensureEmailUniquenessPromise;

  ensureEmailUniquenessPromise = (async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return false;

    const pool = new Pool({
      connectionString: dbUrl,
      ssl: dbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
      // Bound the wait: an unreachable/blackholed DB host must fail fast instead of
      // hanging the auth request forever (this promise is cached module-wide).
      connectionTimeoutMillis: 8000,
      query_timeout: 15000,
      idleTimeoutMillis: 5000,
    });

    try {
      await pool.query(`
        ALTER TABLE public.profiles
          ADD COLUMN IF NOT EXISTS email TEXT;

        UPDATE public.profiles p
        SET email = lower(trim(COALESCE(u.raw_user_meta_data ->> 'real_email', u.email)))
        FROM auth.users u
        WHERE p.id = u.id
          AND (p.email IS NULL OR trim(p.email) = '')
          AND COALESCE(u.raw_user_meta_data ->> 'real_email', u.email) IS NOT NULL;

        CREATE INDEX IF NOT EXISTS idx_profiles_lower_email
          ON public.profiles (lower(email))
          WHERE email IS NOT NULL AND trim(email) <> '';

        CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_account_type_uidx
          ON public.profiles (lower(email), account_type)
          WHERE email IS NOT NULL AND trim(email) <> '';

        CREATE OR REPLACE FUNCTION public.handle_new_user()
        RETURNS trigger
        LANGUAGE plpgsql
        SECURITY DEFINER
        SET search_path = ''
        AS $fn$
        DECLARE
          selected_account_type public.account_type := 'personal'::public.account_type;
          resolved_email TEXT := lower(trim(COALESCE(NEW.raw_user_meta_data ->> 'real_email', NEW.email)));
        BEGIN
          BEGIN
            selected_account_type := COALESCE(
              (NEW.raw_user_meta_data ->> 'account_type')::public.account_type,
              'personal'::public.account_type
            );
          EXCEPTION
            WHEN invalid_text_representation THEN
              selected_account_type := 'personal'::public.account_type;
          END;

          BEGIN
            INSERT INTO public.profiles (id, account_type, email)
            VALUES (NEW.id, selected_account_type, resolved_email)
            ON CONFLICT (id) DO UPDATE
              SET email = COALESCE(NULLIF(trim(public.profiles.email), ''), EXCLUDED.email);
          EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'Could not initialize profile for auth user %: %', NEW.id, SQLERRM;
          END;

          BEGIN
            INSERT INTO public.user_settings (user_id)
            VALUES (NEW.id)
            ON CONFLICT (user_id) DO NOTHING;
          EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'Could not initialize user_settings for auth user %: %', NEW.id, SQLERRM;
          END;

          BEGIN
            INSERT INTO public.user_privacy_settings (user_id)
            VALUES (NEW.id)
            ON CONFLICT (user_id) DO NOTHING;
          EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'Could not initialize user_privacy_settings for auth user %: %', NEW.id, SQLERRM;
          END;

          RETURN NEW;
        END;
        $fn$;
      `);
      await pool.query("NOTIFY pgrst, 'reload schema';").catch(() => {});
      return true;
    } catch (err) {
      console.error("[ensureAccountEmailUniquenessSchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();

  const ok = await ensureEmailUniquenessPromise;
  if (!ok) ensureEmailUniquenessPromise = null;
  return ok;
}
