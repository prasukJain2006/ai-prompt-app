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
