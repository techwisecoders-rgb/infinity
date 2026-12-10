import { Client } from "pg";
import { ensureStudentSchema } from "@/lib/supabase/ensure-student-schema";
import { ensureUsersProfileSchema } from "@/lib/supabase/ensure-users-profile-schema";

let backfillPromise: Promise<boolean> | null = null;

export async function ensureAllAccountProfilesBackfilled(): Promise<boolean> {
  if (backfillPromise) {
    return backfillPromise;
  }

  backfillPromise = (async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      return false;
    }

    await Promise.all([
      ensureStudentSchema().catch(() => false),
      ensureUsersProfileSchema().catch(() => false),
    ]);

    const client = new Client({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: false },
    });

    try {
      await client.connect();
      await client.query(`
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
      `);
      return true;
    } catch (err) {
      console.error("[ensureAllAccountProfilesBackfilled Error]", err);
      backfillPromise = null;
      return false;
    } finally {
      await client.end().catch(() => {});
    }
  })();

  return backfillPromise;
}
