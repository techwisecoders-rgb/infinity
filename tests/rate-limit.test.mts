import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRateLimit, getClientIp } from "../lib/rate-limit.ts";

test("allows up to the limit then blocks with retry-after", () => {
  const key = `test-bucket-${Date.now()}`;
  assert.equal(checkRateLimit(key, 3, 60_000).allowed, true);
  assert.equal(checkRateLimit(key, 3, 60_000).allowed, true);
  assert.equal(checkRateLimit(key, 3, 60_000).allowed, true);
  const blocked = checkRateLimit(key, 3, 60_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
});

test("expired windows reset", async () => {
  const key = `test-expire-${Date.now()}`;
  assert.equal(checkRateLimit(key, 1, 30).allowed, true);
  assert.equal(checkRateLimit(key, 1, 30).allowed, false);
  // Wait past the 30ms window (with margin) instead of relying on a 1ms
  // window racing the same millisecond.
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(checkRateLimit(key, 1, 60_000).allowed, true);
});

test("getClientIp prefers the first forwarded hop", () => {
  const req = new Request("https://example.com/", {
    headers: { "x-forwarded-for": "203.0.113.7, 70.41.3.18", "x-real-ip": "198.51.100.9" },
  });
  assert.equal(getClientIp(req), "203.0.113.7");

  const realOnly = new Request("https://example.com/", { headers: { "x-real-ip": "198.51.100.9" } });
  assert.equal(getClientIp(realOnly), "198.51.100.9");

  const none = new Request("https://example.com/");
  assert.equal(getClientIp(none), "unknown");
});
