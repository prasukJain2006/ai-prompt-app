import crypto from "crypto";
import { ensureSchema } from "../../../lib/db.js";
import { currentUser, json, err } from "../../../lib/auth.js";

export const dynamic = "force-dynamic";

const ANGLES = ["beginner-friendly step-by-step", "expert/professional depth", "budget-conscious practical",
  "creative aur unique twist", "fast results focused", "detailed quality-first", "simple minimal approach",
  "real-world examples ke saath", "common mistakes avoid karte hue", "modern 2026 trends ke saath"];

async function callGemini(systemText) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    const e = new Error("GEMINI_API_KEY set nahi hai. Google AI Studio se free key lekar Vercel env me daalo (README dekho).");
    e.code = "SETUP";
    throw e;
  }
  const models = process.env.GEMINI_MODEL
    ? [process.env.GEMINI_MODEL]
    : ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-flash-latest", "gemini-3.1-flash-lite"];
  let res = null;
  outer: for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ parts: [{ text: systemText }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 1.0 },
          }),
        });
      if (res.ok) break outer;
      if (res.status === 404) { console.error("Gemini model not found, trying next:", model); break; }
      if (res.status === 503 || res.status === 429) {
        console.error("Gemini busy", res.status, model, "attempt", attempt);
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        continue;
      }
      break outer;
    }
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error("Gemini API error:", res.status, body.slice(0, 500));
    throw new Error("Gemini API error: " + res.status);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
  return JSON.parse(text);
}

export async function POST(req) {
  try {
    const user = await currentUser(req);
    if (!user) return json({ error: "Pehle login karo." }, 401);
    const { idea, category, language, variationOf } = await req.json();
    if (!idea || !String(idea).trim()) return json({ error: "Ek chhota idea likho, jaise: website" }, 400);
    const sql = await ensureSchema();
    const prev = await sql`SELECT title, prompt FROM prompts WHERE user_id = ${user.id} ORDER BY created_at DESC LIMIT 20`;
    const prevTitles = prev.map((p) => p.title).filter(Boolean).join("; ");

    const make = async () => {
      const angle = ANGLES[crypto.randomInt(ANGLES.length)];
      const seed = crypto.randomBytes(4).toString("hex");
      const instruction = `Tum ek expert prompt engineer ho. User ne sirf ek chhota idea diya hai: "${idea}".
Category: ${category || "General"}. Prompt ki language: ${language || "Hinglish"}.
Tumhara kaam: is chhote idea ko ek COMPLETE, ready-to-paste prompt me badlo jisme us field ki saari zaroori requirements tum khud add karo (role, goal, context, constraints, output format, quality criteria, step-by-step structure) — user ko kuch aur explain na karna pade.
Is baar ka creative angle: ${angle}. Seed: ${seed} (har baar alag result ke liye).
${variationOf ? `Ye is purane prompt ka NAYA variation hai, bilkul alag angle se: "${variationOf}"` : ""}
ANTI-DUPLICACY: User ke pichhle prompts ke titles ye hain: ${prevTitles || "(koi nahi)"}. Inse repeat mat karo — naya angle, nayi structure, naye examples use karo.
Sirf JSON do: {"title": "chhota title", "prompt": "poora ready-to-paste prompt", "notes": "2-3 line me Hinglish me: ye prompt kyun kaam karega (teaching notes)"}`;
      return callGemini(instruction);
    };

    let result = await make();
    // Exact-duplicate check: agar same prompt pehle se hai to ek baar regenerate
    if (prev.some((p) => p.prompt.trim() === String(result.prompt || "").trim())) {
      result = await make();
    }
    const rows = await sql`INSERT INTO prompts (user_id, idea, category, language, title, prompt, notes)
      VALUES (${user.id}, ${idea}, ${category || "General"}, ${language || "Hinglish"}, ${result.title || idea}, ${result.prompt}, ${result.notes || ""})
      RETURNING id, title, prompt, notes, category, language, favourite, created_at`;
    return json({ prompt: rows[0] });
  } catch (e) { return err(e); }
}
