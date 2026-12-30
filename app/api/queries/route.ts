import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { randomUUID } from "crypto";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUERY_KEY_PREFIX = "account_queries_";
const MAX_MESSAGES_PER_THREAD = 500;
const MAX_MESSAGE_LENGTH = 4000;

interface QueryMessage {
  id: string;
  sender: "user" | "team";
  sender_id: string;
  content: string;
  created_at: string;
}

interface QueryThreadRecord {
  user_id: string;
  username: string;
  display_name: string;
  account_type: string;
  updated_at: string;
  messages: QueryMessage[];
}

function getThreadKey(userId: string): string {
  return `${QUERY_KEY_PREFIX}${userId}`;
}

async function readThread(
  admin: ReturnType<typeof createAdminClient>,
  userId: string
): Promise<QueryThreadRecord> {
  const empty: QueryThreadRecord = {
    user_id: userId,
    username: "",
    display_name: "",
    account_type: "",
    updated_at: "",
    messages: [],
  };

  const { data, error } = await admin
    .from("platform_settings")
    .select("value")
    .eq("key", getThreadKey(userId))
    .maybeSingle();

  if (error || !data || !data.value) return empty;

  let parsed: any = data.value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return empty;
    }
  }

  if (Array.isArray(parsed)) {
    return { ...empty, messages: parsed };
  }

  if (parsed && typeof parsed === "object") {
    return {
      user_id: String(parsed.user_id || userId),
      username: String(parsed.username || ""),
      display_name: String(parsed.display_name || ""),
      account_type: String(parsed.account_type || ""),
      updated_at: String(parsed.updated_at || ""),
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
    };
  }

  return empty;
}

async function writeThread(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  thread: QueryThreadRecord
): Promise<void> {
  const now = new Date().toISOString();
  const payload: QueryThreadRecord = {
    ...thread,
    user_id: userId,
    updated_at: now,
    messages: thread.messages.slice(-MAX_MESSAGES_PER_THREAD),
  };

  const { error } = await admin.from("platform_settings").upsert(
    {
      key: getThreadKey(userId),
      value: payload,
      updated_at: now,
    },
    { onConflict: "key" }
  );

  if (error) {
    throw new Error(error.message || "Failed to save query message");
  }
}

async function resolveProfileMeta(
  admin: ReturnType<typeof createAdminClient>,
  userId: string,
  fallbackType = ""
) {
  const { data } = await admin
    .from("profiles")
    .select("username, display_name, account_type")
    .eq("id", userId)
    .maybeSingle();

  return {
    username: String(data?.username || "").trim(),
    display_name: String(data?.display_name || "").trim(),
    account_type: String(data?.account_type || fallbackType || "personal").trim(),
  };
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !UUID_RE.test(user.id)) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Please log in to view your queries." } },
      { status: 401 }
    );
  }

  try {
    const admin = createAdminClient();
    const thread = await readThread(admin, user.id);
    return NextResponse.json({
      success: true,
      data: {
        user_id: user.id,
        thread_key: getThreadKey(user.id),
        messages: thread.messages,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: "Could not load queries." } },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !UUID_RE.test(user.id)) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Please log in to send a query." } },
      { status: 401 }
    );
  }

  let body: { content?: string; account_type?: string } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid request body." } },
      { status: 400 }
    );
  }

  const content = String(body.content ?? "").trim();
  if (!content) {
    return NextResponse.json(
      { success: false, error: { code: "EMPTY_MESSAGE", message: "Please type your question or query." } },
      { status: 400 }
    );
  }
  if (content.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json(
      { success: false, error: { code: "TOO_LONG", message: "Message is too long (max 4000 characters)." } },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();
    const [existing, meta] = await Promise.all([
      readThread(admin, user.id),
      resolveProfileMeta(admin, user.id, String(body.account_type || "")),
    ]);

    const newMessage: QueryMessage = {
      id: randomUUID(),
      sender: "user",
      sender_id: user.id,
      content,
      created_at: new Date().toISOString(),
    };

    const updatedThread: QueryThreadRecord = {
      user_id: user.id,
      username: meta.username || existing.username,
      display_name: meta.display_name || existing.display_name,
      account_type: meta.account_type || existing.account_type,
      updated_at: newMessage.created_at,
      messages: [...existing.messages, newMessage],
    };

    await writeThread(admin, user.id, updatedThread);

    return NextResponse.json({
      success: true,
      data: newMessage,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: "Failed to save query." } },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !UUID_RE.test(user.id)) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Please log in first." } },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const messageId = String(searchParams.get("id") || "").trim();
  if (!messageId) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Missing message id." } },
      { status: 400 }
    );
  }

  try {
    const admin = createAdminClient();
    const existing = await readThread(admin, user.id);
    const filtered = existing.messages.filter((m) => !(m.id === messageId && m.sender_id === user.id));
    await writeThread(admin, user.id, { ...existing, messages: filtered });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: "Failed to delete query." } },
      { status: 500 }
    );
  }
}
