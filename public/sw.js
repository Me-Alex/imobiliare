/* HQS Imobiliare service worker (Phase 8 slice 2).
 * Conservative: static assets cache-first, navigations network-first
 * with /offline fallback, API/auth/account never cached.
 * Policy source of truth: src/lib/pwa.ts (test asserts agreement). */
const SW_VERSION = 'v1';
const STATIC_CACHE = `hqs-static-${SW_VERSION}`;
const OFFLINE_URL = '/offline';
const NEVER_CACHE_PREFIXES = ['/api/', '/cont', '/admin', '/login'];
const PRECACHE_URLS = [OFFLINE_URL, '/icons/icon-192.png', '/icons/icon-512.png', '/logo.svg'];
const STATIC_EXTENSIONS = ['.js', '.css', '.woff', '.woff2', '.ttf', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico'];

function isNeverCachePath(pathname) {
  return NEVER_CACHE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`),
  );
}

function isStaticAssetPath(pathname) {
  if (pathname.startsWith('/_next/static/')) return true;
  if (pathname.startsWith('/icons/') || pathname.startsWith('/fonts/')) return true;
  const lower = pathname.toLowerCase();
  return STATIC_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_URLS)),
  );
  // No skipWaiting here: updates wait for the user's confirmation
  // via the update prompt (SKIP_WAITING message below).
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== STATIC_CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isNeverCachePath(url.pathname)) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        caches.match(OFFLINE_URL).then(
          (cached) =>
            cached ||
            new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } }),
        ),
      ),
    );
    return;
  }

  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(req, copy));
          }
          return response;
        });
      }),
    );
  }
  // Everything else: default network handling, nothing cached.
});
