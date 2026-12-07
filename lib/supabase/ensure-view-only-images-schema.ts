import { Client } from "pg";

let ensureViewOnlySchemaPromise: Promise<boolean> | null = null;

export function isMissingViewOnlySchemaError(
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

export async function ensureViewOnlyImagesSchema(): Promise<boolean> {
  if (ensureViewOnlySchemaPromise) {
    return ensureViewOnlySchemaPromise;
  }

  ensureViewOnlySchemaPromise = (async () => {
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
        CREATE TABLE IF NOT EXISTS public.view_only_images (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          category TEXT NOT NULL DEFAULT 'library',
          image_url TEXT NOT NULL,
          file_url TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        ALTER TABLE public.view_only_images
          ADD COLUMN IF NOT EXISTS file_url TEXT;

        CREATE INDEX IF NOT EXISTS idx_view_only_images_category_created
          ON public.view_only_images(category, created_at DESC);

        ALTER TABLE public.view_only_images ENABLE ROW LEVEL SECURITY;

        DROP POLICY IF EXISTS "view_only_images_public_read" ON public.view_only_images;
        CREATE POLICY "view_only_images_public_read"
          ON public.view_only_images
          FOR SELECT
          USING (true);

        DROP POLICY IF EXISTS "view_only_images_public_insert" ON public.view_only_images;
        CREATE POLICY "view_only_images_public_insert"
          ON public.view_only_images
          FOR INSERT
          WITH CHECK (true);

        NOTIFY pgrst, 'reload schema';
      `);
      return true;
    } catch (err) {
      console.error("[ensureViewOnlyImagesSchema Error]", err);
      ensureViewOnlySchemaPromise = null;
      return false;
    } finally {
      await client.end().catch(() => {});
    }
  })();

  return ensureViewOnlySchemaPromise;
}
