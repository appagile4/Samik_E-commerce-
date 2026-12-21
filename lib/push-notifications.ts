'use client';

import { apiRequest } from './api-client';
import {
  deactivateFirebaseWebPushToken,
  detectWebPushEnvironment,
  fetchBackendPushCapabilities,
  getBrowserDeviceMetadata,
  syncFirebaseWebPushToken,
  type WebPushEnvironmentState,
} from './firebase/messaging';
import { resolveFirebaseRuntimeConfig } from './firebase/config';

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
  return detectWebPushEnvironment().supported;
}

export function getBrowserPushEnvironment(): WebPushEnvironmentState {
  return detectWebPushEnvironment();
}

export async function isBrowserPushSubscribed(): Promise<boolean> {
  const envState = detectWebPushEnvironment();
  if (!envState.supported || envState.permission !== 'granted') return false;
  try {
    const fcmReg = await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js');
    if (fcmReg) {
      const fcmSub = await fcmReg.pushManager.getSubscription();
      if (fcmSub) return true;
    }
    const legacyReg = await navigator.serviceWorker.getRegistration('/sw.js');
    if (legacyReg) {
      const legacySub = await legacyReg.pushManager.getSubscription();
      if (legacySub) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function enableBrowserPushNotifications(): Promise<{
  ok: boolean;
  permission?: NotificationPermission | 'unsupported';
  message: string;
}> {
  const envState = detectWebPushEnvironment();
  if (!envState.supported) {
    return {
      ok: false,
      permission: envState.permission,
      message: envState.reason || 'This browser does not support Web Push notifications.',
    };
  }

  // Prefer Firebase Cloud Messaging (FCM Web SDK)
  const fcmRes = await syncFirebaseWebPushToken({ requestPermission: true });
  if (fcmRes.ok || !fcmRes.usedFallback) {
    return {
      ok: fcmRes.ok,
      permission: fcmRes.permission,
      message: fcmRes.message,
    };
  }

  // Graceful fallback to legacy Web Push VAPID SW if Firebase client env is not yet populated
  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission !== 'granted') {
    return {
      ok: false,
      permission,
      message: 'Browser notification permission was denied. Enable notifications in browser site settings.',
    };
  }

  const caps = await fetchBackendPushCapabilities();
  const runtimeCfg = resolveFirebaseRuntimeConfig(caps?.fcmWebVapidKey);
  if (!caps?.legacyWebPushReady || !caps.vapidPublicKey) {
    return {
      ok: false,
      permission,
      message: `Firebase Web SDK not configured (${runtimeCfg.missingFields.join(', ')}).`,
    };
  }

  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(caps.vapidPublicKey),
    });
  }

  const meta = getBrowserDeviceMetadata();
  const subscriptionJson = subscription.toJSON();
  await apiRequest('/notifications/devices/register', {
    method: 'POST',
    body: JSON.stringify({
      token: subscription.endpoint,
      tokenType: 'WEB_PUSH',
      platform: 'web',
      deviceId: meta.deviceId,
      browserName: meta.browserName,
      osName: meta.osName,
      deviceName: meta.deviceName,
      userAgent: meta.userAgent,
      subscription: subscriptionJson as unknown as Record<string, unknown>,
    }),
  });

  return {
    ok: true,
    permission: 'granted',
    message: `Browser Push enabled on ${meta.browserName} (${meta.osName}).`,
  };
}

/**
 * Quietly binds/refreshes an already-granted browser FCM token for the currently signed-in user
 * without ever popping up a browser permission prompt.
 */
export async function syncGrantedBrowserPushSubscription(): Promise<void> {
  const envState = detectWebPushEnvironment();
  if (!envState.supported || envState.permission !== 'granted') return;
  await syncFirebaseWebPushToken({ requestPermission: false }).catch(() => undefined);
}

export async function unregisterBrowserPushSubscription(revokeBrowserToken = false): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    await deactivateFirebaseWebPushToken(revokeBrowserToken);

    if ('serviceWorker' in navigator && 'PushManager' in window) {
      const legacyReg = await navigator.serviceWorker.getRegistration('/sw.js');
      const legacySub = await legacyReg?.pushManager.getSubscription();
      if (legacySub) {
        await apiRequest('/notifications/devices/unregister', {
          method: 'POST',
          body: JSON.stringify({ token: legacySub.endpoint }),
        }).catch(() => undefined);
        if (revokeBrowserToken) {
          await legacySub.unsubscribe().catch(() => false);
        }
      }
    }
  } catch {
    // ignore cleanup errors on logout
  }
}
