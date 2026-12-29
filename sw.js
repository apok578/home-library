// Lets the app open offline. Uses the newest files when online, the saved ones when not.
const CACHE = 'home-library-v1';
const FILES = ['./', 'index.html', 'styles.css', 'looks.css', 'oxford.css', 'look.js', 'app.js', 'library.js', 'sheets.js', 'store.js', 'scan.js', 'catalogs.js', 'covers.js', 'lookup.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'fonts/source-sans-pro-latin-400-normal.woff2', 'fonts/source-sans-pro-latin-600-normal.woff2', 'fonts/source-sans-pro-latin-ext-400-normal.woff2', 'fonts/source-sans-pro-latin-ext-600-normal.woff2'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('home-library-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(url.href, { cache: 'no-cache' });
      if (fresh.ok) await cache.put(url.origin + url.pathname, fresh.clone());
      return fresh;
    } catch {
      return (await cache.match(url.origin + url.pathname)) || Response.error();
    }
  })());
});
