import { NextResponse } from "next/server";
import { Client } from "pg";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/admin/admin-session";
import {
  ensureViewOnlyImagesSchema,
  isMissingViewOnlySchemaError,
} from "@/lib/supabase/ensure-view-only-images-schema";

let schemaEnsured = false;
async function ensureSchemaOnce() {
  if (schemaEnsured) return;
  const ok = await ensureViewOnlyImagesSchema();
  if (ok) schemaEnsured = true;
}

function isValidHttpUrl(val: unknown): val is string {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  return /^https?:\/\/.+/i.test(trimmed);
}

async function pgSelectViewOnlyImages(category: string) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return null;
  const client = new Client({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: false },
  });
  try {
    await client.connect();
    const res = await client.query(
      `SELECT id, category, image_url, file_url, created_at
       FROM public.view_only_images
       WHERE category = $1
       ORDER BY created_at DESC`,
      [category]
    );
    return res.rows;
  } finally {
    await client.end().catch(() => {});
  }
}

async function pgInsertViewOnlyImages(category: string, urls: string[], fileUrl: string | null) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return null;
  const client = new Client({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: false },
  });
  try {
    await client.connect();
    const inserted = [];
    for (const url of urls) {
      const res = await client.query(
        `INSERT INTO public.view_only_images (category, image_url, file_url)
         VALUES ($1, $2, $3)
         RETURNING id, category, image_url, file_url, created_at`,
        [category, url, fileUrl]
      );
      if (res.rows[0]) inserted.push(res.rows[0]);
    }
    return inserted;
  } finally {
    await client.end().catch(() => {});
  }
}

export async function GET(request: Request) {
  await ensureSchemaOnce();
  const url = new URL(request.url);
  const category = String(url.searchParams.get("category") ?? "library").trim().toLowerCase() || "library";

  const admin = createAdminClient();
  let { data, error } = await admin
    .from("view_only_images")
    .select("id, category, image_url, file_url, created_at")
    .eq("category", category)
    .order("created_at", { ascending: false });

  if (isMissingViewOnlySchemaError(error) && (await ensureViewOnlyImagesSchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data, error } = await admin
      .from("view_only_images")
      .select("id, category, image_url, file_url, created_at")
      .eq("category", category)
      .order("created_at", { ascending: false }));
  }

  if (error) {
    try {
      const rows = await pgSelectViewOnlyImages(category);
      if (rows) return NextResponse.json({ success: true, data: rows });
    } catch {}
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data: data || [] });
}

export async function POST(request: Request) {
  // Publishing library images is an admin-only operation.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const adminAuthed = await isAdminAuthenticated().catch(() => false);
  if (!adminAuthed && !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }
  await ensureSchemaOnce();
  const body = await request.json().catch(() => ({}));
  const category = String(body?.category ?? "library").trim().toLowerCase() || "library";

  const rawUrls: string[] = [];
  if (Array.isArray(body?.image_urls)) {
    for (const u of body.image_urls) {
      if (isValidHttpUrl(u)) rawUrls.push(u.trim());
    }
  } else if (isValidHttpUrl(body?.image_url)) {
    rawUrls.push(body.image_url.trim());
  }

  if (rawUrls.length === 0) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "At least one valid image URL is required" } },
      { status: 400 }
    );
  }

  const fileUrl = isValidHttpUrl(body?.file_url) ? body.file_url.trim() : null;
  const rowsToInsert = rawUrls.map((image_url) => ({ category, image_url, file_url: fileUrl }));
  const admin = createAdminClient();
  let { data, error } = await admin
    .from("view_only_images")
    .insert(rowsToInsert)
    .select("id, category, image_url, file_url, created_at");

  if (isMissingViewOnlySchemaError(error) && (await ensureViewOnlyImagesSchema())) {
    await new Promise((r) => setTimeout(r, 250));
    ({ data, error } = await admin
      .from("view_only_images")
      .insert(rowsToInsert)
      .select("id, category, image_url, file_url, created_at"));
  }

  if (error) {
    try {
      const rows = await pgInsertViewOnlyImages(category, rawUrls, fileUrl);
      if (rows && rows.length > 0) {
        return NextResponse.json({ success: true, data: rows });
      }
    } catch {}
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data: data || [] });
}
