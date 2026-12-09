import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { io, Socket } from 'socket.io-client';
import { APP_CONFIG } from '@/constants/env';
import {
  pushLiveNotification,
  setSocketConnected,
} from '@/features/notifications/notificationSlice';
import { baseApi } from '@/services/api/baseApi';
import { store } from '@/store/store';
import type { CustomerNotification } from '@/types/api';

let activeSocket: Socket | null = null;
let handledInitialResponse = false;

const registeredPushTokens = new Map<
  string,
  { token: string; tokenType: 'EXPO' | 'FCM' | 'APNS'; platform: 'android' | 'ios' }
>();

const FALLBACK_EAS_PROJECT_ID = '5e6066b4-1f42-4d68-980a-b6959d736d81';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

function getEasProjectId(): string {
  const extra = (Constants.expoConfig?.extra ?? {}) as { eas?: { projectId?: string } };
  const easConfig = (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig;
  return extra.eas?.projectId || easConfig?.projectId || FALLBACK_EAS_PROJECT_ID;
}

function getDeviceIdentifier(): string {
  const brand = Device.brand || Platform.OS;
  const model = Device.modelId || Device.modelName || 'device';
  const osVer = Device.osVersion || String(Platform.Version);
  return `${brand}-${model}-${osVer}`.replace(/\s+/g, '_').slice(0, 120);
}

const ANDROID_IMPORTANCE_MAX: Notifications.AndroidImportance = 7;
const ANDROID_IMPORTANCE_DEFAULT: Notifications.AndroidImportance = 5;

export async function ensureAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync('samik_orders', {
      name: 'Orders, Payments & Delivery Updates',
      importance: ANDROID_IMPORTANCE_MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#0049C9',
      sound: 'default',
      enableVibrate: true,
      showBadge: true,
    });
    await Notifications.setNotificationChannelAsync('default', {
      name: 'General & Promotions',
      importance: ANDROID_IMPORTANCE_DEFAULT,
      vibrationPattern: [0, 180, 120, 180],
      lightColor: '#0049C9',
      sound: 'default',
      showBadge: true,
    });
  } catch {
    // Ignore on unsupported web/legacy targets
  }
}

export async function requestLocalNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    await ensureAndroidNotificationChannels();
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;
    const req = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    return req.granted;
  } catch {
    return false;
  }
}

async function postDeviceRegistration(
  accessToken: string,
  payload: {
    token: string;
    tokenType: 'EXPO' | 'FCM' | 'APNS';
    platform: 'android' | 'ios';
  },
): Promise<boolean> {
  const cacheKey = `${payload.tokenType}:${payload.token}`;
  if (registeredPushTokens.has(cacheKey)) {
    return true;
  }
  const appVersion = Constants.expoConfig?.version || '1.0.0';
  try {
    const res = await fetch(`${APP_CONFIG.apiUrl}/notifications/devices/register`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        token: payload.token,
        tokenType: payload.tokenType,
        platform: payload.platform,
        deviceId: getDeviceIdentifier(),
        appVersion,
      }),
    });
    if (res.ok) {
      registeredPushTokens.set(cacheKey, payload);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function registerForPushNotificationsAsync(accessToken: string): Promise<{
  granted: boolean;
  registeredCount: number;
  channels: string[];
  reason?: string;
}> {
  if (Platform.OS === 'web') {
    return {
      granted: false,
      registeredCount: 0,
      channels: [],
      reason: 'Use the web browser notification prompt on Shopixo Web.',
    };
  }

  const granted = await requestLocalNotificationPermission();
  if (!granted) {
    return {
      granted: false,
      registeredCount: 0,
      channels: [],
      reason: 'Push notification permission was denied by the OS.',
    };
  }

  if (!Device.isDevice) {
    return {
      granted: true,
      registeredCount: 0,
      channels: [],
      reason: 'Simulator/Emulator without physical push hardware cannot receive remote APNs/FCM tokens; Socket.IO live alerts remain active.',
    };
  }

  const platform: 'android' | 'ios' = Platform.OS === 'ios' ? 'ios' : 'android';
  const registeredChannels: string[] = [];

  try {
    const nativeTokenObj = await Notifications.getDevicePushTokenAsync();
    const nativeToken = typeof nativeTokenObj.data === 'string' ? nativeTokenObj.data.trim() : '';
    if (nativeToken) {
      const tokenType: 'FCM' | 'APNS' = platform === 'ios' ? 'APNS' : 'FCM';
      const ok = await postDeviceRegistration(accessToken, {
        token: nativeToken,
        tokenType,
        platform,
      });
      if (ok) registeredChannels.push(tokenType);
    }
  } catch {
    // Expected inside Expo Go without native Firebase/APNs binary entitlements
  }

  try {
    const projectId = getEasProjectId();
    if (projectId) {
      const expoTokenObj = await Notifications.getExpoPushTokenAsync({ projectId });
      const expoToken = typeof expoTokenObj.data === 'string' ? expoTokenObj.data.trim() : '';
      if (expoToken) {
        const ok = await postDeviceRegistration(accessToken, {
          token: expoToken,
          tokenType: 'EXPO',
          platform,
        });
        if (ok) registeredChannels.push('EXPO');
      }
    }
  } catch {
    // Fallback if EAS projectId push credentials are unavailable offline
  }

  return {
    granted: true,
    registeredCount: registeredChannels.length,
    channels: registeredChannels,
    reason:
      registeredChannels.length === 0
        ? 'OS permission granted, but remote push token was unavailable on this runtime.'
        : undefined,
  };
}

export async function unregisterCurrentDevicePushToken(
  accessToken?: string | null,
): Promise<void> {
  const entries = Array.from(registeredPushTokens.values());
  registeredPushTokens.clear();
  if (!accessToken || entries.length === 0) return;

  await Promise.all(
    entries.map(async (entry) => {
      try {
        await fetch(`${APP_CONFIG.apiUrl}/notifications/devices/unregister`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            token: entry.token,
            deviceId: getDeviceIdentifier(),
          }),
        });
      } catch {
        // Ignore network errors during sign-out cleanup
      }
    }),
  );
}

