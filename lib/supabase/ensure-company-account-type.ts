import { Pool } from "pg";

let companyAccountTypeEnsuredPromise: Promise<boolean> | null = null;

export async function ensureCompanyAccountTypeSchema(): Promise<boolean> {
  if (companyAccountTypeEnsuredPromise) return companyAccountTypeEnsuredPromise;

  companyAccountTypeEnsuredPromise = (async () => {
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
      await pool.query("ALTER TYPE public.account_type ADD VALUE IF NOT EXISTS 'company';");
      await pool.query("NOTIFY pgrst, 'reload schema';").catch(() => {});
      return true;
    } catch (err) {
      console.error("[ensureCompanyAccountTypeSchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();

  const ok = await companyAccountTypeEnsuredPromise;
  if (!ok) companyAccountTypeEnsuredPromise = null;
  return ok;
}
