// Never cache navigation/auth responses: stale HTML can reference obsolete JS.
const CACHE_NAME = 'zrizin-v2';
const ASSETS = /\/assets\/[^/]+-[\w-]{6,}\.(js|css|woff2?|png|svg|webp)$/i;

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('zrizin-') && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request, { cache: 'no-cache' }).catch(() =>
      new Response('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Zrizin is offline</title><body style="font:16px system-ui;padding:24px"><h1>You are offline</h1><p>Reconnect to the internet and reload to continue.</p><button onclick="location.reload()">Try again</button></body></html>', {
        status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
      })
    ));
    return;
  }

  // Only immutable, fingerprinted build assets are cacheable.
  if (!ASSETS.test(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      try { await cache.put(request, response.clone()); } catch { /* Cache storage is optional. */ }
    }
    return response;
  })());
});
