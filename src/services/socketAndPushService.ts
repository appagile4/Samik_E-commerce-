import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Haptics from 'expo-haptics';
import type * as NotificationsModule from 'expo-notifications';
import { Platform } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { APP_ENV } from '@/constants/env';
import { deliveryApi } from '@/store/deliveryApi';
import { sessionExpired } from '@/store/slices/authSlice';
import { dismissOffer, enqueueOffer, resetDutyState, setDutyState } from '@/store/slices/dutySlice';
import {
  clearNotifications,
  incrementUnreadCount,
  setFcmToken,
  showToast,
} from '@/store/slices/notificationSlice';
import { store } from '@/store/store';
import type { DeliveryDutyStatus, DeliveryJob } from '@/types/delivery';
import { secureTokenStorage } from '@/utils/secureStorage';

type ExpoNotifications = typeof NotificationsModule;

let activeSocket: Socket | null = null;
let listenersAttached = false;
let notificationsCache: ExpoNotifications | null = null;
let notificationsPromise: Promise<ExpoNotifications | null> | null = null;
let handlerConfigured = false;
let hasRegisteredRemoteExpoToken = false;
const recentRemotePushIds = new Set<string>();

const FALLBACK_EAS_PROJECT_ID = '5e6066b4-1f42-4d68-980a-b6959d736d81';

function isRunningInExpoGo(): boolean {
  return (
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    Constants.appOwnership === 'expo'
  );
}

function getEasProjectId(): string {
  const extra = (Constants.expoConfig?.extra ?? {}) as { eas?: { projectId?: string } };
  const easConfig = (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig;
  return APP_ENV.easProjectId || extra.eas?.projectId || easConfig?.projectId || FALLBACK_EAS_PROJECT_ID;
}

function rememberRemotePushId(rawId?: unknown): void {
  if (typeof rawId !== 'string' || !rawId.trim()) return;
  const key = rawId.trim();
  recentRemotePushIds.add(key);
  setTimeout(() => {
    recentRemotePushIds.delete(key);
  }, 20_000);
}

async function loadNotificationsModule(): Promise<ExpoNotifications | null> {
  if (Platform.OS === 'web') return null;
  if (notificationsCache) return notificationsCache;
  if (!notificationsPromise) {
    notificationsPromise = import('expo-notifications')
      .then((mod) => {
        notificationsCache = mod;
        if (!handlerConfigured) {
          handlerConfigured = true;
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
        notificationsPromise = null;
        return null;
      });
  }
  return notificationsPromise;
}

async function ensureAndroidRiderChannels(Notifications: ExpoNotifications): Promise<void> {
  if (Platform.OS !== 'android') return;
  const importanceMax: NotificationsModule.AndroidImportance = 6;
  const publicVisibility: NotificationsModule.AndroidNotificationVisibility = 1;
  await Promise.all([
    Notifications.setNotificationChannelAsync('samik_orders', {
      name: 'Rider Orders & Dispatch Alerts',
      importance: importanceMax,
      vibrationPattern: [0, 280, 140, 280],
      lightColor: '#0B235B',
      sound: 'default',
      enableVibrate: true,
      showBadge: true,
      lockscreenVisibility: publicVisibility,
    }),
    Notifications.setNotificationChannelAsync('shopixo_delivery_offers', {
      name: 'Order Offers & Urgent Alerts',
      importance: importanceMax,
      vibrationPattern: [0, 280, 140, 280],
      lightColor: '#0B235B',
      sound: 'default',
      enableVibrate: true,
      showBadge: true,
      lockscreenVisibility: publicVisibility,
    }),
  ]).catch(() => undefined);
}

async function scheduleRiderOsTrayNotification(params: {
  identifier: string;
  title: string;
  body: string;
  channelId?: 'samik_orders' | 'shopixo_delivery_offers';
  data?: Record<string, unknown>;
  eventId?: string;
}): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (hasRegisteredRemoteExpoToken) {
      await new Promise((resolve) => setTimeout(resolve, 450));
    }
    if (
      recentRemotePushIds.has(params.identifier) ||
      (params.eventId && recentRemotePushIds.has(params.eventId))
    ) {
      return;
    }
    const Notifications = await loadNotificationsModule();
    if (!Notifications) return;
    await ensureAndroidRiderChannels(Notifications);
    const perms = await Notifications.getPermissionsAsync();
    if (!perms.granted) return;

    await Notifications.scheduleNotificationAsync({
      identifier: params.identifier,
      content: {
        title: params.title,
        body: params.body,
        sound: 'default',
        badge: 1,
        data: params.data || {},
      },
      trigger:
        Platform.OS === 'android'
          ? ({
              channelId: params.channelId || 'samik_orders',
            } as NotificationsModule.NotificationTriggerInput)
          : null,
    });
  } catch {
    // Non-blocking OS tray fallback
  }
}

