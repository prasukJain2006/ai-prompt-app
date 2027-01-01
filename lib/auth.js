import crypto from "crypto";
import { ensureSchema } from "./db.js";

export const COOKIE = "session";

// scrypt with explicit params stored in the hash string; old hashes
// (scrypt:salt:hash, Node defaults N=16384) still verify.
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 64, SCRYPT).toString("hex");
  return `scrypt2:${SCRYPT.N}:${salt}:${hash}`;
}
export function verifyPassword(pw, stored) {
  try {
    if (!stored || typeof pw !== "string") return false;
    const parts = stored.split(":");
    let salt, hash, opts;
    if (parts[0] === "scrypt2") {
      opts = { N: Number(parts[1]) || 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
      salt = parts[2]; hash = parts[3];
    } else {
      opts = undefined; salt = parts[1]; hash = parts[2];
    }
    if (!salt || !hash) return false;
    const calc = crypto.scryptSync(pw, salt, 64, opts).toString("hex");
    const a = Buffer.from(calc), b = Buffer.from(hash);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
// Verified against when the account does not exist, so login timing
// does not reveal whether an email is registered.
export const DUMMY_HASH = hashPassword(crypto.randomBytes(24).toString("hex"));

export function sha256(s) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

export async function createToken(userId, purpose = "session", days = 30) {
  const sql = await ensureSchema();
  const token = crypto.randomBytes(32).toString("hex"); // 256-bit, only its hash is stored
  const expires = new Date(Date.now() + days * 864e5).toISOString();
  await sql`INSERT INTO sessions (token_hash, user_id, purpose, expires_at)
            VALUES (${sha256(token)}, ${userId}, ${purpose}, ${expires})`;
  return token;
}

export async function userFromToken(token, purpose = "session") {
  if (!token || typeof token !== "string" || token.length > 200) return null;
  const sql = await ensureSchema();
  const rows = await sql`
    SELECT u.id, u.email, u.name, u.totp_enabled, u.totp_secret, u.password_hash, u.last_totp_counter
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${sha256(token)} AND s.purpose = ${purpose} AND s.expires_at > NOW()`;
  return rows[0] || null;
}

export function sessionTokenFromReq(req) {
  const cookie = req.headers.get("cookie") || "";
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

// Native app clients authenticate with the same session token sent as a
// bearer credential instead of a cookie. Only its SHA-256 hash is stored
// (see createToken/userFromToken), exactly like the cookie session.
export function bearerTokenFromReq(req) {
  const auth = req.headers.get("authorization") || "";
  const m = auth.match(/^Bearer\s+([A-Za-z0-9_-]{16,200})$/i);
  return m ? m[1] : null;
}

export function anySessionTokenFromReq(req) {
  const bearer = bearerTokenFromReq(req);
  if (bearer) return bearer;
  // Cross-origin app clients (Capacitor native origins, Chrome extension
  // origins) authenticate with bearer tokens ONLY. Never fall back to the
  // website cookie for them, so an extension/native-origin request can
  // never ride the browser's cookie session (no CSRF weakening).
  const origin = req.headers.get("origin") || "";
  if (
    origin === "https://localhost" ||
    origin === "capacitor://localhost" ||
    /^chrome-extension:\/\/[a-p]{32}$/.test(origin)
  ) {
    return null;
  }
  return sessionTokenFromReq(req);
}

export async function currentUser(req) {
  return userFromToken(anySessionTokenFromReq(req));
}

function secureFlag() {
  return process.env.NODE_ENV === "production" ? "; Secure" : "";
}
export function sessionCookie(token) {
  return `${COOKIE}=${token}; HttpOnly; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${secureFlag()}`;
}
export function clearCookie() {
  return `${COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax${secureFlag()}`;
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}
export function err(e, status = 500) {
  if (e && e.code === "SETUP") return json({ error: "Server setup adhoora hai. Thodi der baad try karo.", setup: true }, 503);
  if (e && e.status) return json({ error: e.message }, e.status);
  console.error(e && e.message ? e.message : "unknown error");
  return json({ error: "Kuch gadbad ho gayi. Dobara try karo." }, status);
}
