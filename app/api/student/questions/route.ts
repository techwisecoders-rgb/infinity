import { NextResponse } from "next/server";
import { Client } from "pg";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ensureStudentQaSchema,
  isMissingStudentQaSchemaError,
} from "@/lib/supabase/ensure-student-qa-schema";

let qaSchemaEnsured = false;
async function ensureQaSchemaOnce() {
  if (qaSchemaEnsured) return;
  const ok = await ensureStudentQaSchema();
  if (ok) qaSchemaEnsured = true;
}

function isValidUuid(val: unknown): val is string {
  return typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}

async function pgFetchQuestionsWithAnswers() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return null;
  const client = new Client({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: false },
  });
  try {
    await client.connect();
    const qRes = await client.query(
      `SELECT id, author_id, author_name, author_username, author_avatar, question_text, created_at
       FROM public.student_questions
       ORDER BY created_at DESC`
    );
    const aRes = await client.query(
      `SELECT id, question_id, author_id, author_name, author_username, author_avatar, answer_text, created_at
       FROM public.student_question_answers
       ORDER BY created_at ASC`
    );
    const answersByQ: Record<string, any[]> = {};
    for (const a of aRes.rows) {
      if (!answersByQ[a.question_id]) answersByQ[a.question_id] = [];
      answersByQ[a.question_id].push(a);
    }
    return qRes.rows.map((q) => ({ ...q, answers: answersByQ[q.id] || [] }));
  } finally {
    await client.end().catch(() => {});
  }
}

export async function GET() {
  await ensureQaSchemaOnce();
  const admin = createAdminClient();

  let { data: questions, error: qErr } = await admin
    .from("student_questions")
    .select("*")
    .order("created_at", { ascending: false });

  if (isMissingStudentQaSchemaError(qErr) && (await ensureStudentQaSchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data: questions, error: qErr } = await admin
      .from("student_questions")
      .select("*")
      .order("created_at", { ascending: false }));
  }

  if (qErr) {
    try {
      const pgRows = await pgFetchQuestionsWithAnswers();
      if (pgRows) return NextResponse.json({ success: true, data: pgRows });
    } catch {}
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: qErr.message } },
      { status: 500 }
    );
  }

  const { data: answers } = await admin
    .from("student_question_answers")
    .select("*")
    .order("created_at", { ascending: true });

  const answersByQ: Record<string, any[]> = {};
  for (const a of answers || []) {
    if (!answersByQ[a.question_id]) answersByQ[a.question_id] = [];
    answersByQ[a.question_id].push(a);
  }

  const merged = (questions || []).map((q) => ({
    ...q,
    answers: answersByQ[q.id] || [],
  }));

  return NextResponse.json({ success: true, data: merged });
}

export async function POST(request: Request) {
  await ensureQaSchemaOnce();
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const targetAuthorId = isValidUuid(body?.author_id) ? body.author_id.trim() : user.id;

  const admin = createAdminClient();
  const [{ data: prof }, { data: studProf }] = await Promise.all([
    admin
      .from("profiles")
      .select("display_name, username, avatar_url")
      .eq("id", targetAuthorId)
      .maybeSingle(),
    admin
      .from("student_profiles")
      .select("name, profile_image")
      .eq("user_id", targetAuthorId)
      .maybeSingle(),
  ]);

  const authorName =
    String(studProf?.name || prof?.display_name || prof?.username || "NAME OF THE STUDENT").trim();
  const rawUser = String(prof?.username || "student").replace(/^(?:♾️|♾|∞|@)+/u, "");
  const authorUsername = "@" + rawUser;
  const authorAvatar = studProf?.profile_image || prof?.avatar_url || null;

  // Case 1: Posting an Answer to an existing Question
  if (isValidUuid(body?.question_id)) {
    const answerText = String(body?.answer_text ?? "").trim();
    if (!answerText) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: "Answer text is required" } },
        { status: 400 }
      );
    }

    const row = {
      question_id: body.question_id.trim(),
      author_id: targetAuthorId,
      author_name: authorName,
      author_username: authorUsername,
      author_avatar: authorAvatar,
      answer_text: answerText,
    };

    let { data, error } = await admin
      .from("student_question_answers")
      .insert(row)
      .select("*")
      .single();

    if (isMissingStudentQaSchemaError(error) && (await ensureStudentQaSchema())) {
      await new Promise((r) => setTimeout(r, 250));
      ({ data, error } = await admin
        .from("student_question_answers")
        .insert(row)
        .select("*")
        .single());
    }

    if (error) {
      return NextResponse.json(
        { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, data });
  }

  // Case 2: Posting a new Question
  const questionText = String(body?.question_text ?? "").trim();
  if (!questionText) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Question text is required" } },
      { status: 400 }
    );
  }

  const qRow = {
    author_id: targetAuthorId,
    author_name: authorName,
    author_username: authorUsername,
    author_avatar: authorAvatar,
    question_text: questionText,
  };

  let { data, error } = await admin
    .from("student_questions")
    .insert(qRow)
    .select("*")
    .single();

  if (isMissingStudentQaSchemaError(error) && (await ensureStudentQaSchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data, error } = await admin
      .from("student_questions")
      .insert(qRow)
      .select("*")
      .single());
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data: { ...data, answers: [] } });
}
