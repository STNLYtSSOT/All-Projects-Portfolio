/*
 * Service worker for the real app: makes it open quickly, and shows offline.html when there
 * is no connection.
 *
 * It keeps only the app's own code and pictures. Anything else, above all /api with the
 * clinic's records and sign-in, is never looked at here: it goes straight to the server and
 * nothing of it is stored on the device.
 */
const CACHE = 'vednan-files-1';
const OFFLINE = '/offline.html';
/** Files whose name changes whenever their content does, so a kept copy is never out of date. */
const BUILT = '/assets/';
const PICTURES = ['/icons/', '/images/'];
/** Enough for two releases; older files make room. */
const MOST = 150;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([OFFLINE, '/icons/icon-192.png']))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function keep(request, response) {
  // A missing file is answered with the app's own page, which must not be kept in its place.
  if (!response.ok || (response.headers.get('content-type') ?? '').includes('text/html')) return;
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
  const kept = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith(BUILT));
  await Promise.all(kept.slice(0, Math.max(0, kept.length - MOST)).map((r) => cache.delete(r)));
}

async function fromNetwork(event) {
  const response = await fetch(event.request);
  event.waitUntil(keep(event.request, response.clone()));
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (url.pathname.startsWith('/api')) return;
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE)));
  } else if (url.pathname.startsWith(BUILT)) {
    event.respondWith(caches.match(request).then((kept) => kept ?? fromNetwork(event)));
  } else if (PICTURES.some((p) => url.pathname.startsWith(p))) {
    // Pictures keep their name when replaced, so the newest wins while there is a connection.
    event.respondWith(fromNetwork(event).catch(() => caches.match(request).then((kept) => kept ?? Response.error())));
  }
});
