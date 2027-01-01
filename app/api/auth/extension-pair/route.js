import crypto from "crypto";
import { ensureSchema } from "../../../../lib/db.js";
import { currentUser, createToken, sha256, json, err } from "../../../../lib/auth.js";
import {
  readJson, originOk, isExtensionClient, normalizePairCode,
  clientIp, rateLimit, tooMany,
} from "../../../../lib/security.js";

export const dynamic = "force-dynamic";

// Pairing for the Chrome extension, mainly for Google-only accounts:
// the website cookie session cannot (and must not) move into the
// extension, and direct Google login inside the popup is not set up.
// Flow: user logs in on the website (Google or email), clicks
// "Extension code banao", gets an 8-char code valid 10 minutes, types
// it into the extension, which redeems it once for its own session
// token. Only the code's SHA-256 hash is stored (sessions table,
// purpose "extpair"); redeeming deletes it atomically.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L

function newPairCode() {
  let c = "";
  for (let i = 0; i < 8; i++) c += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return c;
}

export async function POST(req) {
  try {
    const { action, code } = await readJson(req, 1024);

    if (action === "create") {
      // Website only: strict same-origin + cookie session. Extension and
      // native origins can never mint pairing codes.
      if (!originOk(req)) return json({ error: "Galat request hai." }, 403);
      const user = await currentUser(req);
      if (!user) return json({ error: "Pehle website par login karo." }, 401);
      if (!(await rateLimit(`extpair-create:${user.id}`, 5, 3600))) return tooMany();
      const pairCode = newPairCode();
      const sql = await ensureSchema();
      // One live code per user: creating a new one kills the old.
      await sql`DELETE FROM sessions WHERE user_id = ${user.id} AND purpose = 'extpair'`;
      const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      await sql`INSERT INTO sessions (token_hash, user_id, purpose, expires_at)
                VALUES (${sha256(pairCode)}, ${user.id}, 'extpair', ${expires})`;
      return json({ code: `${pairCode.slice(0, 4)}-${pairCode.slice(4)}`, expiresInMinutes: 10 });
    }

    if (action === "redeem") {
      // Extension only: chrome-extension origin + explicit client header.
      if (!isExtensionClient(req)) return json({ error: "Galat request hai." }, 403);
      if (!(await rateLimit(`extpair-redeem:${clientIp(req)}`, 5, 600))) return tooMany();
      const clean = normalizePairCode(code);
      if (!clean) return json({ error: "Code galat hai. Website wala 8-character code daalo." }, 401);
      const sql = await ensureSchema();
      // Atomic single use: delete-and-return, so a code can never be
      // redeemed twice even with parallel requests.
      const rows = await sql`DELETE FROM sessions
        WHERE token_hash = ${sha256(clean)} AND purpose = 'extpair' AND expires_at > NOW()
        RETURNING user_id`;
      if (!rows[0]) return json({ error: "Code galat hai ya expire ho gaya. Website se naya code banao." }, 401);
      const users = await sql`SELECT email, name FROM users WHERE id = ${rows[0].user_id}`;
      if (!users[0]) return json({ error: "Account nahi mila." }, 401);
      const token = await createToken(rows[0].user_id);
      return json({ ok: true, user: { email: users[0].email, name: users[0].name }, sessionToken: token });
    }

    return json({ error: "Galat request hai." }, 400);
  } catch (e) { return err(e); }
}
