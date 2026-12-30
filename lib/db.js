import { neon } from "@neondatabase/serverless";

let _sql = null;
let _ready = null;

export function dbConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

export function getSql() {
  if (!process.env.DATABASE_URL) {
    const e = new Error("DATABASE_URL set nahi hai. Vercel/Neon Postgres connect karke DATABASE_URL env var daalo (README dekho).");
    e.code = "SETUP";
    throw e;
  }
  if (!_sql) _sql = neon(process.env.DATABASE_URL);
  return _sql;
}

export async function ensureSchema() {
  const sql = getSql();
  if (!_ready) {
    _ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT,
        password_hash TEXT,
        totp_secret TEXT,
        totp_enabled BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )`;
      await sql`CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        purpose TEXT DEFAULT 'session',
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )`;
      await sql`CREATE TABLE IF NOT EXISTS recovery_codes (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code_hash TEXT NOT NULL,
        used BOOLEAN DEFAULT FALSE
      )`;
      await sql`CREATE TABLE IF NOT EXISTS prompts (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        idea TEXT, category TEXT, language TEXT,
        title TEXT, prompt TEXT NOT NULL, notes TEXT,
        favourite BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_totp_counter BIGINT DEFAULT 0`;
      await sql`CREATE TABLE IF NOT EXISTS rate_limits (
        key_hash TEXT NOT NULL,
        window_start TIMESTAMPTZ NOT NULL,
        count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (key_hash, window_start)
      )`;
      await sql`CREATE TABLE IF NOT EXISTS social_accounts (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        provider_sub TEXT NOT NULL,
        email TEXT,
        UNIQUE(provider, provider_sub)
      )`;
    })();
  }
  await _ready;
  return sql;
}
