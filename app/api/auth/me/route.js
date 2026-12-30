import { currentUser, json, err } from "../../../../lib/auth.js";
import { dbConfigured } from "../../../../lib/db.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  try {
    if (!dbConfigured()) return json({ user: null, setup: true });
    const user = await currentUser(req);
    return json({ user: user ? { email: user.email, name: user.name } : null });
  } catch (e) { return err(e); }
}
