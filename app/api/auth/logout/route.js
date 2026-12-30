import { ensureSchema } from "../../../../lib/db.js";
import { COOKIE, sha256, clearCookie, json, err } from "../../../../lib/auth.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    const cookie = req.headers.get("cookie") || "";
    const m = cookie.match(new RegExp(`${COOKIE}=([^;]+)`));
    if (m) {
      const sql = await ensureSchema();
      await sql`DELETE FROM sessions WHERE token_hash = ${sha256(decodeURIComponent(m[1]))}`;
    }
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
  } catch (e) { return err(e); }
}
