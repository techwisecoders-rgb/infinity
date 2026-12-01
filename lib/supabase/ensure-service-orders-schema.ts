import { Client } from "pg";

let ensureServiceOrdersPromise: Promise<boolean> | null = null;

export function isMissingServiceOrdersError(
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

export async function ensureServiceOrdersSchema(): Promise<boolean> {
  if (ensureServiceOrdersPromise) {
    return ensureServiceOrdersPromise;
  }

  ensureServiceOrdersPromise = (async () => {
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
        CREATE TABLE IF NOT EXISTS public.service_orders (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          buyer_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          customer_name TEXT NOT NULL,
          customer_username TEXT NOT NULL DEFAULT '',
          delivery_address TEXT NOT NULL,
          phone_number TEXT NOT NULL,
          payment_method TEXT NOT NULL DEFAULT 'FEES AFTER SERVICE DONE',
          items JSONB NOT NULL DEFAULT '[]'::jsonb,
          total_items INTEGER NOT NULL DEFAULT 1,
          total_amount NUMERIC DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_service_orders_created_at
          ON public.service_orders(created_at DESC);

        ALTER TABLE public.service_orders ENABLE ROW LEVEL SECURITY;

        DROP POLICY IF EXISTS "service_orders_public_read" ON public.service_orders;
        CREATE POLICY "service_orders_public_read"
          ON public.service_orders
          FOR SELECT
          USING (true);

        DROP POLICY IF EXISTS "service_orders_insert" ON public.service_orders;
        CREATE POLICY "service_orders_insert"
          ON public.service_orders
          FOR INSERT
          WITH CHECK (true);
      `);
      await client.query(`NOTIFY pgrst, 'reload schema';`);
      return true;
    } catch {
      return false;
    } finally {
      await client.end().catch(() => {});
      ensureServiceOrdersPromise = null;
    }
  })();

  return ensureServiceOrdersPromise;
}
