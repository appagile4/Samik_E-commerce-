/* global firebase, importScripts */

function resolveSafeInternalRoute(rawUrl, fallback = '/notifications') {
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

function resolveSafeImageUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function extractNotificationMeta(notificationData) {
  const fcmInternal = notificationData && notificationData.FCM_MSG;
  if (fcmInternal && typeof fcmInternal === 'object') {
    const data = fcmInternal.data || {};
    const link = (fcmInternal.fcmOptions && fcmInternal.fcmOptions.link) || data.actionUrl || data.url;
    return {
      actionUrl: resolveSafeInternalRoute(link, '/notifications'),
      notificationId: data.notificationId || '',
      eventId: data.eventId || '',
    };
  }
  const direct = notificationData || {};
  return {
    actionUrl: resolveSafeInternalRoute(direct.actionUrl || direct.url, '/notifications'),
    notificationId: direct.notificationId || '',
    eventId: direct.eventId || '',
  };
}

// Register click handler prior to loading Firebase compat SW SDK so custom safe routing &
// existing-tab navigation always take precedence without opening duplicate windows or foreign redirects.
self.addEventListener('notificationclick', (event) => {
  event.stopImmediatePropagation();
  event.notification.close();

  const meta = extractNotificationMeta(event.notification && event.notification.data);
  const targetPath = meta.actionUrl;
  const targetFullUrl = new URL(targetPath, self.location.origin).toString();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if ('url' in client && client.url.startsWith(self.location.origin)) {
          try {
            if ('focus' in client) {
              await client.focus();
            }
            if ('navigate' in client) {
              await client.navigate(targetFullUrl);
            }
            client.postMessage({
              type: 'SHOPIXO_NOTIFICATION_CLICK',
              notificationId: meta.notificationId,
              eventId: meta.eventId,
              actionUrl: targetPath,
            });
            return client;
          } catch {
            // fallback to openWindow below
          }
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetFullUrl);
      }
      return undefined;
    }),
  );
});

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        client.postMessage({ type: 'SHOPIXO_PUSH_SUBSCRIPTION_CHANGED' });
      }
    }),
  );
});

try {
  importScripts(
    '/firebase-vendor/firebase-app-compat.js',
    '/firebase-vendor/firebase-messaging-compat.js',
  );

  const params = new URLSearchParams(self.location.search || '');
  const rawConfig = params.get('config');
  if (rawConfig && typeof firebase !== 'undefined') {
    const parsedConfig = JSON.parse(rawConfig);
    if (
      parsedConfig &&
      parsedConfig.apiKey &&
      parsedConfig.projectId &&
      parsedConfig.messagingSenderId &&
      parsedConfig.appId
    ) {
      if (!firebase.apps || firebase.apps.length === 0) {
        firebase.initializeApp(parsedConfig);
      }
      const messaging = firebase.messaging();
      messaging.onBackgroundMessage((payload) => {
        // When an external FCM payload includes a `notification` block, Firebase SW auto-displays it.
        // Skip calling showNotification here to prevent duplicate OS banners.
        if (payload && payload.notification) {
          return Promise.resolve();
        }
        const data = (payload && payload.data) || {};
        const title = data.title || 'Samik Shopping Update';
        const body = data.body || '';
        const actionUrl = resolveSafeInternalRoute(data.actionUrl || data.url, '/notifications');
        const tag = data.eventId || data.notificationId || 'shopixo-web-push';
        const icon =
          typeof data.icon === 'string' && data.icon.startsWith('/') && !data.icon.startsWith('//')
            ? data.icon
            : '/samik-icon.png';
        const badge = '/samik-badge.png';
        const image = resolveSafeImageUrl(data.imageUrl);

        return self.registration.showNotification(title, {
          body,
          tag,
          renotify: false,
          icon,
          badge,
          ...(image ? { image } : {}),
          requireInteraction: data.priority === 'URGENT',
          data: {
            ...data,
            actionUrl,
          },
        });
      });
    }
  }
} catch {
  // SW stays safe even if opened directly without config query string
}
