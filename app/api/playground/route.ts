import { NextResponse } from "next/server";
import { Client } from "pg";
import { v4 as uuidv4 } from "uuid";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ensurePlaygroundSchema,
  isMissingPlaygroundSchemaError,
} from "@/lib/supabase/ensure-playground-schema";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const GAME_LABELS: Record<string, string> = {
  cricket: "Cricket",
  kabaddi: "Kabaddi",
  chess: "Chess",
  carrom: "Carrom",
  kho_kho: "Kho Kho",
  volleyball: "Volleyball",
  football: "Football",
};

let schemaEnsured = false;
async function ensureSchemaOnce() {
  if (schemaEnsured) return;
  const ok = await ensurePlaygroundSchema();
  if (ok) schemaEnsured = true;
}

async function pgSelectPlaygroundTeams() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return null;
  const client = new Client({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: false },
  });
  try {
    await client.connect();
    const res = await client.query(
      `SELECT id, creator_id, account_type, game, team_name, required_members, description, tagged_members, post_id, created_at
       FROM public.playground_teams
       ORDER BY created_at DESC
       LIMIT 100`
    );
    return res.rows;
  } finally {
    await client.end().catch(() => {});
  }
}

async function pgInsertPlaygroundTeam(row: {
  id: string;
  creator_id: string | null;
  account_type: string | null;
  game: string;
  team_name: string;
  required_members: number;
  description: string | null;
  tagged_members: unknown[];
  post_id: string | null;
}) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return null;
  const client = new Client({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: false },
  });
  try {
    await client.connect();
    const res = await client.query(
      `INSERT INTO public.playground_teams
         (id, creator_id, account_type, game, team_name, required_members, description, tagged_members, post_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
       RETURNING id, creator_id, account_type, game, team_name, required_members, description, tagged_members, post_id, created_at`,
      [
        row.id,
        row.creator_id,
        row.account_type,
        row.game,
        row.team_name,
        row.required_members,
        row.description,
        JSON.stringify(row.tagged_members || []),
        row.post_id,
      ]
    );
    return res.rows[0] || null;
  } finally {
    await client.end().catch(() => {});
  }
}

export async function GET() {
  await ensureSchemaOnce();
  const admin = createAdminClient();
  let { data, error } = await admin
    .from("playground_teams")
    .select("id, creator_id, account_type, game, team_name, required_members, description, tagged_members, post_id, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (isMissingPlaygroundSchemaError(error) && (await ensurePlaygroundSchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data, error } = await admin
      .from("playground_teams")
      .select("id, creator_id, account_type, game, team_name, required_members, description, tagged_members, post_id, created_at")
      .order("created_at", { ascending: false })
      .limit(100));
  }

  let teams: any[] = Array.isArray(data) ? data : [];
  if (error) {
    try {
      const rows = await pgSelectPlaygroundTeams();
      if (rows) {
        teams = rows;
        error = null;
      }
    } catch {}
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  const creatorIds = Array.from(
    new Set(
      teams
        .map((t) => (typeof t?.creator_id === "string" ? t.creator_id.trim() : ""))
        .filter((id) => UUID_RE.test(id))
    )
  );
  const creatorMap = new Map<string, { username: string; display_name: string }>();
  if (creatorIds.length > 0) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, username, display_name")
      .in("id", creatorIds);
    if (Array.isArray(profiles)) {
      for (const p of profiles) {
        if (p?.id) {
          creatorMap.set(String(p.id), {
            username: String(p.username || "").replace(/^(?:♾️|♾|∞|@)+/u, ""),
            display_name: String(p.display_name || ""),
          });
        }
      }
    }
  }

  const enriched = teams.map((t) => {
    const c = t?.creator_id ? creatorMap.get(String(t.creator_id)) : undefined;
    return {
      ...t,
      creator_username: c?.username || "",
      creator_display_name: c?.display_name || "",
    };
  });

  return NextResponse.json({ success: true, data: enriched });
}

