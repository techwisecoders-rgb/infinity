import { Pool } from "pg";

let governmentAccountTypeEnsuredPromise: Promise<boolean> | null = null;

export async function ensureGovernmentAccountTypeSchema(): Promise<boolean> {
  if (governmentAccountTypeEnsuredPromise) return governmentAccountTypeEnsuredPromise;

  governmentAccountTypeEnsuredPromise = (async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return false;
    const pool = new Pool({
      connectionString: dbUrl,
      ssl: dbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
      connectionTimeoutMillis: 8000,
      query_timeout: 15000,
      idleTimeoutMillis: 5000,
    });
    try {
      await pool.query("ALTER TYPE public.account_type ADD VALUE IF NOT EXISTS 'government';");
      await pool.query("ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS government_designation text;");
      await pool.query("NOTIFY pgrst, 'reload schema';").catch(() => {});
      return true;
    } catch (err) {
      console.error("[ensureGovernmentAccountTypeSchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();

  const ok = await governmentAccountTypeEnsuredPromise;
  if (!ok) governmentAccountTypeEnsuredPromise = null;
  return ok;
}
