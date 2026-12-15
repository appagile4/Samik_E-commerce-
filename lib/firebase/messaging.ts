'use client';

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported,
  onMessage,
  type Messaging,
  type MessagePayload,
} from 'firebase/messaging';
import { apiRequest } from '@/lib/api-client';
import {
  buildFirebaseServiceWorkerUrl,
  resolveFirebaseRuntimeConfig,
  resolveSafeNotificationRoute,
  type FirebaseWebClientConfig,
} from './config';

export interface BackendPushCapabilities {
  fcmConfigured: boolean;
  fcmProjectId?: string | null;
  fcmWebPushReady?: boolean;
  fcmWebVapidKey?: string | null;
  apnsKeyLoaded: boolean;
  apnsDirectReady: boolean;
  expoPushReady: boolean;
  webPushReady: boolean;
  legacyWebPushReady?: boolean;
  vapidPublicKey: string | null;
}

export interface BrowserDeviceMetadata {
  deviceId: string;
  browserName: string;
  osName: string;
  deviceName: string;
  userAgent: string;
}

export interface WebPushEnvironmentState {
  supported: boolean;
  secureContext: boolean;
  permission: NotificationPermission | 'unsupported';
  requiresIosHomeScreenInstall: boolean;
  reason?: string;
}

const DEVICE_ID_STORAGE_KEY = 'shopixo_web_device_id_v1';
const CACHED_TOKEN_PREFIX = 'shopixo_fcm_web_token_v1:';
const RECENT_SEEN_MAP = new Map<string, number>();

export function claimNotificationDisplaySlot(key?: string | null): boolean {
  if (!key) return true;
  const now = Date.now();
  for (const [k, expiresAt] of RECENT_SEEN_MAP.entries()) {
    if (expiresAt <= now) RECENT_SEEN_MAP.delete(k);
  }
  const existing = RECENT_SEEN_MAP.get(key);
  if (existing && existing > now) {
    return false;
  }
  RECENT_SEEN_MAP.set(key, now + 5 * 60 * 1000);
  return true;
}

export function detectWebPushEnvironment(): WebPushEnvironmentState {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      secureContext: false,
      permission: 'unsupported',
      requiresIosHomeScreenInstall: false,
      reason: 'Browser environment unavailable.',
    };
  }

  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/i.test(ua) && !(window as unknown as { MSStream?: unknown }).MSStream;
  const isStandalone =
    Boolean((navigator as unknown as { standalone?: boolean }).standalone) ||
    window.matchMedia?.('(display-mode: standalone)').matches;

  const isLocalhost =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const secureContext = Boolean(window.isSecureContext || isLocalhost);

  if (isIos && !isStandalone) {
    return {
      supported: false,
      secureContext,
      permission: 'Notification' in window ? Notification.permission : 'unsupported',
      requiresIosHomeScreenInstall: true,
      reason:
        'On iPhone/iPad Safari, tap Share -> Add to Home Screen and open Samik from your Home Screen to enable Web Push alerts.',
    };
  }

  if (!secureContext) {
    return {
      supported: false,
      secureContext: false,
      permission: 'Notification' in window ? Notification.permission : 'unsupported',
      requiresIosHomeScreenInstall: false,
      reason: 'Web Push requires HTTPS (or localhost during development).',
    };
  }

  if (
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return {
      supported: false,
      secureContext,
      permission: 'unsupported',
      requiresIosHomeScreenInstall: false,
      reason: 'This browser does not support Web Push / Service Worker APIs.',
    };
  }

  return {
    supported: true,
    secureContext: true,
    permission: Notification.permission,
    requiresIosHomeScreenInstall: false,
  };
}

