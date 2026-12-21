import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import type * as NotificationsModule from 'expo-notifications';
import { Platform } from 'react-native';
import { io, Socket } from 'socket.io-client';
import { APP_CONFIG } from '@/constants/env';
import { sessionExpired } from '@/features/auth/authSlice';
import {
  pushLiveNotification,
  setSocketConnected,
} from '@/features/notifications/notificationSlice';
import { baseApi } from '@/services/api/baseApi';
import { store } from '@/store/store';
import type { CustomerNotification } from '@/types/api';

type ExpoNotifications = typeof NotificationsModule;

let activeSocket: Socket | null = null;
let handledInitialResponse = false;
let activePushAccessToken: string | null = null;
let lastNativeToken: string | null = null;
let notificationsModuleCache: ExpoNotifications | null = null;
let notificationsModulePromise: Promise<ExpoNotifications | null> | null = null;
let notificationHandlerConfigured = false;
const recentRemotePushIds = new Set<string>();

export interface PushRegistrationResult {
  granted: boolean;
  registeredCount: number;
  channels: string[];
  reason?: string;
}

let registerInFlight: Promise<PushRegistrationResult> | null = null;

const registeredPushTokens = new Map<
  string,
  { token: string; tokenType: 'EXPO' | 'FCM' | 'APNS'; platform: 'android' | 'ios' }
>();

const FALLBACK_EAS_PROJECT_ID = '5e6066b4-1f42-4d68-980a-b6959d736d81';

function rememberRemotePushId(rawId?: unknown): void {
  if (typeof rawId !== 'string' || !rawId.trim()) return;
  const id = rawId.trim();
  recentRemotePushIds.add(id);
  setTimeout(() => {
    recentRemotePushIds.delete(id);
  }, 20_000);
}

/**
 * Lazy-loads `expo-notifications` across mobile runtimes (Expo Go + Development/Release builds)
 * so foreground banners, device OS notification tray alerts, and Expo Push work on Android & iOS.
 */
async function loadNotificationsModule(): Promise<ExpoNotifications | null> {
  if (Platform.OS === 'web') {
    return null;
  }
  if (notificationsModuleCache) {
    return notificationsModuleCache;
  }
  if (!notificationsModulePromise) {
    notificationsModulePromise = import('expo-notifications')
      .then((mod) => {
        notificationsModuleCache = mod;
        if (!notificationHandlerConfigured) {
          notificationHandlerConfigured = true;
          mod.setNotificationHandler({
            handleNotification: async () => ({
              shouldShowBanner: true,
              shouldShowList: true,
              shouldPlaySound: true,
              shouldSetBadge: true,
            }),
          });
        }
        return mod;
      })
      .catch(() => {
        notificationsModulePromise = null;
        return null;
      });
  }
  return notificationsModulePromise;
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

const ANDROID_IMPORTANCE_MAX: NotificationsModule.AndroidImportance = 6;
const ANDROID_IMPORTANCE_DEFAULT: NotificationsModule.AndroidImportance = 4;
const ANDROID_VISIBILITY_PUBLIC: NotificationsModule.AndroidNotificationVisibility = 1;

export async function ensureAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const Notifications = await loadNotificationsModule();
  if (!Notifications) return;
  try {
    await Notifications.setNotificationChannelAsync('samik_orders', {
      name: 'Orders, Payments & Delivery Updates',
      importance: ANDROID_IMPORTANCE_MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#0049C9',
      sound: 'default',
      enableVibrate: true,
      showBadge: true,
      lockscreenVisibility: ANDROID_VISIBILITY_PUBLIC,
    });
    await Notifications.setNotificationChannelAsync('default', {
      name: 'General & Promotions',
      importance: ANDROID_IMPORTANCE_DEFAULT,
      vibrationPattern: [0, 180, 120, 180],
      lightColor: '#0049C9',
      sound: 'default',
      enableVibrate: true,
      showBadge: true,
      lockscreenVisibility: ANDROID_VISIBILITY_PUBLIC,
    });
  } catch {
    // Ignore on unsupported web/legacy targets
  }
}

export async function requestLocalNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const Notifications = await loadNotificationsModule();
  if (!Notifications) return false;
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
        deviceName: Device.modelName || undefined,
        osName: Platform.OS === 'ios' ? 'iOS' : 'Android',
        appName: 'Samik_App',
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

