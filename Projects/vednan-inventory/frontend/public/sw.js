/*
 * Service worker for the real app: makes it open quickly, shows offline.html when there is no
 * connection, and shows the notifications the server sends (backend/src/lib/push.ts), also when
 * the app is closed.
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

/* ---------- Notifications ---------- */

self.addEventListener('push', (event) => {
  let note = {};
  try {
    note = event.data?.json() ?? {};
  } catch {
    /* shown with the words below */
  }
  // Something must always be shown: an iPhone takes the permission back after a silent message.
  event.waitUntil(
    self.registration.showNotification(note.title ?? 'Vednan', {
      body: note.body ?? 'Something needs attention. Open the app to see it.',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      timestamp: note.at ?? Date.now(),
      data: { url: note.url ?? '/app' },
      actions: [
        { action: 'view', title: 'View now' },
        { action: 'dismiss', title: 'Dismiss' },
      ],
      ...(note.tag ? { tag: note.tag, renotify: true } : {}),
    }),
  );
});

async function show(path) {
  // Only pages of this app, whatever the message says.
  const url = new URL(path, self.location.origin);
  const page = url.origin === self.location.origin ? url.pathname + url.search : '/app';
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const open = windows.find((w) => w.visibilityState === 'visible') ?? windows[0];
  if (!open) return self.clients.openWindow(page);
  // The open app goes there by itself, so that it can ask first when something is being typed (lib/phone-alerts.ts).
  const shown = await open.focus().catch(() => open);
  shown.postMessage({ type: 'open-page', page });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action !== 'dismiss') event.waitUntil(show(event.notification.data?.url ?? '/app'));
});
