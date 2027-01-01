import { NextResponse } from "next/server";

// CORS for the native (Capacitor) app and the Chrome extension, whose UIs call /api/*
// cross-origin from https://localhost (Android) / capacitor://localhost.
// Only those exact origins get CORS headers, and never with credentials:
// native calls authenticate with a bearer token, web calls keep using the
// HttpOnly cookie + same-origin CSRF check in the route handlers.
// NOTE: keep this origin list in sync with NATIVE_ORIGINS in lib/security.js
// (middleware runs on the edge runtime and cannot import that module, which
// pulls in Node crypto + the DB driver).
const NATIVE_ORIGINS = new Set(["https://localhost", "capacitor://localhost"]);
// Chrome extension popup origin: chrome-extension://<32-char a-p id>.
// CORS only, never credentials; bearer token auth in route handlers.
// Keep in sync with EXTENSION_ORIGIN_RE in lib/security.js.
const EXTENSION_ORIGIN_RE = /^chrome-extension:\/\/[a-p]{32}$/;

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-AI-Prompt-Client",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function middleware(req) {
  const origin = req.headers.get("origin");
  const isNative = Boolean(origin) && NATIVE_ORIGINS.has(origin);
  const isExtension = Boolean(origin) && EXTENSION_ORIGIN_RE.test(origin);
  if (req.method === "OPTIONS") {
    if (!isNative && !isExtension) return new NextResponse(null, { status: 403 });
    return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
  }
  const res = NextResponse.next();
  if (isNative || isExtension) {
    for (const [k, v] of Object.entries(corsHeaders(origin))) res.headers.set(k, v);
  }
  return res;
}

export const config = { matcher: "/api/:path*" };
