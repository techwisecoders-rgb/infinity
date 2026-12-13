import { Client } from "pg";

let ensureUsersProfilePromise: Promise<boolean> | null = null;

export async function ensureUsersProfileSchema(): Promise<boolean> {
  if (ensureUsersProfilePromise) {
    return ensureUsersProfilePromise;
  }

  ensureUsersProfilePromise = (async () => {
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

        ALTER TABLE public.users_profile ENABLE ROW LEVEL SECURITY;

        DROP POLICY IF EXISTS "users_profile_public_read" ON public.users_profile;
        CREATE POLICY "users_profile_public_read"
          ON public.users_profile FOR SELECT USING (true);

        DROP POLICY IF EXISTS "users_profile_owner_insert" ON public.users_profile;
        CREATE POLICY "users_profile_owner_insert"
          ON public.users_profile FOR INSERT WITH CHECK (auth.uid() = user_id);

        DROP POLICY IF EXISTS "users_profile_owner_update" ON public.users_profile;
        CREATE POLICY "users_profile_owner_update"
          ON public.users_profile FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

        NOTIFY pgrst, 'reload schema';
      `);
      return true;
    } catch (err) {
      console.error("[ensureUsersProfileSchema Error]", err);
      return false;
    } finally {
      await client.end().catch(() => {});
    }
  })();

  const ok = await ensureUsersProfilePromise;
  if (!ok) ensureUsersProfilePromise = null;
  return ok;
}
