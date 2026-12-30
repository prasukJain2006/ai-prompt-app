import { ensureSchema } from "../../../../lib/db.js";
import { verifyPassword, createToken, sessionCookie, json, err } from "../../../../lib/auth.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const { email, password } = await req.json();
    const sql = await ensureSchema();
    const rows = await sql`SELECT * FROM users WHERE email = ${String(email || "").toLowerCase().trim()}`;
    const user = rows[0];
    if (!user || !verifyPassword(password || "", user.password_hash))
      return json({ error: "Email ya password galat hai." }, 401);
    if (user.totp_enabled) {
      const setupToken = await createToken(user.id, "totp", 1);
      return json({ needTotp: true, setupToken });
    }
    const token = await createToken(user.id);
    return json({ ok: true, user: { email: user.email, name: user.name } }, 200, { "Set-Cookie": sessionCookie(token) });
  } catch (e) { return err(e); }
}
