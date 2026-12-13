import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureServiceOrdersSchema, isMissingServiceOrdersError } from "@/lib/supabase/ensure-service-orders-schema";
import { parseUnitPrice, priceOrderItems } from "@/lib/order-pricing";
import { v4 as uuidv4 } from "uuid";

function isValidUuid(val: unknown): val is string {
  return typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const admin = createAdminClient();
  const runQuery = async () => {
    let q = admin
      .from("service_orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);
    q = q.eq("buyer_user_id", user.id);
    return q;
  };

  let { data, error } = await runQuery();
  if (isMissingServiceOrdersError(error) && (await ensureServiceOrdersSchema())) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    ({ data, error } = await runQuery());
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data: data ?? [] });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const customerName = String(body?.customer_name ?? "").trim();
  const customerUsername = String(body?.customer_username ?? "").trim();
  const deliveryAddress = String(body?.delivery_address ?? "").trim();
  const phoneNumber = String(body?.phone_number ?? "").trim();
  const paymentMethod = String(body?.payment_method ?? "FEES AFTER SERVICE DONE").trim() || "FEES AFTER SERVICE DONE";
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length > 100) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Too many items in a single order." } },
      { status: 400 }
    );
  }

  if (!customerName || !customerUsername || !deliveryAddress || !phoneNumber || items.length === 0) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Name, username, delivery address, phone number, and at least one service are required.",
        },
      },
      { status: 400 }
    );
  }

  const buyerUserId = user.id;

  const admin = createAdminClient();

  // Authoritative pricing: recompute every line from the catalog DB. The
  // client-supplied total_amount is never stored as-is; a mismatch is
  // reported back so the business can confirm before accepting.
  const catalogIds: string[] = Array.from(
    new Set(
      items
        .map((item: { id?: unknown }) => (typeof item?.id === "string" ? item.id.trim() : ""))
        .filter((id: string) => isValidUuid(id))
    )
  );
  const catalogById = new Map<string, { id: string; subtitle?: string | null; title?: string | null; item_type?: string | null; price?: number }>();
  if (catalogIds.length > 0) {
    try {
      const { data: catalogRows } = await admin
        .from("business_catalog_items")
        .select("id, subtitle, title, item_type")
        .in("id", catalogIds);
      for (const row of catalogRows ?? []) {
        catalogById.set(row.id, row);
      }
    } catch {
      // Catalog lookup is best-effort; unverified items are flagged instead.
    }
  }

  // Feed-origin items carry a post id instead of a catalog id. Verify those
  // against the posts service pricing columns (falling back to the price
  // advertised in the post content) so feed prices can't be spoofed either.
  const missingIds = catalogIds.filter((id) => !catalogById.has(id));
  if (missingIds.length > 0) {
    try {
      const { data: postRows } = await admin
        .from("posts")
        .select("id, content, service_final_min_price, service_final_price")
        .in("id", missingIds)
        .returns<
          {
            id: string;
            content?: string | null;
            service_final_min_price?: number | null;
            service_final_price?: number | null;
          }[]
        >();
      for (const row of postRows ?? []) {
        const content = typeof row.content === "string" ? row.content : "";
        const minPrice = Number(row.service_final_min_price);
        const finalPrice = Number(row.service_final_price);
        // The legacy cart prices ranges from the lower bound.
        const price =
          Number.isFinite(minPrice) && minPrice > 0
            ? minPrice
            : Number.isFinite(finalPrice) && finalPrice > 0
              ? finalPrice
              : parseUnitPrice(content);
        catalogById.set(row.id, {
          id: row.id,
          title: content.replace(/<[^>]+>/g, "\n").split(/\r?\n/).map((s) => s.trim()).find((s) => s.length > 0),
          price,
        });
      }
    } catch {
      // Posts pricing columns may not exist on older deployments; the
      // catalog/unverified fallback above still applies.
    }
  }

  const priced = priceOrderItems(items, catalogById, body?.total_amount);
  const totalItems = priced.totalItems;
  const totalAmount = priced.totalAmount;

  const insertPayload = {
    id: uuidv4(),
    buyer_user_id: buyerUserId,
    customer_name: customerName,
    customer_username: customerUsername,
    delivery_address: deliveryAddress,
    phone_number: phoneNumber,
    payment_method: paymentMethod,
    items: priced.items,
    total_items: totalItems,
    total_amount: totalAmount,
    status: "pending",
  };

  let { data, error } = await admin
    .from("service_orders")
    .insert(insertPayload)
    .select("*")
    .single();

  if (isMissingServiceOrdersError(error) && (await ensureServiceOrdersSchema())) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    ({ data, error } = await admin
      .from("service_orders")
      .insert(insertPayload)
      .select("*")
      .single());
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  let businessPhone = "";
  const firstItemId = items[0]?.id ? String(items[0].id).trim() : "";
  if (isValidUuid(firstItemId)) {
    try {
      const { data: catRow } = await admin
        .from("business_catalog_items")
        .select("user_id")
        .eq("id", firstItemId)
        .maybeSingle();
      if (catRow?.user_id) {
        const { data: bizRow } = await admin
          .from("business_profiles")
          .select("phone")
          .eq("user_id", catRow.user_id)
          .maybeSingle();
        if (bizRow?.phone) {
          businessPhone = String(bizRow.phone).trim();
        }
      }
    } catch {
      // ignore optional lookup errors
    }
  }

  return NextResponse.json(
    {
      success: true,
      data,
      business_phone: businessPhone,
      // True when the client-claimed total disagreed with the server-recomputed
      // catalog total (stored total_amount is always the recomputed one).
      price_mismatch: priced.priceMismatch,
    },
    { status: 201 }
  );
}
