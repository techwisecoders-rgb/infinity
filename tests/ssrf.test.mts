import { test } from "node:test";
import assert from "node:assert/strict";
import { isPrivateOrLocalHost, parsePublicHttpsUrl } from "../lib/ssrf.ts";

test("blocks localhost and private ranges", () => {
  for (const host of [
    "localhost",
    "foo.local",
    "svc.internal",
    "::1",
    "127.0.0.1",
    "10.0.0.5",
    "172.16.0.9",
    "172.31.255.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "100.127.0.1",
    "0.0.0.0",
  ]) {
    assert.equal(isPrivateOrLocalHost(host), true, host);
  }
});

test("allows public hosts", () => {
  for (const host of ["example.com", "8.8.8.8", "172.32.0.1", "100.128.0.1", "cdn.corenexis.com"]) {
    assert.equal(isPrivateOrLocalHost(host), false, host);
  }
});

test("parsePublicHttpsUrl enforces scheme, host and port", () => {
  assert.ok(parsePublicHttpsUrl("https://example.com/a.png"));
  assert.equal(parsePublicHttpsUrl("http://example.com/a.png"), null);
  assert.equal(parsePublicHttpsUrl("https://example.com:8443/a.png"), null);
  assert.equal(parsePublicHttpsUrl("https://169.254.169.254/latest/meta-data/"), null);
  assert.equal(parsePublicHttpsUrl("not a url"), null);
  assert.ok(parsePublicHttpsUrl("https://example.com:443/a.png"));
});
