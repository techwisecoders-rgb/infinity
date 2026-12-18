import { Pool } from "pg";

let profilePrivacySchemaPromise: Promise<boolean> | null = null;

export function isMissingProfilePrivacySchemaError(
  err: { code?: string; message?: string } | null | undefined
): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42703" ||
    msg.includes("hidden_stats") ||
    msg.includes("schema cache")
  );
}

const PROFILE_PRIVACY_SCHEMA_SQL = `
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS hidden_stats JSONB DEFAULT '[]'::jsonb;
`;

export async function ensureProfilePrivacySchema(): Promise<boolean> {
  if (profilePrivacySchemaPromise) return profilePrivacySchemaPromise;

  profilePrivacySchemaPromise = (async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return false;
    const pool = new Pool({
      connectionString: dbUrl,
      ssl: { rejectUnauthorized: false },
    });
    try {
      await pool.query(PROFILE_PRIVACY_SCHEMA_SQL);
      return true;
    } catch (err) {
      console.error("[ensureProfilePrivacySchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();

  const ok = await profilePrivacySchemaPromise;
  if (!ok) profilePrivacySchemaPromise = null;
  return ok;
}