export function disconnectDeliverySocket(): void {
  if (activeSocket) {
    activeSocket.removeAllListeners();
    activeSocket.disconnect();
    activeSocket = null;
  }
}

export async function verifyAndNavigateDeliveryRoute(
  rawRoute: string,
  onNavigate?: (route: string) => void,
): Promise<void> {
  if (!onNavigate) return;
  const state = store.getState();
  const accessToken = state.auth.accessToken;
  const userRole = String(state.auth.user?.role || '').toUpperCase();
  if (!accessToken || userRole !== 'DELIVERY_PARTNER') {
    onNavigate('/(auth)/login');
    return;
  }

  const trimmed = (rawRoute || '/notifications').trim();
  const safeRoute = trimmed.startsWith('/') && !trimmed.startsWith('//') ? trimmed : '/notifications';
  const orderMatch = /^\/orders\/([a-zA-Z0-9_-]+)/.exec(safeRoute);

  if (orderMatch) {
    const deliveryId = orderMatch[1];
    try {
      const res = await fetch(`${APP_ENV.apiUrl}/delivery-partners/tasks/${deliveryId}`, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      });
      if (!res.ok) {
        store.dispatch(
          showToast({
            id: `stale-${deliveryId}`,
            title: 'Delivery Task Unavailable',
            message: 'This delivery request is no longer active or has expired.',
            route: '/(tabs)/notifications',
          }),
        );
        onNavigate('/(tabs)/notifications');
        return;
      }
      const json = (await res.json()) as { data?: DeliveryJob } & Partial<DeliveryJob>;
      const task = json.data || json;
      const statusUpper = String(task.status || '').toUpperCase();
      const expired =
        (statusUpper === 'ASSIGNMENT_OFFERED' || statusUpper === 'OFFERED') &&
        task.offerExpiresAt &&
        new Date(task.offerExpiresAt).getTime() <= Date.now();
      if (expired || statusUpper === 'CANCELLED') {
        store.dispatch(dismissOffer(deliveryId));
        store.dispatch(
          showToast({
            id: `expired-${deliveryId}`,
            title: 'Offer Expired or Cancelled',
            message: 'This delivery offer is no longer actionable.',
            route: '/(tabs)/notifications',
          }),
        );
        onNavigate('/(tabs)/notifications');
        return;
      }
    } catch {
      // Fallback to target route if network momentarily drops while opening app
    }
  }

  onNavigate(safeRoute);
}

