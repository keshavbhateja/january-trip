/* Offline support: keeps the guide available without signal.
   Cache names carry this guide's own prefix, and only caches with that prefix are ever cleared. */
const V = 'c72e9bcb98';
const PRE = 'jt27-';
const CACHE = PRE + V;
const TILES = PRE + 'tiles';
const TILE_MAX = 900;
const ASSETS = ['./', 'styles.css?v=' + V, 'app.js?v=' + V, 'vendor/leaflet.js?v=' + V, 'vendor/leaflet.css?v=' + V,
  'fonts/bricolage.woff2', 'icon.svg', 'icon-180.png', 'icon-512.png', 'manifest.webmanifest'];

const fill = () => caches.open(CACHE).then(c => Promise.all(ASSETS.map(a =>
  c.match(a).then(hit => hit || fetch(a, { cache: 'no-cache' }).then(res => { if (res.ok) return c.put(a, res); })))));

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(PRE) && k !== CACHE && k !== TILES).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
/* The page asks for this each time it opens with signal: put back anything missing from the saved copy. */
self.addEventListener('message', ev => {
  if (ev.data === 'warm') ev.waitUntil(fill().catch(() => {}));
});

async function tile(req) {
  const c = await caches.open(TILES);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    c.put(req, res.clone()).then(async () => {
      const keys = await c.keys();
      if (keys.length > TILE_MAX) await Promise.all(keys.slice(0, keys.length - TILE_MAX).map(k => c.delete(k)));
    }).catch(() => {});
  }
  return res;
}

self.addEventListener('fetch', ev => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'tile.openstreetmap.org') { ev.respondWith(tile(req)); return; } // map squares you have already looked at
  if (url.origin !== location.origin) return; // weather goes straight to the network
  if (req.mode === 'navigate') {
    // newest plan when online, saved copy when not
    ev.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./', copy)); }
      return res;
    }).catch(() => caches.match('./', { cacheName: CACHE })));
    return;
  }
  ev.respondWith(caches.match(req, { cacheName: CACHE }).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});
