import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureServiceOrdersSchema, isMissingServiceOrdersError } from "@/lib/supabase/ensure-service-orders-schema";
import { v4 as uuidv4 } from "uuid";

function isValidUuid(val: unknown): val is string {
  return typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const scopeAll = url.searchParams.get("scope") === "all";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const paramBuyerId = url.searchParams.get("buyer_user_id");
  const ownerId = user?.id || (isValidUuid(paramBuyerId) ? paramBuyerId.trim() : null);

  if (!scopeAll && !ownerId) {
    return NextResponse.json({ success: true, data: [] });
  }

  const admin = createAdminClient();
  const runQuery = async () => {
    let q = admin
      .from("service_orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);
    if (!scopeAll && ownerId) {
      q = q.eq("buyer_user_id", ownerId);
    }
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

  const body = await request.json().catch(() => ({}));
  const customerName = String(body?.customer_name ?? "").trim();
  const customerUsername = String(body?.customer_username ?? "").trim();
  const deliveryAddress = String(body?.delivery_address ?? "").trim();
  const phoneNumber = String(body?.phone_number ?? "").trim();
  const paymentMethod = String(body?.payment_method ?? "FEES AFTER SERVICE DONE").trim() || "FEES AFTER SERVICE DONE";
  const items = Array.isArray(body?.items) ? body.items : [];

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

  const totalItems = items.reduce(
    (sum: number, item: { quantity?: number }) => sum + Math.max(1, Number(item?.quantity) || 1),
    0
  );
  const totalAmount = Number(body?.total_amount) || 0;

  const buyerUserId = isValidUuid(body?.buyer_user_id)
    ? String(body.buyer_user_id).trim()
    : user?.id ?? null;

  const admin = createAdminClient();
  const insertPayload = {
    id: uuidv4(),
    buyer_user_id: buyerUserId,
    customer_name: customerName,
    customer_username: customerUsername,
    delivery_address: deliveryAddress,
    phone_number: phoneNumber,
    payment_method: paymentMethod,
    items,
    total_items: totalItems,
    total_amount: totalAmount,
    status: "waiting",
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
    },
    { status: 201 }
  );
}
