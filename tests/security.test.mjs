import test from "node:test";
import assert from "node:assert";
import { verifyTotp, newRecoveryCodes, base32Encode } from "../lib/totp.js";
import { hashPassword, verifyPassword } from "../lib/auth.js";
import { originOk, cleanEmail, cleanText, windowStart } from "../lib/security.js";
import crypto from "crypto";

test("TOTP: valid code returns counter, wrong code -1 (RFC 6238 style)", () => {
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  // generate current code the same way authenticator apps do
  const counter = Math.floor(Date.now() / 30000);
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac("sha1", Buffer.from("12345678901234567890")).update(msg).digest();
  const off = h[h.length - 1] & 15;
  const code = String((((h[off] & 127) << 24) | (h[off+1] << 16) | (h[off+2] << 8) | h[off+3]) % 1e6).padStart(6, "0");
  assert.equal(verifyTotp(secret, code), counter);
  assert.equal(verifyTotp(secret, "000000") === counter, false);
  assert.equal(verifyTotp(secret, "12345"), -1);
  assert.equal(verifyTotp(secret, "abcdef"), -1);
});

test("password hashing: new format verifies, wrong fails, old format still verifies", () => {
  const h = hashPassword("correct horse battery");
  assert.ok(h.startsWith("scrypt2:32768:"));
  assert.equal(verifyPassword("correct horse battery", h), true);
  assert.equal(verifyPassword("wrong", h), false);
  const salt = crypto.randomBytes(16).toString("hex");
  const old = `scrypt:${salt}:${crypto.scryptSync("pw12345678", salt, 64).toString("hex")}`;
  assert.equal(verifyPassword("pw12345678", old), true);
  assert.equal(verifyPassword("pw12345678", "garbage"), false);
  assert.equal(verifyPassword("pw12345678", null), false);
});

test("recovery codes: 8 codes, 80-bit, unique", () => {
  const codes = newRecoveryCodes();
  assert.equal(codes.length, 8);
  assert.equal(new Set(codes).size, 8);
  for (const c of codes) assert.equal(c.replace(/-/g, "").length, 20);
});

test("origin check blocks cross-site POST, allows same-origin and no-origin", () => {
  const mk = (origin) => ({ headers: { get: (k) => (k === "origin" ? origin : k === "host" ? "ai-prompt-app-six.vercel.app" : null) } });
  assert.equal(originOk(mk("https://ai-prompt-app-six.vercel.app")), true);
  assert.equal(originOk(mk("https://evil.example")), false);
  assert.equal(originOk(mk(null)), true);
});

test("input validation", () => {
  assert.equal(cleanEmail("  User@Example.COM "), "user@example.com");
  assert.equal(cleanEmail("not-an-email"), null);
  assert.equal(cleanEmail("a@b"), null);
  assert.equal(cleanText("x".repeat(501), 500), null);
  assert.equal(cleanText(" website ", 500), "website");
});

test("rate-limit window is fixed and aligned", () => {
  const a = windowStart(1700000000123, 900);
  const b = windowStart(1700000000456, 900);
  assert.equal(a, b);
});

import { bearerTokenFromReq, anySessionTokenFromReq } from "../lib/auth.js";
import { isNativeOrigin, isNativeClient, originAllowed, corsHeaders } from "../lib/security.js";

const mkReq = (headers) => ({
  headers: { get: (k) => headers[k.toLowerCase()] ?? null },
});

test("bearer token parsing: valid, malformed, cookie fallback", () => {
  const tok = "a".repeat(64);
  assert.equal(bearerTokenFromReq(mkReq({ authorization: `Bearer ${tok}` })), tok);
  assert.equal(bearerTokenFromReq(mkReq({ authorization: `bearer ${tok}` })), tok);
  assert.equal(bearerTokenFromReq(mkReq({ authorization: "Bearer short" })), null);
  assert.equal(bearerTokenFromReq(mkReq({ authorization: `Basic ${tok}` })), null);
  assert.equal(bearerTokenFromReq(mkReq({})), null);
  assert.equal(anySessionTokenFromReq(mkReq({ cookie: `session=${tok}` })), tok);
  assert.equal(
    anySessionTokenFromReq(mkReq({ authorization: `Bearer ${tok}`, cookie: "session=other" })),
    tok
  );
});

