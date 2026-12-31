import { ensureSchema } from "../../../../lib/db.js";
import { anySessionTokenFromReq, sha256, clearCookie, json, err } from "../../../../lib/auth.js";
import { originAllowed } from "../../../../lib/security.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    if (!originAllowed(req)) return json({ error: "Galat request hai." }, 403);
    const token = anySessionTokenFromReq(req);
    if (token) {
      const sql = await ensureSchema();
      await sql`DELETE FROM sessions WHERE token_hash = ${sha256(token)}`;
    }
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
  } catch (e) { return err(e); }
}
