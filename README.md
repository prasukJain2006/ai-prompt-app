# AI Prompt App (Vercel version)

Ek word likho ("website"), app khud saari requirements jodkar complete ready-to-paste
AI prompt bana degi. Har baar naya angle — repeat nahi. **Direct one-tap Google login**
is version me hai (koi code paste nahi).

Stack: Next.js (App Router) + Neon Postgres + Google Identity Services + Gemini API.

## Features
- Landing page, Privacy Policy (`/privacy`), Terms (`/terms`) — fully responsive
- **Direct Google login** (account picker, server-side ID-token verification)
- Email signup/login + authenticator two-step (QR setup + 8 recovery codes)
- Prompt generation: category + English/Hinglish/Hindi, field requirements automatic
- Anti-duplicacy: har baar naya angle/seed, pichhle prompts LLM ko diye jate hain,
  exact duplicate aaye to auto-regenerate
- Copy button, "ye prompt kyun kaam karega" teaching notes
- Mere Prompts history: search / favourite / delete / naya variation
- Seekho tab: 6 prompt-making lessons

## Environment variables (Vercel → Settings → Environment Variables)

| Variable | Kahan se milega | Secret? |
|---|---|---|
| `DATABASE_URL` | Neon/Vercel Postgres connection string | Haan |
| `GEMINI_API_KEY` | Google AI Studio (free) | Haan |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | `1082528929534-4fmnm91u84u8epua50v81d2u5bte9gq2.apps.googleusercontent.com` | Nahi (public) |
| `GEMINI_MODEL` | Optional, default `gemini-2.0-flash` | Nahi |

`.env.example` me format diya hai. **Secrets kabhi git/chat me mat daalo.**

### 1. Free database (Neon)
1. https://neon.tech par free account banao → New Project.
2. Connection string copy karo (`postgresql://...?sslmode=require`).
3. Vercel me `DATABASE_URL` env var me daal do.
   (Ya Vercel dashboard → Storage → Postgres/Neon add karo, env khud set ho jayega.)
Tables pehle use par khud ban jati hain (`CREATE TABLE IF NOT EXISTS`) — koi migration nahi chalana.

### 2. Free Gemini API key
1. https://aistudio.google.com → "Get API key" → Create API key (free tier).
2. Vercel me `GEMINI_API_KEY` env var me daal do.
Key na ho to app khulegi, lekin prompt generation par setup error aayega.

## Deploy steps (Vercel)
1. Is folder ko GitHub repo me push karo (`.env` files push mat karna — `.gitignore` rokta hai).
2. https://vercel.com → Add New → Project → repo import karo. Framework: Next.js (auto-detect).
3. Upar wale 3 env vars daalo → Deploy.
4. Deploy ke baad tumhe URL milega, jaise `https://ai-prompt-app-xxxx.vercel.app`.

## Google login ke liye zaroori setting (deploy ke BAAD)
Google Cloud Console → project **AI Prompt App** (`ai-prompt-app-519305`) →
Google Auth Platform → Clients → **AI Prompt App Web** kholo →
**Authorized JavaScript origins** me apna Vercel URL add karo:
```
https://<tumhara-project>.vercel.app
```
(Exact URL, bina trailing slash ke.) Save karo — Google ko apply hone me kuch minutes lag sakte hain.
Iske bina Google button par origin error aayega. Redirect URI ki zaroorat nahi hai.

### OAuth app ko Production me publish karna (sab users ke liye)
Abhi app Testing mode me hai (sirf test users login kar sakte hain). Publish ke liye
Google Auth Platform → Branding me ye URLs daalo:
- Application home page: `https://<tumhara-project>.vercel.app`
- Privacy policy: `https://<tumhara-project>.vercel.app/privacy`
Phir Audience → Publish app. Sirf basic profile/email scope hai, isliye
sensitive-scope verification ki zaroorat nahi padni chahiye.

## Local chalana
```bash
npm install
cp .env.example .env.local   # values bharo
npm run dev                  # http://localhost:3000
```
Local Google login ke liye `http://localhost:3000` bhi Authorized JavaScript origins me add karna hoga.

## Security notes
- Password: scrypt hash. Session: httpOnly cookie, token DB me hash hokar save.
- TOTP two-step + recovery codes (hash me save, ek baar use).
- Google ID token server par verify hota hai (audience + verified email check).
- `GEMINI_API_KEY` aur `DATABASE_URL` sirf server par rehte hain.

Native Android app: UI is bundled in the Capacitor app (~/workspace/ai-prompt-native); this backend serves its API with bearer auth. Set GOOGLE_NATIVE_READY=true once the Android OAuth client exists to enable native Google login.
