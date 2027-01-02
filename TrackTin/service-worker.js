const CACHE='tracktin-shell-v13';
const LOGIN_MODULE = new URL('../assets/login-identifier.mjs', self.registration.scope).href;
const SHELL=['./','./index.html','./manifest.webmanifest','./css/styles.css','./css/episodes.css','./css/list-picker.css','./js/app.js',LOGIN_MODULE,'./js/list-picker.js','./js/config.example.js','./assets/tracktin-logo-claro.png','./assets/icons/favicon-32.png','./assets/icons/apple-touch-icon-180.png','./assets/icons/icon-192.png','./assets/icons/icon-512.png','./assets/icons/icon-maskable-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('tracktin-shell-') && k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.url === LOGIN_MODULE && e.request.method === 'GET') {
  e.respondWith(fetch(e.request).catch(async () => {
    const cache = await caches.open(CACHE);
    return await cache.match(e.request) ?? Response.error();
  }));
  return;
}if(!u.pathname.includes('/TrackTin/'))return;if(e.request.method!=='GET')return;if(u.hostname.includes('supabase'))return;if(e.request.destination==='image'){e.respondWith(caches.open(CACHE).then(c=>c.match(e.request).then(hit=>hit||fetch(e.request).then(r=>{c.put(e.request,r.clone());return r}))))}else e.respondWith(fetch(e.request).catch(()=>caches.match(e.request).then(r=>r||caches.match('./index.html'))));});
