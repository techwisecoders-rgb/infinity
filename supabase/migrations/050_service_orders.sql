-- 050_service_orders.sql
-- Create service_orders table for Fees After Service Done bookings from the Services page.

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
