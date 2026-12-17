// Offline cache. Bump VERSION with every release so phones pick up the new files.
const VERSION = 'tapc-v1.5.0';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/main.js', 'js/fx.js', 'js/trophies.js', 'js/engine.js', 'js/ai.js', 'js/net.js', 'js/system.js', 'vendor/peerjs.min.js',
  'img/table.jpg', 'img/back.webp', 'img/drop.webp', 'img/health.webp', 'img/clip-health.png', 'img/clip-poison.png',
  'img/cards/acid.webp', 'img/cards/poison.webp', 'img/cards/antidote.webp', 'img/cards/heal.webp', 'img/cards/purify.webp', 'img/cards/placebo.webp',
  'img/cups/martini.webp', 'img/cups/mojito.webp', 'img/cups/chalice.webp', 'img/cups/sake.webp', 'img/cups/wooden.webp',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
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
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return r; })));
});
