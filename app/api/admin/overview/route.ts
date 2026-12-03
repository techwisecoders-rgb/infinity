import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/admin-session";
import { getAdminSupabase } from "@/lib/admin/supabase-admin";

export const runtime = "nodejs";

async function countRows(table: string): Promise<number> {
  const supabase = getAdminSupabase();
  const { count, error } = await supabase
    .from(table)
    .select("*", { count: "exact", head: true });
  if (error) return 0;
  return count ?? 0;
}

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [
      users,
      businesses,
      catalogItems,
      workers,
      posts,
      comments,
      networks,
      teams,
      productOrders,
      serviceOrders,
      directMessages,
      reportedContent,
      platformSettings,
    ] = await Promise.all([
      countRows("profiles"),
      countRows("business_profiles"),
      countRows("business_catalog_items"),
      countRows("worker_profiles"),
      countRows("posts"),
      countRows("comments"),
      countRows("networks"),
      countRows("teams"),
      countRows("product_orders"),
      countRows("service_orders"),
      countRows("direct_messages"),
      countRows("reported_content"),
      countRows("platform_settings"),
    ]);

    return NextResponse.json({
      stats: {
        users,
        businesses,
        catalogItems,
        workers,
        posts,
        comments,
        networks,
        teams,
        productOrders,
        serviceOrders,
        directMessages,
        reportedContent,
        platformSettings,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load overview" },
      { status: 500 }
    );
  }
}
