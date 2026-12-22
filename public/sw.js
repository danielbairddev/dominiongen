// The service worker that makes the installed app open at the table with no
// signal. The app itself is always fetched fresh when there is a network, so
// a deploy shows up on the next open; the cache is only the fallback.
// Card art never changes, so it is served from the cache once it is there.
const CACHE = "dkb-v2";
const SHELL = [
  "/", "/index.html", "/style.css", "/themes.css", "/app.js", "/engine.js",
  "/picklist.js", "/qr.js", "/data/cards.json", "/manifest.webmanifest",
  "/app-icons/icon-192.png", "/img/chwazi.png",
  "/vendor/qr-scanner/qr-scanner.min.js", "/vendor/qr-scanner/qr-scanner-worker.min.js",
  "/fonts/cinzel-latin-600-normal.woff2", "/fonts/cinzel-latin-800-normal.woff2",
  "/fonts/crimson-pro-latin-400-italic.woff2", "/fonts/crimson-pro-latin-400-normal.woff2",
  "/fonts/crimson-pro-latin-600-normal.woff2", "/fonts/crimson-pro-latin-700-normal.woff2",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  // Tiny links and the health check are the server's business.
  if (url.pathname.startsWith("/t/") || url.pathname === "/healthz") return;
  // Everyone's kingdoms: a cached page of it would pass for the current one.
  if (url.pathname === "/kingdoms") return;
  // Game Night Stats is a separate app that Caddy serves at /stats/.
  if (url.pathname === "/stats" || url.pathname.startsWith("/stats/")) return;
  // The old-fashioned face at /harbor is rendered per request from a cookie,
  // so caching a copy of it here would hand the next visit somebody else's
  // deal. The server can have it.
  if (url.pathname === "/harbor" || url.pathname.startsWith("/harbor/")) return;

  if (url.pathname.startsWith("/art/")) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }

  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await c.match(req, { ignoreSearch: true })
        || (req.mode === "navigate" && await c.match("/index.html"));
      if (hit) return hit;
      throw err;
    }
  })());
});
