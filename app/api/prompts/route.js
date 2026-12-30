import { ensureSchema } from "../../../lib/db.js";
import { currentUser, json, err } from "../../../lib/auth.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  try {
    const user = await currentUser(req);
    if (!user) return json({ error: "Pehle login karo." }, 401);
    const sql = await ensureSchema();
    const rows = await sql`SELECT id, idea, category, language, title, prompt, notes, favourite, created_at
      FROM prompts WHERE user_id = ${user.id} ORDER BY created_at DESC LIMIT 200`;
    return json({ prompts: rows });
  } catch (e) { return err(e); }
}

export async function PATCH(req) {
  try {
    const user = await currentUser(req);
    if (!user) return json({ error: "Pehle login karo." }, 401);
    const { id, favourite } = await req.json();
    const sql = await ensureSchema();
    await sql`UPDATE prompts SET favourite = ${Boolean(favourite)} WHERE id = ${id} AND user_id = ${user.id}`;
    return json({ ok: true });
  } catch (e) { return err(e); }
}

export async function DELETE(req) {
  try {
    const user = await currentUser(req);
    if (!user) return json({ error: "Pehle login karo." }, 401);
    const { id } = await req.json();
    const sql = await ensureSchema();
    await sql`DELETE FROM prompts WHERE id = ${id} AND user_id = ${user.id}`;
    return json({ ok: true });
  } catch (e) { return err(e); }
}
