/*
 * 日常账本 — service worker
 * Caches only the static app shell. Ledger data lives in localStorage and is
 * never sent to any server.
 */
const CACHE_PREFIX = 'daily-ledger-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v2.0.0`;
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './core.js',
  './manifest.webmanifest',
  './assets/icons/favicon.svg',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/fonts/chakra-petch-400.woff2',
  './assets/fonts/chakra-petch-500.woff2',
  './assets/fonts/chakra-petch-600.woff2',
  './assets/fonts/chakra-petch-700.woff2',
  './assets/fonts/plex-mono-400.woff2',
  './assets/fonts/plex-mono-500.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => (key.startsWith(CACHE_PREFIX) || key.startsWith('deepblue-ledger-shell-')) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations are network-first so a fresh deployment is picked up when online.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put('./index.html', response.clone());
        }
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  const cacheFirst = /\.(?:woff2|png|svg)$/i.test(url.pathname);

  // Code and styles are network-first so a new deployment is picked up on reload.
  // Fonts and icons are content-immutable and can be served directly from cache.
  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cacheFirst && cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone());
      }
      return response;
    } catch {
      if (cached) return cached;
      return new Response('Offline and not cached.', { status: 503, statusText: 'Offline' });
    }
  })());
});
