import { Pool } from "pg";

let productPostSchemaPromise: Promise<boolean> | null = null;

export function isMissingProductPostSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42703" ||
    msg.includes("product_initial_price") ||
    msg.includes("product_final_price") ||
    msg.includes("product_offer_percentage") ||
    msg.includes("product_category") ||
    msg.includes("product_rating") ||
    msg.includes("schema cache")
  );
}

const PRODUCT_POST_SCHEMA_SQL = `
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS product_initial_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS product_final_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS product_offer_percentage NUMERIC(5, 2),
  ADD COLUMN IF NOT EXISTS product_category TEXT,
  ADD COLUMN IF NOT EXISTS product_rating NUMERIC(3, 1);
NOTIFY pgrst, 'reload schema';
`;

export async function ensureProductPostSchema(): Promise<boolean> {
  if (productPostSchemaPromise) return productPostSchemaPromise;
  productPostSchemaPromise = (async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return false;
    const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
    try {
      await pool.query(PRODUCT_POST_SCHEMA_SQL);
      return true;
    } catch (err) {
      console.error("[ensureProductPostSchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();
  const ok = await productPostSchemaPromise;
  if (!ok) productPostSchemaPromise = null;
  return ok;
}
