import crypto from "crypto";
import { ensureSchema } from "./db.js";

// ---------- request body with size cap ----------
export async function readJson(req, maxBytes = 16384) {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > maxBytes) {
    const e = new Error("Request bahut badi hai.");
    e.status = 413;
    throw e;
  }
  const text = await req.text();
  if (text.length > maxBytes) {
    const e = new Error("Request bahut badi hai.");
    e.status = 413;
    throw e;
  }
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    const e = new Error("Galat request format hai.");
    e.status = 400;
    throw e;
  }
}

// ---------- CSRF: mutating API calls must come from our own origin ----------
export function originOk(req) {
  const origin = req.headers.get("origin");
  if (!origin) return true; // non-browser clients send no Origin; cookie+JSON still required
  try {
    const host = req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function clientIp(req) {
  // On Vercel, x-forwarded-for is set by the platform edge.
  const xff = req.headers.get("x-forwarded-for") || "";
  const ip = xff.split(",")[0].trim();
  return ip || req.headers.get("x-real-ip") || "unknown";
}

// ---------- DB-backed fixed-window rate limiting ----------
// Works across serverless instances because counters live in Postgres.
// Honest limit: fixed window allows up to 2x burst across a window edge,
// and IP-based limits can be bypassed with many IPs; per-account limits
// (email/token/user keys) are the real brute-force defence.
export function windowStart(nowMs, windowSeconds) {
  const w = windowSeconds * 1000;
  return new Date(Math.floor(nowMs / w) * w).toISOString();
}

export async function rateLimit(key, limit, windowSeconds) {
  try {
    const sql = await ensureSchema();
    const keyHash = crypto.createHash("sha256").update(key).digest("hex");
    const ws = windowStart(Date.now(), windowSeconds);
    const rows = await sql`
      INSERT INTO rate_limits (key_hash, window_start, count)
      VALUES (${keyHash}, ${ws}, 1)
      ON CONFLICT (key_hash, window_start)
      DO UPDATE SET count = rate_limits.count + 1
      RETURNING count`;
    // opportunistic cleanup of old windows (cheap, indexed by PK prefix scan is avoided; small table)
    if (Math.random() < 0.02) {
      await sql`DELETE FROM rate_limits WHERE window_start < NOW() - INTERVAL '2 days'`.catch(() => {});
    }
    return rows[0].count <= limit;
  } catch {
    // If the limiter itself fails (DB down), the request will fail later anyway;
    // fail closed for auth safety is wrong here because DB is required for auth too.
    return true;
  }
}

export function tooMany() {
  return new Response(
    JSON.stringify({ error: "Bahut zyada try ho gaya. Thodi der baad dobara try karo." }),
    { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "60", "Cache-Control": "no-store" } }
  );
}

// ---------- input validation ----------
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function cleanEmail(v) {
  const email = String(v || "").toLowerCase().trim();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}
export function cleanText(v, max) {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length <= max ? t : null;
}

// ---------- native (Capacitor) app clients ----------
// The Android app bundles its UI and calls this API cross-origin from the
// Capacitor WebView origin. Bearer tokens (not cookies) authenticate those
// calls, so they are not CSRF-able the way cookie requests are; cookie
// requests keep the strict same-origin check above. CORS is granted only to
// these exact native origins and never with credentials, so a random website
// still cannot read API responses.
export const NATIVE_ORIGINS = new Set(["https://localhost", "capacitor://localhost"]);

export function isNativeOrigin(req) {
  const origin = req.headers.get("origin");
  return Boolean(origin) && NATIVE_ORIGINS.has(origin);
}

// ---------- Chrome extension clients ----------
// The extension popup calls this API from a chrome-extension://<id> origin
// (Chrome IDs are 32 chars from a-p). Any installed extension can present
// such an origin, so it is NOT proof of identity: it only enables CORS and
// bearer-token auth. The caller still needs the user's own credentials /
// session token, and all rate limits, TOTP replay protection, Google
// no-auto-link and input caps apply unchanged. Residual risk: a malicious
// extension the user installs could phish credentials in its own UI or call
// the API with a token it somehow obtained; the server cannot distinguish
// our extension from another one by origin alone. Cookie auth is never
// accepted from extension (or native) origins -- bearer token only -- so
// this does not weaken CSRF protection for the website.
const EXTENSION_ORIGIN_RE = /^chrome-extension:\/\/[a-p]{32}$/;

export function isExtensionOrigin(req) {
  const origin = req.headers.get("origin");
  return Boolean(origin) && EXTENSION_ORIGIN_RE.test(origin);
}

// Token-in-body is gated on extension origin PLUS the explicit client
// header, mirroring native gating. A web page can set the header but cannot
// forge a chrome-extension:// Origin, so same-origin web still never gets
// the raw session token.
export function isExtensionClient(req) {
  return isExtensionOrigin(req) && req.headers.get("x-ai-prompt-client") === "extension";
}

// One-time pairing codes (website -> extension, for Google-only accounts
// whose website cookie session cannot move into the extension): 8 chars
// from an unambiguous alphabet, shown as XXXX-XXXX, valid 10 minutes,
// single use, only its SHA-256 hash stored.
export function normalizePairCode(v) {
  if (typeof v !== "string") return null;
  const c = v.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-HJ-NP-Z2-9]{8}$/.test(c) ? c : null;
}

// Mutating routes accept same-origin web, native-app, or extension ones.
export function originAllowed(req) {
  return originOk(req) || isNativeOrigin(req) || isExtensionOrigin(req);
}

// Session tokens are returned in the response body ONLY to native clients:
// either the request comes from a Capacitor origin, or it is a non-browser
// client (no Origin) explicitly identifying as the native app. A same-origin
// web page can never obtain the raw token, so web XSS cannot exfiltrate it
// (the web session stays in an HttpOnly cookie).
export function isNativeClient(req) {
  if (isNativeOrigin(req)) return true;
  const origin = req.headers.get("origin");
  return !origin && req.headers.get("x-ai-prompt-client") === "native";
}

export function corsHeaders(req) {
  if (!isNativeOrigin(req) && !isExtensionOrigin(req)) return {};
  return {
    "Access-Control-Allow-Origin": req.headers.get("origin"),
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-AI-Prompt-Client",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