test("native origins: only exact Capacitor origins get CORS + origin pass", () => {
  const host = "ai-prompt-app-six.vercel.app";
  for (const origin of ["https://localhost", "capacitor://localhost"]) {
    const req = mkReq({ origin, host });
    assert.equal(isNativeOrigin(req), true);
    assert.equal(originAllowed(req), true);
    assert.equal(corsHeaders(req)["Access-Control-Allow-Origin"], origin);
    assert.equal(corsHeaders(req)["Access-Control-Allow-Credentials"], undefined);
  }
  for (const origin of ["https://evil.example", "https://localhost.evil.example", "http://localhost"]) {
    const req = mkReq({ origin, host });
    assert.equal(isNativeOrigin(req), false);
    assert.equal(originAllowed(req), false);
    assert.deepEqual(corsHeaders(req), {});
  }
  // Web same-origin still passes, cross-site web still blocked.
  assert.equal(originAllowed(mkReq({ origin: `https://${host}`, host })), true);
  assert.equal(originAllowed(mkReq({ origin: "https://evil.example", host })), false);
});

test("session token in body only for native clients, never same-origin web", () => {
  const host = "ai-prompt-app-six.vercel.app";
  assert.equal(isNativeClient(mkReq({ origin: "https://localhost", host })), true);
  assert.equal(isNativeClient(mkReq({ "x-ai-prompt-client": "native" })), true);
  // A web page (even same-origin) setting the header must not get the token.
  assert.equal(
    isNativeClient(mkReq({ origin: `https://${host}`, host, "x-ai-prompt-client": "native" })),
    false
  );
  assert.equal(isNativeClient(mkReq({ origin: "https://evil.example", host, "x-ai-prompt-client": "native" })), false);
  assert.equal(isNativeClient(mkReq({ host })), false);
});

import { isExtensionOrigin, isExtensionClient, normalizePairCode } from "../lib/security.js";

const EXT_ORIGIN = "chrome-extension://" + "a".repeat(32);

test("extension origins: only well-formed chrome-extension ids get CORS + origin pass", () => {
  const host = "ai-prompt-app-six.vercel.app";
  const req = mkReq({ origin: EXT_ORIGIN, host });
  assert.equal(isExtensionOrigin(req), true);
  assert.equal(originAllowed(req), true);
  assert.equal(corsHeaders(req)["Access-Control-Allow-Origin"], EXT_ORIGIN);
  assert.equal(corsHeaders(req)["Access-Control-Allow-Credentials"], undefined);
  for (const origin of [
    "chrome-extension://short",
    "chrome-extension://" + "z".repeat(32), // Chrome ids are a-p only
    "chrome-extension://" + "a".repeat(33),
    "https://chrome-extension.evil.example",
    "moz-extension://" + "a".repeat(32),
  ]) {
    const r = mkReq({ origin, host });
    assert.equal(isExtensionOrigin(r), false, origin);
    assert.equal(originAllowed(r), false, origin);
    assert.deepEqual(corsHeaders(r), {}, origin);
  }
});

test("session token in body for extension only with origin + client header", () => {
  const host = "ai-prompt-app-six.vercel.app";
  assert.equal(
    isExtensionClient(mkReq({ origin: EXT_ORIGIN, host, "x-ai-prompt-client": "extension" })),
    true
  );
  // Extension origin without the header: CORS/bearer ok, no token in body.
  assert.equal(isExtensionClient(mkReq({ origin: EXT_ORIGIN, host })), false);
  // Web page setting the header cannot forge the extension origin.
  assert.equal(
    isExtensionClient(mkReq({ origin: `https://${host}`, host, "x-ai-prompt-client": "extension" })),
    false
  );
  assert.equal(isExtensionClient(mkReq({ host, "x-ai-prompt-client": "extension" })), false);
  // Native gating unchanged by extension support.
  assert.equal(isNativeClient(mkReq({ origin: EXT_ORIGIN, host, "x-ai-prompt-client": "extension" })), false);
});

test("cookie session never accepted from extension/native origins, bearer still works", () => {
  const tok = "b".repeat(64);
  for (const origin of [EXT_ORIGIN, "https://localhost", "capacitor://localhost"]) {
    assert.equal(anySessionTokenFromReq(mkReq({ origin, cookie: `session=${tok}` })), null, origin);
    assert.equal(
      anySessionTokenFromReq(mkReq({ origin, authorization: `Bearer ${tok}`, cookie: "session=other" })),
      tok,
      origin
    );
  }
  // Website cookie session unchanged.
  assert.equal(
    anySessionTokenFromReq(mkReq({ origin: "https://ai-prompt-app-six.vercel.app", cookie: `session=${tok}` })),
    tok
  );
});

test("pairing code normalization", () => {
  assert.equal(normalizePairCode("abcd-2345"), "ABCD2345");
  assert.equal(normalizePairCode(" ABCD2345 "), "ABCD2345");
  assert.equal(normalizePairCode("ABCD234"), null);
  assert.equal(normalizePairCode("ABCD23456"), null);
  assert.equal(normalizePairCode("ABCO2345"), null); // O not in alphabet
  assert.equal(normalizePairCode(""), null);
  assert.equal(normalizePairCode(null), null);
});
