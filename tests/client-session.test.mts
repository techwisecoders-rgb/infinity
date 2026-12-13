import { test } from "node:test";
import assert from "node:assert/strict";
import { toClientSession } from "../lib/client-session.ts";

test("strips access/refresh tokens from nested session", () => {
  const input = {
    user: { id: "u1" },
    profile: { id: "u1" },
    session: {
      access_token: "secret-a",
      refresh_token: "secret-r",
      token_type: "bearer",
      expires_at: 123,
      user: { id: "u1" },
    },
    access_token: "top-secret",
  };
  const out = toClientSession(input);
  assert.equal("access_token" in out, false);
  assert.equal("refresh_token" in out, false);
  const session = out.session as Record<string, unknown>;
  assert.equal("access_token" in session, false);
  assert.equal("refresh_token" in session, false);
  assert.equal(session.token_type, "bearer");
  assert.equal(session.expires_at, 123);
});

test("passes through null/undefined and token-free payloads", () => {
  assert.equal(toClientSession(null), null);
  assert.equal(toClientSession(undefined), undefined);
  const plain = { profile: { id: "u1" } };
  assert.deepEqual(toClientSession(plain), plain);
});
