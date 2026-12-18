const CACHE_NAME = 'aether-os-v3';
const MAX_CACHE_ENTRIES = 80;
const MAX_CACHE_BYTES = 40 * 1024 * 1024;
let pruning = Promise.resolve();

async function pruneCacheNow() {
  const cache = await caches.open(CACHE_NAME);
  const keys = await cache.keys();
  const entries = [];
  let totalBytes = 0;
  for (const key of keys) {
    const response = await cache.match(key);
    if (!response) continue;
    const bytes = (await response.clone().blob()).size;
    entries.push({ key, bytes });
    totalBytes += bytes;
  }

  while (
    entries.length > MAX_CACHE_ENTRIES ||
    totalBytes > MAX_CACHE_BYTES
  ) {
    const oldest = entries.shift();
    if (!oldest) break;
    await cache.delete(oldest.key);
    totalBytes -= oldest.bytes;
  }
}

function pruneCache() {
  pruning = pruning.then(pruneCacheNow).catch((error) => {
    console.warn('[Aether SW] Cache pruning failed', error);
  });
  return pruning;
}

async function cacheResponse(request, response) {
  if (!response.ok || response.type !== 'basic') return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
    await pruneCache();
  } catch (error) {
    console.warn('[Aether SW] Cache write failed', error);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(['/', '/manifest.webmanifest'])),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('aether-os-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname === '/api' ||
    url.pathname.startsWith('/api/') ||
    url.search ||
    req.headers.has('authorization')
  ) {
    return;
  }

  if (url.pathname === '/' || url.pathname === '/index.html') {
    event.respondWith(
      fetch(req)
        .then((response) => {
          void cacheResponse(req, response);
          return response;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('/'))),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((response) => {
          void cacheResponse(req, response);
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
