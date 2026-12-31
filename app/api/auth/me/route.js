import { currentUser, json, err } from "../../../../lib/auth.js";
import { dbConfigured } from "../../../../lib/db.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  try {
    if (!dbConfigured()) return json({ user: null, setup: true, googleNative: false });
    const user = await currentUser(req);
    // googleNative flips to true (Vercel env GOOGLE_NATIVE_READY=true) once the
    // Android OAuth client exists in Google Cloud; the native app uses it to
    // show an honest setup-pending state until then. No rebuild needed.
    return json({
      user: user ? { email: user.email, name: user.name } : null,
      googleNative: process.env.GOOGLE_NATIVE_READY === "true",
    });
  } catch (e) { return err(e); }
}
