// Shows Quadra notifications while the app is closed. It deliberately does no
// caching, so it can never serve an old version of the site.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let alert = {};
  try {
    alert = event.data ? event.data.json() : {};
  } catch {
    // Still show something: browsers withdraw permission from silent pushes.
  }
  event.waitUntil(self.registration.showNotification(alert.title || 'Quadra Assets', {
    body: alert.body || 'You have a new notification.',
    icon: '/icon-192.png',
    tag: alert.id,
    data: { id: alert.id },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const id = event.notification.data && event.notification.data.id;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (windows.length > 0) {
      const target = windows.find(w => w.focused) || windows[0];
      await target.focus();
      if (id) target.postMessage({ type: 'open-notification', id });
      return;
    }
    await self.clients.openWindow(id ? `/?notification=${encodeURIComponent(id)}` : '/');
  })());
});
