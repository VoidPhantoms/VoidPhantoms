/* VoidPhantoms independent offline fallback.
 * Caches one self-contained four-game page and serves it when a portfolio
 * navigation cannot reach GitHub Pages. Successful network navigations are
 * returned unchanged; the school website's service worker is not used.
 */
const VERSION = "v1";
const CACHE_PREFIX = "voidphantoms-offline-arcade-";
const CACHE = CACHE_PREFIX + VERSION;
const BASE = new URL("./", self.registration.scope).pathname;
const OFFLINE_URL = BASE + "arcade-offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      return await fetch(request);
    } catch {
      return (await offlineFallback()) || Response.error();
    }
  })());
});

async function offlineFallback() {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(OFFLINE_URL);
  if (!cached) return null;

  // The fallback can replace any portfolio route. Inject the actual GitHub
  // Pages project base so the logo and return action always work.
  const html = (await cached.text()).replace(
    'content="__VP_BASE__"',
    'content="' + BASE + '"'
  );
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"
    }
  });
}
