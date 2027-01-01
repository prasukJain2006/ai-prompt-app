import { ensureSchema } from "../../../../lib/db.js";
import { createToken, sessionCookie, json, err } from "../../../../lib/auth.js";
import { readJson, originAllowed, isNativeClient, isExtensionClient, clientIp, rateLimit, tooMany, cleanEmail, cleanText } from "../../../../lib/security.js";

export const dynamic = "force-dynamic";

// DIRECT Google login: web (GIS) or native app (Credential Manager) sends
// the Google ID token (credential) whose audience is the WEB client ID,
// we verify it with Google server-side, then create our session.
export async function POST(req) {
  try {
    if (!originAllowed(req)) return json({ error: "Galat request hai." }, 403);
    if (!(await rateLimit(`google:${clientIp(req)}`, 20, 900))) return tooMany();
    const { credential } = await readJson(req, 8192);
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId) return json({ error: "Google login setup pending hai.", setup: true }, 503);
    if (typeof credential !== "string" || credential.length > 4096)
      return json({ error: "Google credential nahi mila." }, 400);

    // POST body (not query string) so the token never lands in URL logs.
    const res = await fetch("https://oauth2.googleapis.com/tokeninfo", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ id_token: credential }),
    });
    if (!res.ok) return json({ error: "Google token verify nahi hua." }, 401);
    const info = await res.json();
    const now = Math.floor(Date.now() / 1000);
    if (info.aud !== clientId) return json({ error: "Google token is app ke liye nahi hai." }, 401);
    if (!["accounts.google.com", "https://accounts.google.com"].includes(info.iss))
      return json({ error: "Google token verify nahi hua." }, 401);
    if (!info.exp || Number(info.exp) < now) return json({ error: "Google token expire ho gaya. Dobara try karo." }, 401);
    if (info.email_verified !== "true" && info.email_verified !== true)
      return json({ error: "Google email verified nahi hai." }, 401);
    const email = cleanEmail(info.email);
    if (!email || !info.sub) return json({ error: "Google token verify nahi hua." }, 401);
    const name = cleanText(String(info.name || ""), 80);

    const sql = await ensureSchema();
    let rows = await sql`SELECT u.* FROM social_accounts s JOIN users u ON u.id = s.user_id
      WHERE s.provider = 'google' AND s.provider_sub = ${String(info.sub)}`;
    let user = rows[0];
    if (!user) {
      rows = await sql`SELECT * FROM users WHERE email = ${email}`;
      const existing = rows[0];
      if (existing && existing.password_hash) {
        // Never auto-link Google into a password account: that would bypass
        // two-step verification and enables account pre-hijacking (attacker
        // registers victim's email first, victim's Google login lands inside).
        return json({ error: "Is email se password wala account pehle se hai. Email + password + two-step se login karo." }, 409);
      }
      user = existing;
      if (!user) {
        rows = await sql`INSERT INTO users (email, name) VALUES (${email}, ${name}) RETURNING *`;
        user = rows[0];
      }
      await sql`INSERT INTO social_accounts (user_id, provider, provider_sub, email)
        VALUES (${user.id}, 'google', ${String(info.sub)}, ${email}) ON CONFLICT DO NOTHING`;
    }
    const token = await createToken(user.id);
    return json(
      { ok: true, user: { email: user.email, name: user.name }, ...((isNativeClient(req) || isExtensionClient(req)) ? { sessionToken: token } : {}) },
      // Extension clients keep the token in extension-private storage;
      // do not also set a website cookie for them.
      200, isExtensionClient(req) ? {} : { "Set-Cookie": sessionCookie(token) });
  } catch (e) { return err(e); }
}
