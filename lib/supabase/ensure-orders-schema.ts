import { Client } from "pg";

let ensureOrdersPromise: Promise<boolean> | null = null;

export function isMissingOrdersError(
  error: { message?: string; code?: string } | null | undefined
): boolean {
  if (!error) return false;
  const msg = String(error.message ?? "");
  const code = String(error.code ?? "");
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    code === "42703" ||
    msg.includes("schema cache") ||
    msg.includes("does not exist") ||
    msg.includes("Could not find the table")
  );
}

export async function ensureOrdersSchema(): Promise<boolean> {
  if (ensureOrdersPromise) {
    return ensureOrdersPromise;
  }

  ensureOrdersPromise = (async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      return false;
    }

    const client = new Client({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: false },
    });

    try {
      await client.connect();
      await client.query(`
        CREATE TABLE IF NOT EXISTS public.product_orders (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          buyer_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          customer_name TEXT NOT NULL,
          delivery_address TEXT NOT NULL,
          phone_number TEXT NOT NULL,
          payment_method TEXT NOT NULL DEFAULT 'CASH ON DELIVERY',
          items JSONB NOT NULL DEFAULT '[]'::jsonb,
          total_items INTEGER NOT NULL DEFAULT 1,
          total_amount NUMERIC DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_product_orders_created_at
          ON public.product_orders(created_at DESC);

        ALTER TABLE public.product_orders ENABLE ROW LEVEL SECURITY;

        DROP POLICY IF EXISTS "product_orders_public_read" ON public.product_orders;
        CREATE POLICY "product_orders_public_read"
          ON public.product_orders
          FOR SELECT
          USING (true);

        DROP POLICY IF EXISTS "product_orders_insert" ON public.product_orders;
        CREATE POLICY "product_orders_insert"
          ON public.product_orders
          FOR INSERT
          WITH CHECK (true);

      `);
      await client.query(`NOTIFY pgrst, 'reload schema';`);
      return true;
    } catch {
      return false;
    } finally {
      await client.end().catch(() => {});
      ensureOrdersPromise = null;
    }
  })();

  return ensureOrdersPromise;
}
