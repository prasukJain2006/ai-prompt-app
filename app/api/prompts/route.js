import { ensureSchema } from "../../../lib/db.js";
import { currentUser, json, err } from "../../../lib/auth.js";
import { readJson, originAllowed, rateLimit, tooMany } from "../../../lib/security.js";

export const dynamic = "force-dynamic";

function validId(id) {
  return Number.isInteger(id) && id > 0 && id < 2147483647;
}

export async function GET(req) {
  try {
    const user = await currentUser(req);
    if (!user) return json({ error: "Pehle login karo." }, 401);
    const sql = await ensureSchema();
    // Scoped to the signed-in user: no IDOR into other users' prompts.
    const rows = await sql`SELECT id, idea, category, language, title, prompt, notes, favourite, created_at
      FROM prompts WHERE user_id = ${user.id} ORDER BY created_at DESC LIMIT 200`;
    return json({ prompts: rows });
  } catch (e) { return err(e); }
}

export async function PATCH(req) {
  try {
    if (!originAllowed(req)) return json({ error: "Galat request hai." }, 403);
    const user = await currentUser(req);
    if (!user) return json({ error: "Pehle login karo." }, 401);
    if (!(await rateLimit(`prompts:${user.id}`, 120, 60))) return tooMany();
    const { id, favourite } = await readJson(req, 1024);
    if (!validId(id)) return json({ error: "Galat prompt id hai." }, 400);
    const sql = await ensureSchema();
    const rows = await sql`UPDATE prompts SET favourite = ${Boolean(favourite)}
      WHERE id = ${id} AND user_id = ${user.id} RETURNING id`;
    if (!rows[0]) return json({ error: "Prompt nahi mila." }, 404);
    return json({ ok: true });
  } catch (e) { return err(e); }
}

export async function DELETE(req) {
  try {
    if (!originAllowed(req)) return json({ error: "Galat request hai." }, 403);
    const user = await currentUser(req);
    if (!user) return json({ error: "Pehle login karo." }, 401);
    if (!(await rateLimit(`prompts:${user.id}`, 120, 60))) return tooMany();
    const { id } = await readJson(req, 1024);
    if (!validId(id)) return json({ error: "Galat prompt id hai." }, 400);
    const sql = await ensureSchema();
    const rows = await sql`DELETE FROM prompts WHERE id = ${id} AND user_id = ${user.id} RETURNING id`;
    if (!rows[0]) return json({ error: "Prompt nahi mila." }, 404);
    return json({ ok: true });
  } catch (e) { return err(e); }
}
