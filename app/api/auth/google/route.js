import { ensureSchema } from "../../../../lib/db.js";
import { createToken, sessionCookie, json, err } from "../../../../lib/auth.js";

export const dynamic = "force-dynamic";

// DIRECT Google login: browser sends the Google ID token (credential),
// we verify it with Google server-side, then create our session.
export async function POST(req) {
  try {
    const { credential } = await req.json();
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId) return json({ error: "Google login setup pending hai (NEXT_PUBLIC_GOOGLE_CLIENT_ID missing).", setup: true }, 503);
    if (!credential) return json({ error: "Google credential nahi mila." }, 400);

    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!res.ok) return json({ error: "Google token verify nahi hua." }, 401);
    const info = await res.json();
    if (info.aud !== clientId) return json({ error: "Google token is app ke liye nahi hai." }, 401);
    if (info.email_verified !== "true" && info.email_verified !== true)
      return json({ error: "Google email verified nahi hai." }, 401);
    const email = String(info.email).toLowerCase();

    const sql = await ensureSchema();
    let rows = await sql`SELECT u.* FROM social_accounts s JOIN users u ON u.id = s.user_id
      WHERE s.provider = 'google' AND s.provider_sub = ${info.sub}`;
    let user = rows[0];
    if (!user) {
      rows = await sql`SELECT * FROM users WHERE email = ${email}`;
      user = rows[0];
      if (!user) {
        rows = await sql`INSERT INTO users (email, name) VALUES (${email}, ${info.name || null}) RETURNING *`;
        user = rows[0];
      }
      await sql`INSERT INTO social_accounts (user_id, provider, provider_sub, email)
        VALUES (${user.id}, 'google', ${info.sub}, ${email}) ON CONFLICT DO NOTHING`;
    }
    const token = await createToken(user.id);
    return json({ ok: true, user: { email: user.email, name: user.name } }, 200, { "Set-Cookie": sessionCookie(token) });
  } catch (e) { return err(e); }
}
