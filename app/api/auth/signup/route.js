import QRCode from "qrcode";
import { ensureSchema } from "../../../../lib/db.js";
import { hashPassword, createToken, sha256, json, err } from "../../../../lib/auth.js";
import { newTotpSecret, otpauthUrl, newRecoveryCodes } from "../../../../lib/totp.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const { name, email, password } = await req.json();
    if (!email || !password || password.length < 8)
      return json({ error: "Email aur kam se kam 8 character ka password chahiye." }, 400);
    const sql = await ensureSchema();
    const secret = newTotpSecret();
    let user;
    try {
      const rows = await sql`INSERT INTO users (email, name, password_hash, totp_secret)
        VALUES (${email.toLowerCase().trim()}, ${name || null}, ${hashPassword(password)}, ${secret})
        RETURNING id, email`;
      user = rows[0];
    } catch (e) {
      if (String(e.message).includes("duplicate")) return json({ error: "Ye email pehle se registered hai. Login karo." }, 409);
      throw e;
    }
    const codes = newRecoveryCodes();
    for (const c of codes)
      await sql`INSERT INTO recovery_codes (user_id, code_hash) VALUES (${user.id}, ${sha256(c)})`;
    const setupToken = await createToken(user.id, "setup", 1);
    const qr = await QRCode.toDataURL(otpauthUrl(user.email, secret), { width: 280 });
    return json({ setupToken, qr, otpauth: otpauthUrl(user.email, secret), recoveryCodes: codes });
  } catch (e) { return err(e); }
}
