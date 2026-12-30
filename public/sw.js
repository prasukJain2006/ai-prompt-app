const CACHE = "ai-prompt-v2";
// Only static, non-private assets are cached. API responses and authenticated
// pages are never stored, so logging out cannot leak another user's data
// from the cache on a shared device.
const STATIC_OK = [/^\/_next\/static\//, /^\/pwa-icon\//, /^\/icon\.svg$/, /^\/manifest\.webmanifest$/];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/pwa-icon/192", "/pwa-icon/512"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // never cache API/private data
  const isStatic = STATIC_OK.some((re) => re.test(url.pathname));
  if (!isStatic) return; // pages: network only, no cached HTML shell with session state
  e.respondWith(
    caches.match(e.request).then((hit) =>
      hit ||
      fetch(e.request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      })
    )
  );
});
