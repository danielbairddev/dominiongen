// Caches this app's own files so an installed copy opens at a table with no
// signal. The shell is fetched fresh whenever there is a network, so a deploy
// shows up on the next open; the cache is only ever the fallback.
const CACHE = "fc-v2";
const SHELL = [
  "/", "/index.html", "/style.css", "/app.js", "/feedback.js", "/manifest.webmanifest",
  "/app-icons/icon-192.png", "/app-icons/apple-touch-icon.png",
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