export function getBrowserDeviceMetadata(): BrowserDeviceMetadata {
  if (typeof window === 'undefined') {
    return {
      deviceId: 'web-ssr',
      browserName: 'Server',
      osName: 'Unknown',
      deviceName: 'Web',
      userAgent: '',
    };
  }

  let deviceId = '';
  try {
    deviceId = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY) || '';
    if (!deviceId) {
      deviceId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `web-${crypto.randomUUID()}`
          : `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, deviceId);
    }
  } catch {
    deviceId = `web-${(navigator.userAgent || 'browser').slice(0, 48)}`;
  }

  const ua = navigator.userAgent || '';
  let browserName = 'Web Browser';
  if (/Edg\//i.test(ua)) browserName = 'Microsoft Edge';
  else if (/OPR\//i.test(ua)) browserName = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browserName = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browserName = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browserName = 'Apple Safari';

  let osName = 'Unknown OS';
  if (/Windows NT/i.test(ua)) osName = 'Windows';
  else if (/Android/i.test(ua)) osName = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) osName = 'iOS / iPadOS';
  else if (/Mac OS X/i.test(ua)) osName = 'macOS';
  else if (/Linux/i.test(ua)) osName = 'Linux';

  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  return {
    deviceId,
    browserName,
    osName,
    deviceName: `${browserName} on ${osName} (${isMobile ? 'Mobile Web' : 'Desktop'})`,
    userAgent: ua.slice(0, 280),
  };
}

let cachedApp: FirebaseApp | null = null;
let cachedMessaging: Messaging | null = null;

function getOrInitFirebaseApp(config: FirebaseWebClientConfig): FirebaseApp {
  if (cachedApp) return cachedApp;
  const existing = getApps().find((a) => a.name === '[DEFAULT]') || getApps()[0];
  cachedApp = existing || getApps().length > 0 ? getApp() : initializeApp(config);
  return cachedApp;
}

export async function getFirebaseMessagingClient(
  config: FirebaseWebClientConfig,
): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  const supported = await isSupported().catch(() => false);
  if (!supported) return null;
  const app = getOrInitFirebaseApp(config);
  if (!cachedMessaging) {
    cachedMessaging = getMessaging(app);
  }
  return cachedMessaging;
}

export async function fetchBackendPushCapabilities(): Promise<BackendPushCapabilities | null> {
  try {
    return await apiRequest<BackendPushCapabilities>('/notifications/push/capabilities', {
      skipAuth: true,
    });
  } catch {
    return null;
  }
}

export async function registerFirebaseServiceWorker(
  config: FirebaseWebClientConfig,
): Promise<ServiceWorkerRegistration> {
  const swUrl = buildFirebaseServiceWorkerUrl(config);
  const existing = await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js');
  if (existing && existing.active?.scriptURL?.includes('config=')) {
    return existing;
  }
  const reg = await navigator.serviceWorker.register(swUrl, { scope: '/' });
  await navigator.serviceWorker.ready;
  return reg;
}

function getCachedBrowserFcmToken(deviceId: string): string | null {
  try {
    return window.localStorage.getItem(`${CACHED_TOKEN_PREFIX}${deviceId}`);
  } catch {
    return null;
  }
}

function setCachedBrowserFcmToken(deviceId: string, token: string | null) {
  try {
    const key = `${CACHED_TOKEN_PREFIX}${deviceId}`;
    if (!token) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, token);
  } catch {
    // ignore storage limits
  }
}

export async function syncFirebaseWebPushToken(options: {
  requestPermission: boolean;
}): Promise<{
  ok: boolean;
  usedFallback?: boolean;
  permission?: NotificationPermission | 'unsupported';
  tokenRegistered?: boolean;
  message: string;
}> {
  const envState = detectWebPushEnvironment();
  if (!envState.supported) {
    return {
      ok: false,
      permission: envState.permission,
      message: envState.reason || 'Browser Web Push is unsupported on this device.',
    };
  }

  const caps = await fetchBackendPushCapabilities();
  const runtimeCfg = resolveFirebaseRuntimeConfig(caps?.fcmWebVapidKey);
  if (!runtimeCfg.configured || !runtimeCfg.firebaseConfig || !runtimeCfg.vapidKey) {
    return {
      ok: false,
      usedFallback: Boolean(caps?.legacyWebPushReady),
      permission: Notification.permission,
      message: `Firebase Web SDK config incomplete (${runtimeCfg.missingFields.join(', ')}).`,
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    if (!options.requestPermission) {
      return {
        ok: false,
        permission,
        message: 'Notification permission has not been granted yet.',
      };
    }
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return {
      ok: false,
      permission,
      message:
        'Browser notification permission is blocked or dismissed. Allow notifications in browser site settings to receive alerts.',
    };
  }

  if (caps && !caps.fcmConfigured) {
    return {
      ok: false,
      permission,
      message: 'Backend Firebase Admin SDK credentials are not configured on the server.',
    };
  }

  const messaging = await getFirebaseMessagingClient(runtimeCfg.firebaseConfig);
  if (!messaging) {
    return {
      ok: false,
      permission,
      message: 'Firebase Cloud Messaging SDK is not supported in this browser.',
    };
  }

  const swReg = await registerFirebaseServiceWorker(runtimeCfg.firebaseConfig);
  const fcmToken = await getToken(messaging, {
    vapidKey: runtimeCfg.vapidKey,
    serviceWorkerRegistration: swReg,
  });

  if (!fcmToken) {
    return {
      ok: false,
      permission,
      message: 'Could not generate a browser FCM registration token.',
    };
  }

  const meta = getBrowserDeviceMetadata();
  const previousToken = getCachedBrowserFcmToken(meta.deviceId);

  if (previousToken && previousToken !== fcmToken) {
    await apiRequest('/notifications/devices/refresh-token', {
      method: 'POST',
      body: JSON.stringify({
        oldToken: previousToken,
        newToken: fcmToken,
        tokenType: 'FCM',
        platform: 'web',
        deviceId: meta.deviceId,
        browserName: meta.browserName,
        osName: meta.osName,
        deviceName: meta.deviceName,
        userAgent: meta.userAgent,
      }),
    });
  } else {
    await apiRequest('/notifications/devices/register', {
      method: 'POST',
      body: JSON.stringify({
        token: fcmToken,
        tokenType: 'FCM',
        platform: 'web',
        deviceId: meta.deviceId,
        browserName: meta.browserName,
        osName: meta.osName,
        deviceName: meta.deviceName,
        userAgent: meta.userAgent,
      }),
    });
  }

  setCachedBrowserFcmToken(meta.deviceId, fcmToken);
  return {
    ok: true,
    permission: 'granted',
    tokenRegistered: true,
    message: `Web Push enabled cleanly on ${meta.browserName} (${meta.osName}).`,
  };
}

export async function deactivateFirebaseWebPushToken(revokeFcmToken = false): Promise<void> {
  if (typeof window === 'undefined') return;
  const meta = getBrowserDeviceMetadata();
  const cachedToken = getCachedBrowserFcmToken(meta.deviceId);

  try {
    await apiRequest('/notifications/devices/unregister', {
      method: 'POST',
      body: JSON.stringify({
        ...(cachedToken ? { token: cachedToken } : {}),
        deviceId: meta.deviceId,
      }),
    }).catch(() => undefined);

    if (revokeFcmToken) {
      const caps = await fetchBackendPushCapabilities();
      const runtimeCfg = resolveFirebaseRuntimeConfig(caps?.fcmWebVapidKey);
      if (runtimeCfg.firebaseConfig) {
        const messaging = await getFirebaseMessagingClient(runtimeCfg.firebaseConfig);
        if (messaging) {
          await deleteToken(messaging).catch(() => false);
        }
      }
    }
  } finally {
    setCachedBrowserFcmToken(meta.deviceId, null);
  }
}

export interface ForegroundNotificationItem {
  notificationId: string;
  eventId?: string;
  title: string;
  body: string;
  actionUrl: string;
  category?: string;
  priority?: string;
  imageUrl?: string;
}

export async function subscribeFirebaseForegroundMessages(
  onNotification: (item: ForegroundNotificationItem) => void,
): Promise<() => void> {
  if (typeof window === 'undefined') return () => {};
  const envState = detectWebPushEnvironment();
  if (!envState.supported || Notification.permission !== 'granted') {
    return () => {};
  }

  const caps = await fetchBackendPushCapabilities();
  const runtimeCfg = resolveFirebaseRuntimeConfig(caps?.fcmWebVapidKey);
  if (!runtimeCfg.configured || !runtimeCfg.firebaseConfig) {
    return () => {};
  }

  const messaging = await getFirebaseMessagingClient(runtimeCfg.firebaseConfig);
  if (!messaging) return () => {};

  return onMessage(messaging, (payload: MessagePayload) => {
    const data = payload.data || {};
    const dedupeKey = data.eventId || data.notificationId;
    if (!claimNotificationDisplaySlot(dedupeKey)) {
      return;
    }

    const title = data.title || payload.notification?.title || 'Samik Shopping';
    const body = data.body || payload.notification?.body || '';
    const actionUrl = resolveSafeNotificationRoute(
      data.actionUrl || data.url || payload.fcmOptions?.link,
      '/notifications',
    );

    onNotification({
      notificationId: data.notificationId || `fcm-${Date.now()}`,
      eventId: data.eventId,
      title,
      body,
      actionUrl,
      category: data.category,
      priority: data.priority,
      imageUrl: data.imageUrl || payload.notification?.image,
    });
  });
}
