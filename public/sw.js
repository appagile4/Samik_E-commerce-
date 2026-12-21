function resolveSafePath(rawUrl, fallback = '/notifications') {
  if (typeof rawUrl !== 'string') return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return fallback;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    return fallback;
  }
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? fallback : trimmed;
  }
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin === self.location.origin) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'Samik Shopping Notification', body: event.data.text() };
  }

  const title = payload.title || 'Samik Shopping Notification';
  const body = payload.body || '';
  const data = payload.data || {};
  const tag = payload.tag || data.eventId || data.notificationId || 'shopixo-alert';
  const actionUrl = resolveSafePath(data.actionUrl || data.url, '/notifications');

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const hasVisible = clientList.some((c) => c.visibilityState === 'visible');
      if (hasVisible) {
        for (const client of clientList) {
          client.postMessage({
            type: 'SHOPIXO_LEGACY_PUSH_FOREGROUND',
            payload: { title, body, data: { ...data, actionUrl } },
          });
        }
        return undefined;
      }
      return self.registration.showNotification(title, {
        body,
        tag,
        renotify: false,
        icon: payload.icon || '/samik-icon.png',
        badge: payload.badge || '/samik-badge.png',
        ...(payload.image ? { image: payload.image } : {}),
        data: { ...data, actionUrl },
      });
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const fallback = data.ticketId ? '/support' : data.orderId ? '/account?tab=orders' : '/notifications';
  const targetUrl = resolveSafePath(data.actionUrl || data.url, fallback);
  const fullTargetUrl = new URL(targetUrl, self.location.origin).toString();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          await client.focus();
          if ('navigate' in client) {
            await client.navigate(fullTargetUrl);
          }
          client.postMessage({
            type: 'SHOPIXO_NOTIFICATION_CLICK',
            notificationId: data.notificationId || '',
            actionUrl: targetUrl,
          });
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullTargetUrl);
      }
      return undefined;
    }),
  );
});
