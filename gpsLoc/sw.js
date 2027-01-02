const cacheName = "gpsloc-shell-v30";
const base = new URL(self.registration.scope);
const shell = [
  "index.html", "styles.css", "app.js", "auth.js", "config.js", "places.js",
  "../assets/login-identifier.mjs",
  "map.html", "map.js", "coordinate-copy.js", "actions.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"
].map(path => new URL(path, base).href);
const navigations = new Map([
  [base.pathname, new URL("index.html", base).href],
  [base.pathname + "index.html", new URL("index.html", base).href],
  [base.pathname + "map.html", new URL("map.html", base).href]
]);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("gpsloc-shell-") && key !== cacheName)
    .map(key => caches.delete(key)))));
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== base.origin) return;
  const resource = request.mode === "navigate" ? navigations.get(url.pathname) : url.href;
  if (!shell.includes(resource)) return;

  event.respondWith((async () => {
    try { return await fetch(request); }
    catch {
      const cache = await caches.open(cacheName);
      return await cache.match(resource) ?? Response.error();
    }
  })());
});
