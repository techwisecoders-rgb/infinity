import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/admin-session";
import { getAdminSupabase } from "@/lib/admin/supabase-admin";

export const runtime = "nodejs";

type TableMeta = {
  pk: string;
  orderBy: string;
};

const TABLE_CONFIG: Record<string, TableMeta> = {
  posts: { pk: "id", orderBy: "created_at" },
  comments: { pk: "id", orderBy: "created_at" },
  business_profiles: { pk: "user_id", orderBy: "updated_at" },
  business_catalog_items: { pk: "id", orderBy: "created_at" },
  worker_profiles: { pk: "user_id", orderBy: "updated_at" },
  networks: { pk: "id", orderBy: "created_at" },
  teams: { pk: "id", orderBy: "created_at" },
  product_orders: { pk: "id", orderBy: "created_at" },
  service_orders: { pk: "id", orderBy: "created_at" },
  direct_messages: { pk: "id", orderBy: "created_at" },
  myself_items: { pk: "id", orderBy: "created_at" },
  reported_content: { pk: "id", orderBy: "created_at" },
  platform_settings: { pk: "key", orderBy: "updated_at" },
};

export async function GET(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const table = searchParams.get("table") || "";
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const meta = TABLE_CONFIG[table];

  if (!meta) {
    return NextResponse.json({ error: "Invalid table" }, { status: 400 });
  }

  const supabase = getAdminSupabase();
  const { data, error } = await supabase
    .from(table)
    .select("*")
    .order(meta.orderBy, { ascending: false })
    .limit(300);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (data || []).filter((row) => {
    if (!q) return true;
    return JSON.stringify(row).toLowerCase().includes(q);
  });

  return NextResponse.json({ rows, pk: meta.pk });
}

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const table = String(body.table || "");
    const record = body.record;
    const meta = TABLE_CONFIG[table];

    if (!meta || !record || typeof record !== "object") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from(table)
      .insert(record)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ row: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create record" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const table = String(body.table || "");
    const id = String(body.id || "");
    const updates = body.updates;
    const meta = TABLE_CONFIG[table];

    if (!meta || !id || !updates || typeof updates !== "object") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const cleanUpdates: Record<string, unknown> = { ...updates };
    delete cleanUpdates[meta.pk];
    delete cleanUpdates.created_at;
    delete cleanUpdates.updated_at;
    delete cleanUpdates.search_vector;

    const supabase = getAdminSupabase();
    const { data, error } = await supabase
      .from(table)
      .update(cleanUpdates)
      .eq(meta.pk, id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ row: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update record" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const table = searchParams.get("table") || "";
  const id = searchParams.get("id") || "";
  const meta = TABLE_CONFIG[table];

  if (!meta || !id) {
    return NextResponse.json(
      { error: "Invalid table or primary key" },
      { status: 400 }
    );
  }

  const supabase = getAdminSupabase();
  const { error } = await supabase.from(table).delete().eq(meta.pk, id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
