const cacheName = "gpsloc-shell-v1";
const shell = [
  "./index.html", "./styles.css", "./app.js", "./auth.js", "./config.js",
  "./places.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"
].map(path => new URL(path, self.registration.scope).href);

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
  const home = new URL(self.registration.scope);
  const isHome = request.mode === "navigate" && url.origin === home.origin
    && (url.pathname === home.pathname || url.pathname === home.pathname + "index.html");
  if (!isHome && !shell.includes(url.href)) return;
  const resource = isHome ? shell[0] : url.href;
  event.respondWith((async () => {
    try { return await fetch(request); }
    catch {
      const cache = await caches.open(cacheName);
      return await cache.match(resource) ?? Response.error();
    }
  })());
});
