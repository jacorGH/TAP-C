// Offline cache. Bump VERSION with every release so phones pick up the new files.
const VERSION = 'tapc-v2.0.0';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'privacy.html', 'css/style.css', 'fonts/caprasimo.woff2', 'js/ai.js', 'js/board.js', 'js/engine.js',
  'js/fx.js', 'js/ladder.js', 'js/main.js', 'js/net.js', 'js/portraits.js', 'js/sound.js', 'js/system.js', 'js/tells.js', 'js/title.js',
  'js/trophies.js', 'vendor/peerjs.min.js', 'vendor/qrcode.js', 'img/back.webp', 'img/big/acid.webp', 'img/big/antidote.webp', 'img/big/chalice.webp',
  'img/big/heal.webp', 'img/big/martini.webp', 'img/big/mojito.webp', 'img/big/placebo.webp', 'img/big/poison.webp', 'img/big/purify.webp',
  'img/big/sake.webp', 'img/big/wooden.webp', 'img/board.webp', 'img/cards/acid.webp', 'img/cards/antidote.webp', 'img/cards/heal.webp',
  'img/cards/placebo.webp', 'img/cards/poison.webp', 'img/cards/purify.webp', 'img/cups/chalice.webp', 'img/cups/martini.webp', 'img/cups/mojito.webp',
  'img/cups/sake.webp', 'img/cups/wooden.webp', 'img/drinks/chalice.webp', 'img/drinks/martini.webp', 'img/drinks/mojito.webp', 'img/drinks/sake.webp',
  'img/drinks/wooden.webp', 'img/table-tall.webp', 'img/table.webp', 'img/wood.webp', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // Pages: try the network first so updates show up, fall back to the cached copy offline
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put('index.html', copy)); return r; }).catch(() => caches.match('index.html')));
    return;
  }
  const path = new URL(req.url).pathname;
  if (/\.(js|css|webmanifest)$/.test(path)) {
    // Code: the network first, so a new version always shows up; the cached copy when offline or slow
    const net = fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return r; });
    const slow = new Promise(res => setTimeout(res, 2500)).then(() => caches.match(req, { ignoreSearch: true }));
    e.respondWith(Promise.race([net.catch(() => caches.match(req, { ignoreSearch: true })), slow.then(h => h || net)]));
    return;
  }
  // Pictures: the cache first (they rarely change)
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return r; })));
});