async function performPushRegistration(accessToken: string): Promise<PushRegistrationResult> {
  activePushAccessToken = accessToken;

  if (Platform.OS === 'web') {
    return {
      granted: false,
      registeredCount: 0,
      channels: [],
      reason: 'Use the web browser notification prompt on Shopixo Web.',
    };
  }

  const Notifications = await loadNotificationsModule();
  if (!Notifications) {
    return {
      granted: false,
      registeredCount: 0,
      channels: [],
      reason: 'Notifications module unavailable on this runtime.',
    };
  }

  const granted = await requestLocalNotificationPermission();
  if (!granted) {
    return {
      granted: false,
      registeredCount: 0,
      channels: [],
      reason: 'Notification permission was denied by the OS.',
    };
  }

  if (!Device.isDevice) {
    return {
      granted: true,
      registeredCount: 0,
      channels: [],
      reason:
        'Simulator/Emulator uses local OS tray alerts + Socket.IO; remote Expo Push requires a physical Android/iOS device.',
    };
  }

  // Android inside Expo Go (SDK 53+) cannot obtain remote push tokens, but local OS tray alerts stay active.
  if (Platform.OS === 'android' && isRunningInExpoGo()) {
    return {
      granted: true,
      registeredCount: 0,
      channels: [],
      reason:
        'In-app & background OS drawer alerts are active via Socket.IO; killed-state Android remote Expo Push requires a Samik Development/Release Build.',
    };
  }

  const platform: 'android' | 'ios' = Platform.OS === 'ios' ? 'ios' : 'android';
  const registeredChannels: string[] = [];

  // Primary path for BOTH Android & iOS: Expo Push Service (ExponentPushToken[...])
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
    // Fallback below if Expo token service is unreachable
  }

  // Fallback only if Expo Push token did not register on this native build
  if (registeredChannels.length === 0 && !isRunningInExpoGo()) {
    try {
      const nativeTokenObj = await Notifications.getDevicePushTokenAsync();
      const nativeToken = typeof nativeTokenObj.data === 'string' ? nativeTokenObj.data.trim() : '';
      if (nativeToken) {
        lastNativeToken = nativeToken;
        const tokenType: 'FCM' | 'APNS' = platform === 'ios' ? 'APNS' : 'FCM';
        const ok = await postDeviceRegistration(accessToken, {
          token: nativeToken,
          tokenType,
          platform,
        });
        if (ok) registeredChannels.push(tokenType);
      }
    } catch {
      // Native token unavailable
    }
  }

  return {
    granted: true,
    registeredCount: registeredChannels.length,
    channels: registeredChannels,
    reason:
      registeredChannels.length === 0
        ? 'OS permission granted, but remote Expo Push token could not be registered.'
        : undefined,
  };
}

export async function registerForPushNotificationsAsync(
  accessToken: string,
): Promise<PushRegistrationResult> {
  if (!accessToken) {
    return {
      granted: false,
      registeredCount: 0,
      channels: [],
      reason: 'Sign in required to sync device push tokens.',
    };
  }
  if (registerInFlight) {
    return registerInFlight;
  }
  registerInFlight = performPushRegistration(accessToken).finally(() => {
    registerInFlight = null;
  });
  return registerInFlight;
}

