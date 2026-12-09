'use client';

import { apiRequest } from './api-client';

interface PushCapabilitiesResponse {
  fcmConfigured: boolean;
  apnsKeyLoaded: boolean;
  apnsDirectReady: boolean;
  expoPushReady: boolean;
  webPushReady: boolean;
  vapidPublicKey: string | null;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isBrowserPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function isBrowserPushSubscribed(): Promise<boolean> {
  if (!isBrowserPushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    if (!reg) return false;
    const sub = await reg.pushManager.getSubscription();
    return Boolean(sub) && Notification.permission === 'granted';
  } catch {
    return false;
  }
}

export async function enableBrowserPushNotifications(): Promise<{
  ok: boolean;
  message: string;
}> {
  if (!isBrowserPushSupported()) {
    return { ok: false, message: 'This browser does not support Web Push notifications.' };
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission !== 'granted') {
    return {
      ok: false,
      message: 'Browser notification permission was denied. Enable notifications in browser site settings.',
    };
  }

  const caps = await apiRequest<PushCapabilitiesResponse>('/notifications/push/capabilities', {
    skipAuth: true,
  });

  if (!caps.webPushReady || !caps.vapidPublicKey) {
    return {
      ok: false,
      message: 'Web Push VAPID configuration is not active on the server yet.',
    };
  }

  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(caps.vapidPublicKey),
    });
  }

  const subscriptionJson = subscription.toJSON();
  await apiRequest('/notifications/devices/register', {
    method: 'POST',
    body: JSON.stringify({
      token: subscription.endpoint,
      tokenType: 'WEB_PUSH',
      platform: 'web',
      deviceId: `web-${navigator.userAgent.slice(0, 80)}`,
      subscription: subscriptionJson as unknown as Record<string, unknown>,
    }),
  });

  return {
    ok: true,
    message: 'Browser Push notifications enabled for this device!',
  };
}

export async function unregisterBrowserPushSubscription(): Promise<void> {
  if (!isBrowserPushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    if (!reg) return;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    await apiRequest('/notifications/devices/unregister', {
      method: 'POST',
      body: JSON.stringify({ token: sub.endpoint }),
    }).catch(() => undefined);
    await sub.unsubscribe().catch(() => false);
  } catch {
    // ignore cleanup errors
  }
}
