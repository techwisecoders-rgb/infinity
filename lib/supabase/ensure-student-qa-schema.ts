import { Client } from "pg";

let ensureStudentQaSchemaPromise: Promise<boolean> | null = null;

export function isMissingStudentQaSchemaError(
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

export async function ensureStudentQaSchema(): Promise<boolean> {
  if (ensureStudentQaSchemaPromise) {
    return ensureStudentQaSchemaPromise;
  }

  ensureStudentQaSchemaPromise = (async () => {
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
        CREATE TABLE IF NOT EXISTS public.student_questions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          author_name TEXT,
          author_username TEXT,
          author_avatar TEXT,
          question_text TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS public.student_question_answers (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          question_id UUID NOT NULL REFERENCES public.student_questions(id) ON DELETE CASCADE,
          author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
          author_name TEXT,
          author_username TEXT,
          author_avatar TEXT,
          answer_text TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_student_questions_created
          ON public.student_questions(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_student_question_answers_qid
          ON public.student_question_answers(question_id, created_at ASC);

        ALTER TABLE public.student_questions ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.student_question_answers ENABLE ROW LEVEL SECURITY;

        DROP POLICY IF EXISTS "student_questions_public_read" ON public.student_questions;
        CREATE POLICY "student_questions_public_read"
          ON public.student_questions FOR SELECT USING (true);

        DROP POLICY IF EXISTS "student_questions_auth_insert" ON public.student_questions;
        CREATE POLICY "student_questions_auth_insert"
          ON public.student_questions FOR INSERT WITH CHECK (auth.uid() = author_id);

        DROP POLICY IF EXISTS "student_question_answers_public_read" ON public.student_question_answers;
        CREATE POLICY "student_question_answers_public_read"
          ON public.student_question_answers FOR SELECT USING (true);

        DROP POLICY IF EXISTS "student_question_answers_auth_insert" ON public.student_question_answers;
        CREATE POLICY "student_question_answers_auth_insert"
          ON public.student_question_answers FOR INSERT WITH CHECK (auth.uid() = author_id);

        NOTIFY pgrst, 'reload schema';
      `);
      return true;
    } catch (err) {
      console.error("[ensureStudentQaSchema Error]", err);
      ensureStudentQaSchemaPromise = null;
      return false;
    } finally {
      await client.end().catch(() => {});
    }
  })();

  return ensureStudentQaSchemaPromise;
}