export function connectDeliverySocket(accessToken: string): Socket {
  if (activeSocket?.connected) {
    return activeSocket;
  }

  disconnectDeliverySocket();

  const socket = io(`${APP_ENV.socketUrl}${APP_ENV.socketNamespace}`, {
    transports: ['websocket', 'polling'],
    auth: { token: accessToken },
    reconnection: true,
    reconnectionAttempts: 12,
    reconnectionDelay: 1500,
    timeout: 15000,
  });

  socket.on('connect', () => {
    store.dispatch(
      deliveryApi.util.invalidateTags(['Notifications', 'DeliveryOrders', 'DeliveryOrderDetail', 'Profile']),
    );
  });

  socket.on('session:terminated', () => {
    disconnectDeliverySocket();
    store.dispatch(resetDutyState());
    store.dispatch(clearNotifications());
    store.dispatch(sessionExpired('Your session was signed out or updated for security.'));
  });

  socket.on('delivery:order:offer', (payload: DeliveryJob & { deliveryId?: string; id?: string }) => {
    const normalizedId = payload?._id || payload?.id || payload?.deliveryId;
    if (!normalizedId) return;
    if (Platform.OS !== 'web') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    store.dispatch(enqueueOffer({ ...payload, _id: String(normalizedId) }));
    store.dispatch(deliveryApi.util.invalidateTags(['DeliveryOrders', 'Notifications']));
    void scheduleRiderOsTrayNotification({
      identifier: `offer-${normalizedId}`,
      title: 'New Delivery Offer Near You',
      body: `Pickup: ${payload.sellerName || 'Seller Hub'} (${payload.distanceKm ?? 0} km · Est. NPR ${payload.estimatedEarning ?? payload.payoutAmount ?? 0})`,
      channelId: 'shopixo_delivery_offers',
      data: { route: `/orders/${normalizedId}`, deliveryId: String(normalizedId) },
    });
  });

  socket.on('delivery:order:offer_expired', (payload: { deliveryId?: string }) => {
    if (payload?.deliveryId) {
      store.dispatch(dismissOffer(payload.deliveryId));
    }
    store.dispatch(deliveryApi.util.invalidateTags(['DeliveryOrders', 'Notifications']));
  });

  socket.on('delivery.assignment.cancelled', (payload: { deliveryId?: string }) => {
    if (payload?.deliveryId) {
      store.dispatch(dismissOffer(payload.deliveryId));
    }
    store.dispatch(deliveryApi.util.invalidateTags(['DeliveryOrders', 'DeliveryOrderDetail', 'Notifications']));
  });

  socket.on('delivery.assignment.confirmed', (payload: { deliveryId?: string; sellerName?: string }) => {
    if (payload?.deliveryId) {
      store.dispatch(dismissOffer(payload.deliveryId));
    }
    store.dispatch(
      showToast({
        id: `assigned-${payload?.deliveryId || Date.now()}`,
        title: 'Assignment Confirmed',
        message: `Proceed to ${payload?.sellerName || 'Seller'} pickup location.`,
        route: payload?.deliveryId ? `/orders/${payload.deliveryId}` : '/(tabs)/orders',
      }),
    );
    store.dispatch(
      deliveryApi.util.invalidateTags(['DeliveryOrders', 'DeliveryOrderDetail', 'Profile', 'Notifications']),
    );
  });

  socket.on('delivery.pickup.ready', (payload: { deliveryId?: string; sellerName?: string }) => {
    if (Platform.OS !== 'web') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    store.dispatch(
      showToast({
        id: `ready-${payload?.deliveryId || Date.now()}`,
        title: 'Seller Ready for Pickup',
        message: `${payload?.sellerName || 'Seller'} marked your order Ready for Pickup.`,
        route: payload?.deliveryId ? `/orders/${payload.deliveryId}/pickup` : '/(tabs)/orders',
      }),
    );
    store.dispatch(
      deliveryApi.util.invalidateTags(['DeliveryOrders', 'DeliveryOrderDetail', 'Notifications']),
    );
  });

  socket.on('delivery.packing.updated', (payload: { deliveryId?: string; packingDurationMin?: number }) => {
    store.dispatch(
      showToast({
        id: `pack-${payload?.deliveryId || Date.now()}`,
        title: 'Packing Time Updated',
        message: `Seller updated readiness estimate (${payload?.packingDurationMin ?? '--'} min).`,
        route: payload?.deliveryId ? `/orders/${payload.deliveryId}` : '/(tabs)/orders',
      }),
    );
    store.dispatch(
      deliveryApi.util.invalidateTags(['DeliveryOrders', 'DeliveryOrderDetail', 'Notifications']),
    );
  });

  socket.on('delivery.handover.confirmed', (payload: { deliveryId?: string }) => {
    if (Platform.OS !== 'web') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    store.dispatch(
      showToast({
        id: `handover-${payload?.deliveryId || Date.now()}`,
        title: 'Customer Confirmed — Package Safely Received.',
        message: 'Safe package receipt confirmed by customer.',
        route: payload?.deliveryId ? `/orders/${payload.deliveryId}` : '/(tabs)/orders',
      }),
    );
    store.dispatch(
      deliveryApi.util.invalidateTags(['DeliveryOrders', 'DeliveryOrderDetail', 'Earnings', 'Wallet', 'Notifications']),
    );
  });

  socket.on('delivery.handover.issue', (payload: { deliveryId?: string; reason?: string }) => {
    store.dispatch(
      showToast({
        id: `issue-${payload?.deliveryId || Date.now()}`,
        title: 'Handover Issue Reported',
        message: payload?.reason ? `Issue logged: ${payload.reason}` : 'Customer reported a handover issue.',
        route: payload?.deliveryId ? `/orders/${payload.deliveryId}` : '/(tabs)/notifications',
      }),
    );
    store.dispatch(
      deliveryApi.util.invalidateTags(['DeliveryOrders', 'DeliveryOrderDetail', 'Notifications']),
    );
  });

  socket.on(
    'delivery:duty:changed',
    (payload: { dutyStatus?: DeliveryDutyStatus; isOnline?: boolean; lastHeartbeatAt?: string }) => {
      if (payload?.dutyStatus) {
        store.dispatch(
          setDutyState({
            dutyStatus: payload.dutyStatus,
            isOnline: Boolean(payload.isOnline),
            lastHeartbeatAt: payload.lastHeartbeatAt ?? new Date().toISOString(),
          }),
        );
      }
      store.dispatch(deliveryApi.util.invalidateTags(['Profile']));
    },
  );

  socket.on('delivery:batch:assigned', () => {
    if (Platform.OS !== 'web') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
    store.dispatch(deliveryApi.util.invalidateTags(['DeliveryOrders', 'Batches']));
  });

  socket.on(
    'delivery:pickup:verified',
    (payload: { deliveryId?: string; id?: string; deliveryNumber?: string }) => {
      const normalizedId = payload?.deliveryId || payload?.id;
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      store.dispatch(
        showToast({
          id: String(Date.now()),
          title: 'Pickup Handover Confirmed',
          message: 'Seller verified your Pickup OTP. This order is now Out for Delivery!',
          route: normalizedId ? `/orders/${normalizedId}/delivery` : '/(tabs)/orders',
        }),
      );
      store.dispatch(
        deliveryApi.util.invalidateTags(['DeliveryOrders', 'DeliveryOrderDetail', 'Profile']),
      );
      if (normalizedId) {
        void scheduleRiderOsTrayNotification({
          identifier: `pickup-${normalizedId}`,
          title: 'Pickup Handover Confirmed',
          body: 'Seller verified your Pickup OTP. Head to the customer drop location.',
          channelId: 'samik_orders',
          data: { route: `/orders/${normalizedId}/delivery`, deliveryId: String(normalizedId) },
        });
      }
    },
  );

  socket.on(
    'notification',
    (payload: {
      _id?: string;
      eventId?: string;
      recipientRole?: string | null;
      title?: string;
      body?: string;
      actionUrl?: string | null;
      metadata?: Record<string, unknown>;
    }) => {
      if (!payload || !payload._id) return;
      const roleHint =
        (typeof payload.recipientRole === 'string' && payload.recipientRole.trim()) ||
        (typeof payload.metadata?.targetRole === 'string' && payload.metadata.targetRole.trim()) ||
        '';
      if (roleHint && roleHint.toUpperCase() !== 'DELIVERY_PARTNER') {
        return;
      }
      const data = payload;
      const eventName = typeof data?.metadata?.eventName === 'string' ? data.metadata.eventName : '';
      rememberRemotePushId(String(payload._id));
      if (eventName === 'delivery.handover.confirmed' || eventName === 'delivery.pickup_ready') {
        store.dispatch(
          deliveryApi.util.invalidateTags(['Notifications', 'DeliveryOrders', 'DeliveryOrderDetail', 'SecurityDeposit']),
        );
      } else {
        store.dispatch(deliveryApi.util.invalidateTags(['Notifications', 'SecurityDeposit']));
      }
      store.dispatch(incrementUnreadCount());
      store.dispatch(
        showToast({
          id: payload._id,
          title: payload.title || 'Samik Rider Alert',
          message: payload.body || 'You have a new update.',
          route:
            typeof payload.metadata?.deliveryId === 'string'
              ? `/orders/${payload.metadata.deliveryId}`
              : '/notifications',
        }),
      );
      void scheduleRiderOsTrayNotification({
        identifier: String(payload._id),
        eventId: payload.eventId,
        title: payload.title || 'Samik Rider Alert',
        body: payload.body || 'You have a new update.',
        channelId: 'samik_orders',
        data: {
          ...(payload.metadata || {}),
          notificationId: payload._id,
          route:
            typeof payload.metadata?.deliveryId === 'string'
              ? `/orders/${payload.metadata.deliveryId}`
              : '/notifications',
        },
      });
    },
  );

  socket.on(
    'notification:new',
    (payload: { id?: string; title?: string; message?: string; deepLink?: string }) => {
      store.dispatch(incrementUnreadCount());
      store.dispatch(
        showToast({
          id: payload?.id || String(Date.now()),
          title: payload?.title || 'Samik Rider Alert',
          message: payload?.message || 'You have a new update.',
          route: payload?.deepLink,
        }),
      );
      store.dispatch(deliveryApi.util.invalidateTags(['Notifications', 'SecurityDeposit']));
      void scheduleRiderOsTrayNotification({
        identifier: payload?.id || String(Date.now()),
        title: payload?.title || 'Samik Rider Alert',
        body: payload?.message || 'You have a new update.',
        channelId: 'samik_orders',
        data: { route: payload?.deepLink || '/notifications' },
      });
    },
  );

  activeSocket = socket;
  return socket;
}

