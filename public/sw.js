self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'Shopixo Notification', body: event.data.text() };
  }

  const title = payload.title || 'Shopixo Notification';
  const body = payload.body || '';
  const data = payload.data || {};
  const tag = payload.tag || data.notificationId || 'shopixo-alert';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      icon: '/favicon.ico',
      badge: '/favicon.ico',
      data,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  let targetUrl = '/notifications';
  if (typeof data.url === 'string' && data.url.startsWith('/')) {
    targetUrl = data.url;
  } else if (data.orderId) {
    targetUrl = '/account?tab=orders';
  } else if (data.ticketId) {
    targetUrl = '/support';
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
