// Kumbh Sahayak — service worker
// Caches the app shell so the app opens instantly and works offline.
// Live data (crowd levels, SOS, broadcasts) still needs a network connection
// to reach the backend — this only makes the UI itself installable & offline-first.

const CACHE_VERSION = 'kumbh-sahayak-v1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Strategy:
// - App shell files: cache-first (instant load, works offline)
// - Everything else (fonts, API calls): network-first, falling back to cache if offline
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  const isShellFile = APP_SHELL.some((f) => url.pathname.endsWith(f.replace('./', '')));

  if (isShellFile) {
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req))
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        // opportunistically cache successful GETs for offline fallback
        if (req.method === 'GET' && res && res.status === 200) {
          const resClone = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, resClone));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