export async function POST(request: Request) {
  await ensureSchemaOnce();

  const supabase = await createClient();
  const [authRes, body] = await Promise.all([
    supabase.auth.getUser().catch(() => ({ data: { user: null } })),
    request.json().catch(() => ({})),
  ]);
  const authUser = authRes?.data?.user || null;

  if (!authUser) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const game = String(body?.game || "cricket").trim().toLowerCase() || "cricket";
  const teamName = String(body?.team_name || "").trim();
  const requiredMembersRaw = Number(body?.required_members);
  const requiredMembers = Number.isFinite(requiredMembersRaw) && requiredMembersRaw >= 1
    ? Math.floor(requiredMembersRaw)
    : 1;
  const description = typeof body?.description === "string" && body.description.trim()
    ? body.description.trim()
    : null;
  const rawTagged = Array.isArray(body?.tagged_members) ? body.tagged_members : [];
  const taggedMembers = rawTagged
    .filter((m: any) => m && (m.id || m.username || m.displayName))
    .map((m: any) => ({
      id: String(m.id || ""),
      username: String(m.username || "").replace(/^@+/, ""),
      displayName: String(m.displayName || m.display_name || ""),
    }));

  if (!teamName) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Team Name is required" } },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  // Teams are always created by the authenticated session user.
  const candidateCreatorId = authUser.id;

  let verifiedCreatorId: string | null = null;
  let verifiedAccountType: string | null =
    typeof body?.account_type === "string" && body.account_type.trim()
      ? body.account_type.trim().toLowerCase()
      : null;

  if (candidateCreatorId) {
    const { data: prof } = await admin
      .from("profiles")
      .select("id, account_type")
      .eq("id", candidateCreatorId)
      .maybeSingle();
    if (prof?.id) {
      verifiedCreatorId = String(prof.id);
      if (!verifiedAccountType && prof.account_type) {
        verifiedAccountType = String(prof.account_type).toLowerCase();
      }
    }
  }

  // Also create a public feed post when we have a valid creator profile
  let createdPostId: string | null = null;
  if (verifiedCreatorId) {
    const gameLabel = GAME_LABELS[game] || game;
    const taggedLine = taggedMembers
      .map((m: any) => (m.username ? `@${m.username}` : m.displayName))
      .filter(Boolean)
      .join(", ");
    const postContent = `⚡ ${gameLabel} Team: ${teamName}\nRequired Team Members: ${requiredMembers}${description ? `\n${description}` : ""}${taggedLine ? `\nTagged Members: ${taggedLine}` : ""}`;
    const postId = uuidv4();
    const { data: postRow } = await admin
      .from("posts")
      .insert({
        id: postId,
        author_id: verifiedCreatorId,
        type: "text",
        types: ["text"],
        content: postContent,
        visibility: "public",
      })
      .select("id")
      .maybeSingle();
    if (postRow?.id) {
      createdPostId = String(postRow.id);
    }
  }

  const teamId = uuidv4();
  const insertPayload = {
    id: teamId,
    creator_id: verifiedCreatorId,
    account_type: verifiedAccountType,
    game,
    team_name: teamName,
    required_members: requiredMembers,
    description,
    tagged_members: taggedMembers,
    post_id: createdPostId,
  };

  let { data, error } = await admin
    .from("playground_teams")
    .insert(insertPayload)
    .select("id, creator_id, account_type, game, team_name, required_members, description, tagged_members, post_id, created_at")
    .single();

  if (isMissingPlaygroundSchemaError(error) && (await ensurePlaygroundSchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data, error } = await admin
      .from("playground_teams")
      .insert(insertPayload)
      .select("id, creator_id, account_type, game, team_name, required_members, description, tagged_members, post_id, created_at")
      .single());
  }

  if (error) {
    try {
      const pgRow = await pgInsertPlaygroundTeam(insertPayload);
      if (pgRow) {
        return NextResponse.json({ success: true, data: pgRow });
      }
    } catch {}
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data });
}