export async function initializePushNotifications(
  onNavigate?: (route: string) => void,
): Promise<string | null> {
  if (Platform.OS === 'web') return null;

  try {
    const Notifications = await loadNotificationsModule();
    if (!Notifications) return null;

    await ensureAndroidRiderChannels(Notifications);

    const perms = await Notifications.getPermissionsAsync();
    let finalStatus = perms.status;
    if (finalStatus !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      });
      finalStatus = requested.status;
    }
    if (finalStatus !== 'granted') return null;

    if (!listenersAttached) {
      listenersAttached = true;
      Notifications.addNotificationReceivedListener((event) => {
        const data = event?.request?.content?.data as Record<string, unknown> | undefined;
        rememberRemotePushId(data?.notificationId);
        rememberRemotePushId(data?.eventId);
        store.dispatch(
          deliveryApi.util.invalidateTags(['Notifications', 'DeliveryOrders', 'SecurityDeposit']),
        );
      });

      Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data as
          | { route?: string; deepLink?: string; deliveryId?: string }
          | undefined;
        const route =
          data?.route ||
          data?.deepLink ||
          (data?.deliveryId ? `/orders/${data.deliveryId}` : '/notifications');
        if (route) {
          void verifyAndNavigateDeliveryRoute(route, onNavigate);
        }
      });
    }

    if (!Device.isDevice || (Platform.OS === 'android' && isRunningInExpoGo())) {
      return null;
    }

    const platform: 'android' | 'ios' = Platform.OS === 'ios' ? 'ios' : 'android';
    let pushToken: string | null = null;
    let tokenType: 'EXPO' | 'FCM' | 'APNS' = 'EXPO';

    // Prefer Expo Push Token across BOTH Android & iOS
    try {
      const projectId = getEasProjectId();
      if (projectId) {
        const expoToken = await Notifications.getExpoPushTokenAsync({ projectId });
        if (typeof expoToken.data === 'string' && expoToken.data.trim()) {
          pushToken = expoToken.data.trim();
          tokenType = 'EXPO';
        }
      }
    } catch {
      // Fallback to native token if Expo token service is unavailable
    }

    if (!pushToken && !isRunningInExpoGo()) {
      try {
        const deviceToken = await Notifications.getDevicePushTokenAsync();
        if (typeof deviceToken.data === 'string' && deviceToken.data.trim()) {
          pushToken = deviceToken.data.trim();
          tokenType = platform === 'ios' ? 'APNS' : 'FCM';
        }
      } catch {
        // Native token unavailable
      }
    }

    if (pushToken) {
      hasRegisteredRemoteExpoToken = tokenType === 'EXPO';
      store.dispatch(setFcmToken(pushToken));
      const deviceId = await secureTokenStorage.getOrCreateDeviceId();
      await store.dispatch(
        deliveryApi.endpoints.registerDeviceToken.initiate({
          token: pushToken,
          tokenType,
          platform,
          deviceId,
          deviceName: Device.modelName || undefined,
          appVersion: Constants.expoConfig?.version || '1.0.0',
          appName: 'Samik_Rider',
        }),
      );
    }

    return pushToken;
  } catch {
    return null;
  }
}

export async function teardownPushOnLogout(): Promise<void> {
  const fcmToken = store.getState().notifications.fcmToken;
  hasRegisteredRemoteExpoToken = false;
  disconnectDeliverySocket();
  try {
    const deviceId = await secureTokenStorage.getOrCreateDeviceId();
    await store.dispatch(
      deliveryApi.endpoints.unregisterDeviceToken.initiate({
        ...(fcmToken ? { token: fcmToken } : {}),
        deviceId,
      }),
    );
    const Notifications = await loadNotificationsModule();
    if (Notifications) {
      await Notifications.dismissAllNotificationsAsync().catch(() => undefined);
      await Notifications.setBadgeCountAsync(0).catch(() => undefined);
    }
  } catch {
    // Non-blocking cleanup during logout
  } finally {
    store.dispatch(clearNotifications());
    store.dispatch(deliveryApi.util.resetApiState());
  }
}