export async function unregisterCurrentDevicePushToken(
  accessToken?: string | null,
): Promise<void> {
  const entries = Array.from(registeredPushTokens.values());
  registeredPushTokens.clear();
  activePushAccessToken = null;
  lastNativeToken = null;
  recentRemotePushIds.clear();

  if (Platform.OS !== 'web') {
    const Notifications = await loadNotificationsModule().catch(() => null);
    if (Notifications) {
      await Notifications.dismissAllNotificationsAsync().catch(() => undefined);
      await Notifications.setBadgeCountAsync(0).catch(() => undefined);
    }
  }

  if (!accessToken) return;

  const deviceId = getDeviceIdentifier();
  const payloads =
    entries.length > 0
      ? entries.map((entry) => ({ token: entry.token, deviceId }))
      : [{ deviceId }];

  await Promise.all(
    payloads.map(async (body) => {
      try {
        await fetch(`${APP_CONFIG.apiUrl}/notifications/devices/unregister`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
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
    typeof data.actionUrl === 'string' && data.actionUrl.startsWith('/')
      ? data.actionUrl
      : typeof data.route === 'string'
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

function recordNotificationTap(data?: Record<string, unknown>) {
  if (!data) return;
  const notificationId =
    typeof data.notificationId === 'string'
      ? data.notificationId
      : typeof data._id === 'string'
        ? data._id
        : undefined;
  const token = activePushAccessToken || store.getState().auth.accessToken;
  if (!notificationId || !token) return;
  void fetch(`${APP_CONFIG.apiUrl}/notifications/${notificationId}/click`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => {});
}

function extractCustomerEntityCheckEndpoint(route: string): string | null {
  const clean = route.split('?')[0].split('#')[0];
  if (/^\/orders\/[^/]+$/.test(clean) && !clean.endsWith('/success')) {
    const orderId = clean.replace('/orders/', '');
    return `/orders/${encodeURIComponent(orderId)}`;
  }
  if (/^\/returns\/[^/]+$/.test(clean) && !clean.endsWith('/new')) {
    const returnId = clean.replace('/returns/', '');
    return `/returns/${encodeURIComponent(returnId)}`;
  }
  if (/^\/support\/[^/]+$/.test(clean) && !clean.endsWith('/new')) {
    const ticketId = clean.replace('/support/', '');
    return `/support/tickets/${encodeURIComponent(ticketId)}`;
  }
  return null;
}

export async function verifyAndNavigateCustomerRoute(
  route: string,
  onNavigate: (safeRoute: string) => void,
): Promise<void> {
  const auth = store.getState().auth;
  if (!auth?.accessToken || auth?.user?.role !== 'CUSTOMER') {
    onNavigate('/auth/login');
    return;
  }
  if (
    !route ||
    route.startsWith('/seller') ||
    route.startsWith('/delivery') ||
    route.startsWith('/admin') ||
    route.startsWith('/support-console')
  ) {
    onNavigate('/notifications');
    return;
  }

  const probeEndpoint = extractCustomerEntityCheckEndpoint(route);
  if (probeEndpoint) {
    try {
      const res = await fetch(`${APP_CONFIG.apiUrl}${probeEndpoint}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${auth.accessToken}` },
      });
      if (!res.ok) {
        onNavigate('/notifications');
        return;
      }
    } catch {
      // Allow offline navigation only if already authenticated
    }
  }
  onNavigate(route);
}

export function attachPushNotificationListeners(onNavigate: (route: string) => void): () => void {
  if (Platform.OS === 'web') {
    return () => {};
  }

  let cancelled = false;
  let receivedSub: NotificationsModule.EventSubscription | null = null;
  let responseSub: NotificationsModule.EventSubscription | null = null;
  let pushTokenSub: NotificationsModule.EventSubscription | null = null;

  void loadNotificationsModule().then((Notifications) => {
    if (!Notifications || cancelled) return;

    receivedSub = Notifications.addNotificationReceivedListener((event) => {
      const data = event?.request?.content?.data as Record<string, unknown> | undefined;
      rememberRemotePushId(data?.notificationId);
      rememberRemotePushId(data?.eventId);
      store.dispatch(
        baseApi.util.invalidateTags(['Notifications', 'Orders', 'Returns', 'Payments']),
      );
    });

    responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response?.notification?.request?.content?.data as
        | Record<string, unknown>
        | undefined;
      recordNotificationTap(data);
      store.dispatch(
        baseApi.util.invalidateTags(['Notifications', 'Orders', 'Returns', 'Payments']),
      );
      void verifyAndNavigateCustomerRoute(resolveNotificationRoute(data), onNavigate);
    });

    pushTokenSub = Notifications.addPushTokenListener((tokenEvent) => {
      const token = activePushAccessToken || store.getState().auth.accessToken;
      const newToken = typeof tokenEvent?.data === 'string' ? tokenEvent.data.trim() : '';
      if (!token || !newToken || (Platform.OS === 'android' && isRunningInExpoGo())) return;
      const platform: 'android' | 'ios' = Platform.OS === 'ios' ? 'ios' : 'android';
      const tokenType: 'EXPO' | 'FCM' | 'APNS' =
        newToken.startsWith('ExponentPushToken[') || newToken.startsWith('ExpoPushToken[')
          ? 'EXPO'
          : platform === 'ios'
            ? 'APNS'
            : 'FCM';
      const prevToken = lastNativeToken || undefined;
      lastNativeToken = newToken;

      void fetch(`${APP_CONFIG.apiUrl}/notifications/devices/refresh-token`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          oldToken: prevToken,
          newToken,
          deviceId: getDeviceIdentifier(),
          appName: 'Samik_App',
          platform,
        }),
      })
        .then((res) => {
          if (res.ok) {
            if (prevToken) {
              registeredPushTokens.delete(`${tokenType}:${prevToken}`);
            }
            registeredPushTokens.set(`${tokenType}:${newToken}`, {
              token: newToken,
              tokenType,
              platform,
            });
            return;
          }
          return postDeviceRegistration(token, { token: newToken, tokenType, platform });
        })
        .catch(() => {});
    });

    if (!handledInitialResponse) {
      handledInitialResponse = true;
      void Notifications.getLastNotificationResponseAsync()
        .then((initialResponse) => {
          if (cancelled || !initialResponse) return;
          const data = initialResponse?.notification?.request?.content?.data as
            | Record<string, unknown>
            | undefined;
          recordNotificationTap(data);
          void verifyAndNavigateCustomerRoute(resolveNotificationRoute(data), onNavigate);
        })
        .catch(() => {});
    }
  });

  return () => {
    cancelled = true;
    receivedSub?.remove();
    responseSub?.remove();
    pushTokenSub?.remove();
  };
}

