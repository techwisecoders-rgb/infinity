import { Client } from "pg";

let studentAccountTypeEnsuredPromise: Promise<boolean> | null = null;

export async function ensureStudentAccountTypeSchema(): Promise<boolean> {
  if (studentAccountTypeEnsuredPromise) return studentAccountTypeEnsuredPromise;

  studentAccountTypeEnsuredPromise = (async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return false;
    const client = new Client({
      connectionString: dbUrl,
      ssl: dbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
    });
    try {
      await client.connect();
      await client.query("ALTER TYPE public.account_type ADD VALUE IF NOT EXISTS 'student';");
      await client.query("NOTIFY pgrst, 'reload schema';").catch(() => {});
      return true;
    } catch (err) {
      console.error("[ensureStudentAccountTypeSchema] Failed:", err);
      return false;
    } finally {
      await client.end().catch(() => {});
    }
  })();

  const ok = await studentAccountTypeEnsuredPromise;
  if (!ok) studentAccountTypeEnsuredPromise = null;
  return ok;
}
