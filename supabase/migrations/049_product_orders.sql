-- 049_product_orders.sql
-- Create product_orders table for Cash on Delivery orders placed from the Products page.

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
