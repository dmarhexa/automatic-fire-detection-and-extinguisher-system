/* =========================================================
   service-worker.js - cache file statis + fallback offline.

   Aturan keamanan:
   - Hanya permintaan GET tanpa query string yang di-cache (kecuali
     font/ikon dari CDN yang diizinkan). Permintaan Blynk dan proxy
     (selalu memakai query: token atau action) TIDAK pernah di-cache.
   - Jalur /api/ tidak pernah di-cache.
   - Token dan respons sensor tidak disimpan di Cache Storage.
   ========================================================= */
const VERSION = 'sfd-v1.4.0-v8';
const CORE = [
  './',
  'index.html',
  'manifest.json',
  'css/style.css',
  'css/animations.css',
  'css/responsive.css',
  'css/maket.css',
  'js/utils.js',
  'js/storage.js',
  'js/notifications.js',
  'js/history.js',
  'js/state.js',
  'js/blynk-api.js',
  'js/demo.js',
  'js/charts.js',
  'js/monitoring.js',
  'js/maket-gl.js',
  'js/maket.js',
  'js/dashboard.js',
  'js/controls.js',
  'js/settings.js',
  'js/layout.js', 'css/home.css', 'js/app.js',
  'assets/vendor/chart.umd.min.js',
  'assets/vendor/three-sfd.min.js',
  'assets/models/maket.glb',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/favicon.svg'
];
const CDN_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'unpkg.com'];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); })); })
      .then(function () { return self.clients.claim(); })
  );
});

function staleWhileRevalidate(request) {
  return caches.open(VERSION).then(function (cache) {
    return cache.match(request).then(function (hit) {
      const net = fetch(request).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    });
  });
}

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // CDN statis (font, ikon): boleh di-cache.
  if (url.origin !== self.location.origin) {
    if (CDN_HOSTS.indexOf(url.hostname) >= 0) event.respondWith(staleWhileRevalidate(req));
    return;   // Blynk dan lainnya: langsung ke jaringan
  }

  // Same-origin: jangan sentuh /api/ atau permintaan ber-query (bisa membawa token/action).
  if (url.pathname.indexOf('/api/') >= 0 || url.search) return;

  // Navigasi: jaringan dulu, fallback ke app shell tersimpan.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then(function (c) { c.put('index.html', copy); }); }
        return res;
      }).catch(function () { return caches.match('index.html').then(function (r) { return r || caches.match('./'); }); })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
        return res;
      });
    })
  );
});
