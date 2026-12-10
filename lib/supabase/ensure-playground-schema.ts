import { Client } from "pg";

let ensurePlaygroundSchemaPromise: Promise<boolean> | null = null;

export function isMissingPlaygroundSchemaError(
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

export async function ensurePlaygroundSchema(): Promise<boolean> {
  if (ensurePlaygroundSchemaPromise) {
    return ensurePlaygroundSchemaPromise;
  }

  ensurePlaygroundSchemaPromise = (async () => {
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
        CREATE TABLE IF NOT EXISTS public.playground_teams (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          creator_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
          account_type TEXT,
          game TEXT NOT NULL,
          team_name TEXT NOT NULL,
          required_members INTEGER NOT NULL DEFAULT 1,
          description TEXT,
          tagged_members JSONB NOT NULL DEFAULT '[]'::jsonb,
          post_id UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_playground_teams_created_at
          ON public.playground_teams(created_at DESC);

        CREATE INDEX IF NOT EXISTS idx_playground_teams_creator_id
          ON public.playground_teams(creator_id);

        ALTER TABLE public.playground_teams ENABLE ROW LEVEL SECURITY;

        DROP POLICY IF EXISTS "playground_teams_public_read" ON public.playground_teams;
        CREATE POLICY "playground_teams_public_read"
          ON public.playground_teams
          FOR SELECT
          USING (true);

        DROP POLICY IF EXISTS "playground_teams_public_insert" ON public.playground_teams;
        CREATE POLICY "playground_teams_public_insert"
          ON public.playground_teams
          FOR INSERT
          WITH CHECK (true);

        NOTIFY pgrst, 'reload schema';
      `);
      return true;
    } catch (err) {
      console.error("[ensurePlaygroundSchema Error]", err);
      ensurePlaygroundSchemaPromise = null;
      return false;
    } finally {
      await client.end().catch(() => {});
    }
  })();

  return ensurePlaygroundSchemaPromise;
}
