import { Pool } from "pg";

let servicePostSchemaPromise: Promise<boolean> | null = null;

export function isMissingServicePostSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42703" ||
    msg.includes("service_initial_price") ||
    msg.includes("service_final_price") ||
    msg.includes("service_initial_min_price") ||
    msg.includes("service_initial_max_price") ||
    msg.includes("service_final_min_price") ||
    msg.includes("service_final_max_price") ||
    msg.includes("service_category") ||
    msg.includes("service_rating") ||
    msg.includes("schema cache")
  );
}

const SERVICE_POST_SCHEMA_SQL = `
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS service_initial_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_final_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_initial_min_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_initial_max_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_final_min_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_final_max_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_category TEXT,
  ADD COLUMN IF NOT EXISTS service_rating NUMERIC(3, 1);
NOTIFY pgrst, 'reload schema';
`;

export async function ensureServicePostSchema(): Promise<boolean> {
  if (servicePostSchemaPromise) return servicePostSchemaPromise;
  servicePostSchemaPromise = (async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return false;
    const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
    try {
      await pool.query(SERVICE_POST_SCHEMA_SQL);
      return true;
    } catch (err) {
      console.error("[ensureServicePostSchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();
  const ok = await servicePostSchemaPromise;
  if (!ok) servicePostSchemaPromise = null;
  return ok;
}
