import { ensureSchema } from "../../../../lib/db.js";
import { currentUser, verifyPassword, clearCookie, json, err } from "../../../../lib/auth.js";
import { verifyTotp } from "../../../../lib/totp.js";
import { readJson, originAllowed, clientIp, rateLimit, tooMany } from "../../../../lib/security.js";

export const dynamic = "force-dynamic";

// Account deletion (Play policy): deletes the user and, via FK cascade plus
// explicit deletes, all sessions, prompts, recovery codes and social links.
export async function DELETE(req) {
  try {
    if (!originAllowed(req)) return json({ error: "Galat request hai." }, 403);
    const user = await currentUser(req);
    if (!user) return json({ error: "Pehle login karo." }, 401);
    if (!(await rateLimit(`delete-acct:${user.id}`, 5, 3600))) return tooMany();
    if (!(await rateLimit(`delete-ip:${clientIp(req)}`, 10, 3600))) return tooMany();
    const { confirm, password, code } = await readJson(req);
    if (confirm !== "DELETE")
      return json({ error: "Pakka karne ke liye DELETE likho." }, 400);
    // Re-authenticate: password accounts must give the password;
    // two-step accounts must give a fresh authenticator code.
    if (user.password_hash) {
      if (typeof password !== "string" || !verifyPassword(password, user.password_hash))
        return json({ error: "Password galat hai. Account delete nahi hua." }, 401);
    }
    if (user.totp_enabled) {
      const counter = verifyTotp(user.totp_secret, String(code || "").trim());
      if (counter < 0 || counter <= Number(user.last_totp_counter || 0))
        return json({ error: "Authenticator code galat hai. Account delete nahi hua." }, 401);
    }
    const sql = await ensureSchema();
    await sql`DELETE FROM prompts WHERE user_id = ${user.id}`;
    await sql`DELETE FROM recovery_codes WHERE user_id = ${user.id}`;
    await sql`DELETE FROM social_accounts WHERE user_id = ${user.id}`;
    await sql`DELETE FROM sessions WHERE user_id = ${user.id}`;
    await sql`DELETE FROM users WHERE id = ${user.id}`;
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
  } catch (e) { return err(e); }
}
