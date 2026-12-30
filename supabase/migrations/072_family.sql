-- 072_family.sql
-- Stores the 5 Ideal Family star-vertex photos in a dedicated table.

CREATE TABLE IF NOT EXISTS public.family (
  slot_index SMALLINT PRIMARY KEY CHECK (slot_index BETWEEN 0 AND 4),
  photo_url TEXT NOT NULL DEFAULT '',
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.family (slot_index, photo_url)
VALUES (0, ''), (1, ''), (2, ''), (3, ''), (4, '')
ON CONFLICT (slot_index) DO NOTHING;

ALTER TABLE public.family ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "family_public_read" ON public.family;
CREATE POLICY "family_public_read"
  ON public.family
  FOR SELECT
  USING (true);
