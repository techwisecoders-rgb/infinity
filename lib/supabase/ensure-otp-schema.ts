import { Pool } from "pg";

let ensureOtpSchemaPromise: Promise<boolean> | null = null;

export async function ensureOtpCodesSchema(): Promise<boolean> {
  if (ensureOtpSchemaPromise) return ensureOtpSchemaPromise;

  ensureOtpSchemaPromise = (async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return false;

    const pool = new Pool({
      connectionString: dbUrl,
      ssl: dbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
      // Bound the wait: an unreachable/blackholed DB host must fail fast instead of
      // hanging OTP send/verify forever (this promise is cached module-wide).
      connectionTimeoutMillis: 8000,
      query_timeout: 15000,
      idleTimeoutMillis: 5000,
    });

    try {
      await pool.query(`
        CREATE EXTENSION IF NOT EXISTS "pgcrypto";

        CREATE TABLE IF NOT EXISTS public.otp_codes (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          email TEXT NOT NULL,
          code_hash TEXT NOT NULL,
          purpose TEXT NOT NULL CHECK (purpose IN ('register', 'login')),
          attempts INTEGER NOT NULL DEFAULT 0,
          expires_at TIMESTAMPTZ NOT NULL,
          consumed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_otp_codes_email_purpose_created
          ON public.otp_codes (lower(email), purpose, created_at DESC);

        ALTER TABLE public.otp_codes ENABLE ROW LEVEL SECURITY;

        REVOKE ALL ON TABLE public.otp_codes FROM PUBLIC, anon, authenticated;
        GRANT ALL ON TABLE public.otp_codes TO service_role;
      `);
      await pool.query("NOTIFY pgrst, 'reload schema';").catch(() => {});
      return true;
    } catch (err) {
      console.error("[ensureOtpCodesSchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();

  const ok = await ensureOtpSchemaPromise;
  if (!ok) ensureOtpSchemaPromise = null;
  return ok;
}
