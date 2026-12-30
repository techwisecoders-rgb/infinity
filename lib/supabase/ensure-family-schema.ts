import { Pool } from "pg";

let familySchemaEnsuredPromise: Promise<boolean> | null = null;

export function isMissingFamilySchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    code === "42703" ||
    msg.includes("schema cache") ||
    msg.includes("does not exist")
  );
}

const FAMILY_SCHEMA_SQL = `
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
`;

export async function ensureFamilySchema(): Promise<boolean> {
  if (familySchemaEnsuredPromise) return familySchemaEnsuredPromise;

  familySchemaEnsuredPromise = (async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return false;
    const pool = new Pool({
      connectionString: dbUrl,
      ssl: { rejectUnauthorized: false },
    });
    try {
      await pool.query(FAMILY_SCHEMA_SQL);
      return true;
    } catch (err) {
      console.error("[ensureFamilySchema] Failed:", err);
      return false;
    } finally {
      await pool.end().catch(() => {});
    }
  })();

  const ok = await familySchemaEnsuredPromise;
  if (!ok) familySchemaEnsuredPromise = null;
  return ok;
}
