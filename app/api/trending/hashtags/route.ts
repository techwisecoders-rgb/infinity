import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await createClient();
  
  const { searchParams } = new URL(request.url);
  const rawLimit = searchParams.get("limit");
  const parsedLimit = rawLimit && rawLimit !== "all" ? parseInt(rawLimit, 10) : NaN;
  const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 100000;
  const since = searchParams.get("since");

  const { data, error } = await supabase.rpc("get_trending_hashtags", {
    p_limit: limit,
    p_since: since,
  });

  if (error) return NextResponse.json({ success: false, error: { code: "DATABASE_ERROR", message: error.message } }, { status: 500 });

  return NextResponse.json({ success: true, data: data || [] });
}