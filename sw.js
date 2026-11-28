// GigHavo service worker: network-first for the app shell, offline fallback from cache.
// Weather/API requests (other origins) are never cached here.
const CACHE = "gighavo-v5";
const SHELL = [
  "/", "/index.html", "/style.css", "/config.js", "/icon.svg", "/manifest.webmanifest",
  "/js/app.js", "/js/core.js", "/js/i18n.js", "/js/fx.js", "/js/charts.js", "/js/insights.js",
  "/js/pages/now.js", "/js/pages/forecast.js", "/js/pages/map.js", "/js/pages/globe.js", "/js/pages/compare.js", "/js/pages/air.js", "/js/pages/history.js", "/js/assistant.js", "/js/wind.js", "/js/extras.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((r) => r || caches.match("/index.html")))
  );
});
