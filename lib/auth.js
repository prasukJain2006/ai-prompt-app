import crypto from "crypto";
import { ensureSchema } from "./db.js";

export const COOKIE = "session";

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}
export function verifyPassword(pw, stored) {
  if (!stored) return false;
  const [, salt, hash] = stored.split(":");
  const calc = crypto.scryptSync(pw, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hash));
}
export function sha256(s) {
  return crypto.createHash("sha256").update(s).digest("hex");
}

export async function createToken(userId, purpose = "session", days = 30) {
  const sql = await ensureSchema();
  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + days * 864e5).toISOString();
  await sql`INSERT INTO sessions (token_hash, user_id, purpose, expires_at)
            VALUES (${sha256(token)}, ${userId}, ${purpose}, ${expires})`;
  return token;
}

export async function userFromToken(token, purpose = "session") {
  if (!token) return null;
  const sql = await ensureSchema();
  const rows = await sql`
    SELECT u.id, u.email, u.name, u.totp_enabled, u.totp_secret, u.password_hash
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${sha256(token)} AND s.purpose = ${purpose} AND s.expires_at > NOW()`;
  return rows[0] || null;
}

export async function currentUser(req) {
  const cookie = req.headers.get("cookie") || "";
  const m = cookie.match(new RegExp(`${COOKIE}=([^;]+)`));
  return userFromToken(m ? decodeURIComponent(m[1]) : null);
}

export function sessionCookie(token) {
  return `${COOKIE}=${token}; HttpOnly; Path=/; Max-Age=${30 * 86400}; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
export function clearCookie() {
  return `${COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`;
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}
export function err(e, status = 500) {
  if (e && e.code === "SETUP") return json({ error: e.message, setup: true }, 503);
  console.error(e);
  return json({ error: "Kuch gadbad ho gayi. Dobara try karo." }, status);
}
