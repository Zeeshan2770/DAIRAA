/* DAIRA service worker. Deliberately small and safe:
   - never caches pages, API calls or anything signed-in (so nobody sees stale or someone else's data);
   - caches only the app's own static files (hashed build files, icons, fonts) so repeat visits are fast;
   - shows a friendly offline page when a page cannot be fetched. */
const VERSION = 'daira-v1';
const STATIC = `${VERSION}-static`;
const SHELL = ['/offline.html', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(STATIC).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url); if (url.origin !== self.location.origin) return; // Supabase and every other site go straight to the network
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
    return;
  }
  const isHashedAsset = url.pathname.startsWith('/assets/'); const isStatic = isHashedAsset || url.pathname.startsWith('/icons/') || /\.(?:woff2?|png|jpg|jpeg|webp|svg|ico)$/.test(url.pathname);
  if (!isStatic) return;
  e.respondWith(caches.open(STATIC).then(async (cache) => {
    const hit = await cache.match(req);
    if (hit && isHashedAsset) return hit; // hashed file names never change, so cache-first is safe
    const fresh = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || fresh;
  }));
});