export function getRegisteredPushSummary(): {
  channels: string[];
  tokenCount: number;
  isPhysicalDevice: boolean;
} {
  const entries = Array.from(registeredPushTokens.values());
  return {
    channels: Array.from(new Set(entries.map((e) => e.tokenType))),
    tokenCount: entries.length,
    isPhysicalDevice: Boolean(Device.isDevice),
  };
}

export function resolveNotificationRoute(data?: Record<string, unknown> | null): string {
  if (!data) return '/notifications';
  const orderId = typeof data.orderId === 'string' ? data.orderId : undefined;
  const returnId =
    typeof data.returnRequestId === 'string'
      ? data.returnRequestId
      : typeof data.returnId === 'string'
        ? data.returnId
        : undefined;
  const ticketId = typeof data.ticketId === 'string' ? data.ticketId : undefined;
  const productId = typeof data.productId === 'string' ? data.productId : undefined;
  const explicitRoute =
    typeof data.route === 'string'
      ? data.route
      : typeof data.url === 'string' && data.url.startsWith('/')
        ? data.url
        : undefined;

  if (explicitRoute) return explicitRoute;
  if (orderId) return `/orders/${orderId}`;
  if (returnId) return `/returns/${returnId}`;
  if (ticketId) return `/support/${ticketId}`;
  if (productId) return `/products/${productId}`;
  return '/notifications';
}

export function attachPushNotificationListeners(onNavigate: (route: string) => void): () => void {
  if (Platform.OS === 'web') {
    return () => {};
  }

  const receivedSub = Notifications.addNotificationReceivedListener(() => {
    store.dispatch(baseApi.util.invalidateTags(['Notifications', 'Orders', 'Returns', 'Payments']));
  });

  const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
    const data = response?.notification?.request?.content?.data as
      | Record<string, unknown>
      | undefined;
    store.dispatch(baseApi.util.invalidateTags(['Notifications', 'Orders', 'Returns', 'Payments']));
    onNavigate(resolveNotificationRoute(data));
  });

  if (!handledInitialResponse) {
    handledInitialResponse = true;
    void Notifications.getLastNotificationResponseAsync()
      .then((initialResponse) => {
        if (!initialResponse) return;
        const data = initialResponse?.notification?.request?.content?.data as
          | Record<string, unknown>
          | undefined;
        onNavigate(resolveNotificationRoute(data));
      })
      .catch(() => {});
  }

  return () => {
    receivedSub.remove();
    responseSub.remove();
  };
}

export function connectRealtimeNotifications(
  accessToken: string,
  enableLocalBanner = true,
): () => void {
  disconnectRealtimeNotifications();

  const socket = io(`${APP_CONFIG.socketUrl}${APP_CONFIG.socketNamespace}`, {
    auth: { token: accessToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1500,
    reconnectionAttempts: 10,
  });

  activeSocket = socket;

  socket.on('connect', () => {
    store.dispatch(setSocketConnected(true));
  });

  socket.on('disconnect', () => {
    store.dispatch(setSocketConnected(false));
  });

  socket.on('notification', async (payload: CustomerNotification) => {
    if (!payload || !payload._id) return;
    store.dispatch(pushLiveNotification(payload));
    store.dispatch(baseApi.util.invalidateTags(['Notifications', 'Orders', 'Returns', 'Payments']));

    if (enableLocalBanner && Platform.OS !== 'web') {
      try {
        await ensureAndroidNotificationChannels();
        const perm = await Notifications.getPermissionsAsync();
        if (perm.granted) {
          await Notifications.scheduleNotificationAsync({
            content: {
              title: payload.title,
              body: payload.body,
              sound: 'default',
              data: {
                ...(payload.metadata || {}),
                notificationId: payload._id,
              },
            },
            trigger:
              Platform.OS === 'android'
                ? ({ channelId: 'samik_orders' } as Notifications.NotificationTriggerInput)
                : null,
          });
        }
      } catch {
        // Ignore if native notification API unavailable on simulator/host
      }
    }
  });

  return () => {
    disconnectRealtimeNotifications();
  };
}

export function disconnectRealtimeNotifications(): void {
  if (activeSocket) {
    activeSocket.removeAllListeners();
    activeSocket.disconnect();
    activeSocket = null;
  }
  store.dispatch(setSocketConnected(false));
}
