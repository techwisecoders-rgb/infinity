// Server-side order pricing.
//
// The catalog (business_catalog_items) has no price column — prices live in
// the item subtitle text ("₹499" / "$25" / "Price: 300") and the legacy cart
// parses them client-side. The server must never trust the client-supplied
// total_amount: for every item whose id resolves to a catalog row we
// recompute the price from the DB subtitle; items without a resolvable id
// fall back to their own subtitle but are flagged `unverified`. Any mismatch
// between the claimed total and the recomputed total is recorded on the
// order payload (price_mismatch) so the business sees it before confirming
// on WhatsApp.

export interface PricedItem {
  id?: string;
  title?: string;
  subtitle?: string;
  quantity?: number;
  price?: number;
  verified?: boolean;
  [key: string]: unknown;
}

export function parseUnitPrice(subtitle: unknown): number {
  if (typeof subtitle === "number" && Number.isFinite(subtitle)) {
    return Math.max(0, subtitle);
  }
  if (typeof subtitle !== "string") return 0;
  const cleaned = subtitle.replace(/,/g, "");
  // Mirror the legacy client parser: prefer an explicit ₹ amount, otherwise
  // the first number in the subtitle (e.g. "Product • ₹499", "$25", "300").
  const rupee = cleaned.match(/₹\s*(\d+(?:\.\d+)?)/);
  if (rupee) {
    const value = Number(rupee[1]);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }
  const match = cleaned.match(/(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function normalizeQuantity(raw: unknown): number {
  const n = Math.trunc(Number(raw) || 1);
  if (!Number.isFinite(n)) return 1;
  return Math.min(999, Math.max(1, n));
}

interface CatalogRow {
  id: string;
  subtitle?: string | null;
  title?: string | null;
  item_type?: string | null;
  // Authoritative numeric price when the source row has one (posts pricing
  // columns). Takes precedence over parsing the subtitle text.
  price?: number;
}

/**
 * Re-price a client cart against catalog rows fetched by the caller.
 * Returns sanitized items (only safe fields kept), the authoritative total,
 * and whether the client's claimed total disagreed.
 */
export function priceOrderItems(
  rawItems: unknown[],
  catalogById: Map<string, CatalogRow>,
  claimedTotal: unknown
): { items: PricedItem[]; totalAmount: number; totalItems: number; priceMismatch: boolean } {
  const items: PricedItem[] = [];
  let totalAmount = 0;
  let totalItems = 0;

  for (const raw of rawItems.slice(0, 100)) {
    const src = (raw ?? {}) as Record<string, unknown>;
    const quantity = normalizeQuantity(src.quantity);
    const rawId = typeof src.id === "string" ? src.id.trim() : "";
    const catalogRow = rawId ? catalogById.get(rawId) : undefined;

    const title = catalogRow?.title
      ? String(catalogRow.title).slice(0, 200)
      : String(src.title ?? "").trim().slice(0, 200);
    const subtitle = catalogRow?.subtitle
      ? String(catalogRow.subtitle).slice(0, 200)
      : String(src.subtitle ?? "").trim().slice(0, 200);

    const unitPrice =
      catalogRow && typeof catalogRow.price === "number" && catalogRow.price > 0
        ? catalogRow.price
        : catalogRow
          ? parseUnitPrice(catalogRow.subtitle)
          : parseUnitPrice(subtitle);
    totalAmount += unitPrice * quantity;
    totalItems += quantity;

    const priced: PricedItem = {
      id: rawId || undefined,
      title,
      subtitle,
      quantity,
      price: unitPrice,
      verified: Boolean(catalogRow),
    };
    if (catalogRow?.item_type) priced.item_type = catalogRow.item_type;
    if (typeof src.image_url === "string" && /^https?:\/\//i.test(src.image_url)) {
      priced.image_url = src.image_url.slice(0, 2048);
    }
    items.push(priced);
  }

  const claimed = Number(claimedTotal);
  const priceMismatch =
    Number.isFinite(claimed) &&
    claimed > 0 &&
    Math.abs(claimed - totalAmount) > 0.01 &&
    totalAmount > 0;

  return {
    items,
    totalAmount: Math.round(totalAmount * 100) / 100,
    totalItems,
    priceMismatch,
  };
}