async function scheduleLocalOsTrayNotification(payload: CustomerNotification): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const Notifications = await loadNotificationsModule();
    if (!Notifications) return;
    await ensureAndroidNotificationChannels();
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) {
      const requested = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      });
      perm = requested;
    }
    if (!perm.granted) return;

    await Notifications.scheduleNotificationAsync({
      identifier: String(payload._id),
      content: {
        title: payload.title,
        body: payload.body,
        sound: 'default',
        badge: 1,
        data: {
          ...(payload.metadata || {}),
          actionUrl: payload.actionUrl || undefined,
          notificationId: payload._id,
        },
      },
      trigger:
        Platform.OS === 'android'
          ? ({ channelId: 'samik_orders' } as NotificationsModule.NotificationTriggerInput)
          : null,
    });
  } catch {
    // Non-blocking on simulators or restricted runtimes
  }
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
    store.dispatch(baseApi.util.invalidateTags(['Notifications']));
  });

  socket.on('disconnect', () => {
    store.dispatch(setSocketConnected(false));
  });

  socket.on('session:terminated', () => {
    disconnectRealtimeNotifications();
    store.dispatch(sessionExpired());
  });

  socket.on('notification', async (payload: CustomerNotification) => {
    if (!payload || !payload._id) return;
    const roleHint =
      (typeof payload.recipientRole === 'string' && payload.recipientRole.trim()) ||
      (typeof payload.metadata?.targetRole === 'string' && payload.metadata.targetRole.trim()) ||
      '';
    if (roleHint && roleHint.toUpperCase() !== 'CUSTOMER') {
      return;
    }
    const eventName =
      typeof payload.metadata?.eventName === 'string'
        ? payload.metadata.eventName.toLowerCase()
        : '';
    if (
      eventName &&
      [
        'delivery.assignment_requested',
        'delivery.batch_assigned',
        'delivery.pickup_reminder',
        'delivery.earning_created',
        'delivery.incentive_achieved',
        'delivery.payout_',
        'delivery.penalty_',
        'delivery.kyc_',
        'delivery.security_deposit_',
        'delivery.withdrawal_',
        'delivery.partner.registered',
        'delivery.partner.approved',
        'delivery.partner.verified',
        'cod.collection_recorded',
        'seller.',
        'vendor.',
        'product.',
        'inventory.',
        'blog.',
      ].some((prefix) => eventName.startsWith(prefix))
    ) {
      return;
    }

    store.dispatch(pushLiveNotification(payload));
    store.dispatch(baseApi.util.invalidateTags(['Notifications', 'Orders', 'Returns', 'Payments']));

    if (enableLocalBanner && Platform.OS !== 'web') {
      if (registeredPushTokens.size > 0) {
        await new Promise((resolve) => setTimeout(resolve, 450));
      }
      if (
        recentRemotePushIds.has(String(payload._id)) ||
        (payload.eventId && recentRemotePushIds.has(String(payload.eventId)))
      ) {
        return;
      }
      await scheduleLocalOsTrayNotification(payload);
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
