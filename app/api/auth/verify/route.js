import { ensureSchema } from "../../../../lib/db.js";
import { userFromToken, createToken, sessionCookie, sha256, json, err } from "../../../../lib/auth.js";
import { verifyTotp } from "../../../../lib/totp.js";

export const dynamic = "force-dynamic";

// Verifies TOTP (or recovery code) for both first-time setup and login.
export async function POST(req) {
  try {
    const { setupToken, code } = await req.json();
    const sql = await ensureSchema();
    let user = await userFromToken(setupToken, "setup");
    const isSetup = Boolean(user);
    if (!user) user = await userFromToken(setupToken, "totp");
    if (!user) return json({ error: "Session expire ho gaya. Dobara login karo." }, 401);

    let ok = verifyTotp(user.totp_secret, code);
    if (!ok && code) {
      const rows = await sql`SELECT id FROM recovery_codes
        WHERE user_id = ${user.id} AND code_hash = ${sha256(String(code).trim().toUpperCase())} AND used = FALSE`;
      if (rows[0]) {
        ok = true;
        await sql`UPDATE recovery_codes SET used = TRUE WHERE id = ${rows[0].id}`;
      }
    }
    if (!ok) return json({ error: "Code galat hai. Authenticator app ka 6-digit code daalo." }, 401);
    if (isSetup) await sql`UPDATE users SET totp_enabled = TRUE WHERE id = ${user.id}`;
    await sql`DELETE FROM sessions WHERE token_hash = ${sha256(setupToken)}`;
    const token = await createToken(user.id);
    return json({ ok: true, user: { email: user.email, name: user.name } }, 200, { "Set-Cookie": sessionCookie(token) });
  } catch (e) { return err(e); }
}
