// Offline copy. While the server is reachable you always get the newest files, so edits show
// up on a normal reload; the cache is only used when it is not.
const CACHE = 'schnapsen-19';
const FILES = ['./', 'index.html', 'styles.css', 'engine.js', 'ai.js', 'cards.js', 'talk.js', 'learn.js', 'net.js', 'ui.js', 'manifest.json',
  'icons/icon-192.png', 'icons/icon-512.png',
  ...['back', ...Array(20).keys()].flatMap((n) => [`cards/${n}.webp`, `cards/s${n}.webp`, `cards/t${n}.webp`])];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('schnapsen-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
    const copy = res.clone();
    if (res.ok) caches.open(CACHE).then((c) => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
