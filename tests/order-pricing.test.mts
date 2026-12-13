import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUnitPrice, normalizeQuantity, priceOrderItems } from "../lib/order-pricing.ts";

test("parseUnitPrice prefers ₹ amounts and falls back to first number", () => {
  assert.equal(parseUnitPrice("Product • ₹499"), 499);
  assert.equal(parseUnitPrice("₹ 1,299"), 1299);
  assert.equal(parseUnitPrice("$25"), 25);
  assert.equal(parseUnitPrice("300"), 300);
  assert.equal(parseUnitPrice(""), 0);
  assert.equal(parseUnitPrice(undefined), 0);
  assert.equal(parseUnitPrice(42), 42);
});

test("normalizeQuantity clamps to 1..999", () => {
  assert.equal(normalizeQuantity(3), 3);
  assert.equal(normalizeQuantity(0), 1);
  assert.equal(normalizeQuantity(-5), 1);
  assert.equal(normalizeQuantity(5000), 999);
  assert.equal(normalizeQuantity("abc"), 1);
});

test("verified catalog rows override client subtitle prices", () => {
  const catalog = new Map([
    ["11111111-1111-1111-1111-111111111111", { id: "11111111-1111-1111-1111-111111111111", title: "DB Title", subtitle: "₹999" }],
  ]);
  const result = priceOrderItems(
    [{ id: "11111111-1111-1111-1111-111111111111", title: "Spoofed", subtitle: "₹1", quantity: 2 }],
    catalog,
    2 // client claimed total of 2 — must be flagged and replaced
  );
  assert.equal(result.totalAmount, 1998);
  assert.equal(result.totalItems, 2);
  assert.equal(result.priceMismatch, true);
  assert.equal(result.items[0].verified, true);
  assert.equal(result.items[0].title, "DB Title");
});

test("numeric DB price wins and matching totals don't flag mismatch", () => {
  const catalog = new Map([
    ["post-1", { id: "post-1", title: "Feed item", price: 250 }],
  ]);
  const result = priceOrderItems(
    [{ id: "post-1", title: "Feed item", subtitle: "Product • ₹999", quantity: 1 }],
    catalog,
    250
  );
  assert.equal(result.totalAmount, 250);
  assert.equal(result.priceMismatch, false);
});

test("unresolved items are priced from subtitle and flagged unverified", () => {
  const result = priceOrderItems(
    [{ id: "prod-local", title: "Local", subtitle: "Product • ₹150", quantity: 3 }],
    new Map(),
    450
  );
  assert.equal(result.totalAmount, 450);
  assert.equal(result.items[0].verified, false);
  assert.equal(result.priceMismatch, false);
});
