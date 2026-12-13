import { Pool } from "pg";

let studentAccountTypeEnsuredPromise: Promise<boolean> | null = null;

export async function ensureStudentAccountTypeSchema(): Promise<boolean> {
  if (studentAccountTypeEnsuredPromise) return studentAccountTypeEnsuredPromise;

  studentAccountTypeEnsuredPromise = (async () => {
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
      await pool.query("ALTER TYPE public.account_type ADD VALUE IF NOT EXISTS 'student';");
      await pool.query("NOTIFY pgrst, 'reload schema';").catch(() => {});
      return true;
    } catch (err) {
      console.error("[ensureStudentAccountTypeSchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();

  const ok = await studentAccountTypeEnsuredPromise;
  if (!ok) studentAccountTypeEnsuredPromise = null;
  return ok;
}
