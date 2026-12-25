// The saved copy of the game, for playing offline and for opening at once on a weak signal: files
// come from here first. A new version is fetched as a whole when this file changes, so raise CACHE
// with every change to the game (publish-schnapsen.ps1 checks). On this PC the newest files always
// come first, so edits show up on a normal reload.
const CACHE = 'schnapsen-46';
// The films of the picture cards are big, so each is saved the first time it is fetched, and kept when
// the rest of the game changes. Raise ACTS when the films themselves change.
const ACTS = 'schnapsen-acts-4';
const LOCAL = ['127.0.0.1', 'localhost'].includes(self.location.hostname);
const FILES = ['./', 'index.html', 'styles.css', 'engine.js', 'ai.js', 'cards.js', 'talk.js', 'learn.js', 'net.js', 'motion.js', 'sound.js', 'moments.js', 'faces.js', 'ui.js', 'manifest.json',
  'sounds/riffle.wav', 'sounds/bridge.wav', 'sounds/cards.wav',
  'faces/poldi.webp', 'faces/resi.webp', 'faces/ferdl.webp', 'table/wood.webp', 'table/felt.webp', 'table/cloth.webp',
  'icons/icon-192.png', 'icons/icon-512.png',
  ...['back', ...Array(20).keys()].flatMap((n) => [`cards/${n}.webp`, `cards/s${n}.webp`, `cards/t${n}.webp`])];

self.addEventListener('install', (e) => {
  // The version in the address gets past older copies kept along the way.
  const get = async (c, f) => {
    const res = await fetch(`${f}?v=${CACHE}`, { cache: 'reload' });
    if (!res.ok) throw new Error(`${f}: ${res.status}`);
    await c.put(f, res);
  };
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map((f) => get(c, f)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('schnapsen-') && k !== CACHE && k !== ACTS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  // Only the game's own files: the table server is always asked directly.
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  if (new URL(e.request.url).pathname.endsWith('.webm')) {
    e.respondWith(caches.open(ACTS).then(async (c) => {
      const had = !LOCAL && await c.match(e.request, { ignoreSearch: true });
      if (had) return had;
      try {
        const res = await fetch(`${e.request.url}?v=${ACTS}`);
        if (res.status === 200) e.waitUntil(c.put(e.request, res.clone()).catch(() => {})); // the phone may be full
        return res;
      } catch (err) { const old = await c.match(e.request, { ignoreSearch: true }); if (old) return old; throw err; }
    }));
    return;
  }
  const saved = () => caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }));
  e.respondWith(LOCAL ? fetch(e.request, { cache: 'no-cache' }).catch(saved)
    : saved().then((res) => res || fetch(e.request)));
});
