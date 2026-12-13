/* Seminario Bíblico Logos — Service Worker Web Push Handler */
self.addEventListener('install', () => {
  if (typeof self.skipWaiting === 'function') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  if (self.clients && typeof self.clients.claim === 'function') {
    event.waitUntil(self.clients.claim());
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Seminario Bíblico Logos',
    body: 'Tienes una nueva notificación académica en tu portal.',
    url: '/',
    tab: 'dashboard',
    tag: 'sbl-general',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: typeof parsed.title === 'string' && parsed.title ? parsed.title : payload.title,
          body: typeof parsed.body === 'string' && parsed.body ? parsed.body : payload.body,
          url: typeof parsed.url === 'string' && parsed.url.startsWith('/') ? parsed.url : payload.url,
          tab: typeof parsed.tab === 'string' && parsed.tab ? parsed.tab : payload.tab,
          tag: typeof parsed.tag === 'string' && parsed.tag ? parsed.tag : payload.tag,
        };
      }
    } catch {
      try {
        const text = event.data.text();
        if (text) payload.body = text;
      } catch {
        // fallback al texto por defecto
      }
    }
  }

  const targetUrl = payload.tab ? `/?tab=${encodeURIComponent(payload.tab)}` : payload.url;

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag || 'sbl-notification',
      renotify: true,
      data: {
        url: targetUrl,
        tab: payload.tab || 'dashboard',
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification && event.notification.data ? event.notification.data : {};
  const targetTab = typeof notifData.tab === 'string' ? notifData.tab : 'dashboard';
  const relativeUrl =
    typeof notifData.url === 'string' && notifData.url.startsWith('/')
      ? notifData.url
      : `/?tab=${encodeURIComponent(targetTab)}`;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          client.focus();
          try {
            client.postMessage({ type: 'SBL_PUSH_NAVIGATE', tab: targetTab });
          } catch {
            // ignorar
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(relativeUrl);
      }
      return undefined;
    })
  );
});
