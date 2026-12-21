import { baseApi } from '@/services/api/baseApi';
import type { CustomerNotification, NotificationPreferenceResponse } from '@/types/api';
import { markLiveNotificationsRead } from './notificationSlice';

export const notificationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMyNotifications: builder.query<CustomerNotification[], void>({
      query: () => '/notifications/me',
      providesTags: ['Notifications'],
    }),
    getNotificationCenter: builder.query<
      {
        items: CustomerNotification[];
        unreadCount: number;
        meta: { page: number; limit: number; total: number; totalPages: number };
      },
      { status?: string; category?: string; search?: string; page?: number; limit?: number }
    >({
      query: (params) => ({ url: '/notifications', params }),
      providesTags: ['Notifications'],
    }),
    getUnreadNotificationCount: builder.query<{ unreadCount: number }, void>({
      query: () => '/notifications/unread-count',
      providesTags: ['Notifications'],
    }),
    markNotificationRead: builder.mutation<CustomerNotification, string>({
      query: (notificationId) => ({
        url: `/notifications/${notificationId}/read`,
        method: 'PATCH',
      }),
      async onQueryStarted(notificationId, { dispatch, queryFulfilled }) {
        dispatch(markLiveNotificationsRead(notificationId));
        try {
          await queryFulfilled;
        } catch {
          // ignored
        }
      },
      invalidatesTags: ['Notifications'],
    }),
    markNotificationUnread: builder.mutation<CustomerNotification, string>({
      query: (notificationId) => ({
        url: `/notifications/${notificationId}/unread`,
        method: 'PATCH',
      }),
      invalidatesTags: ['Notifications'],
    }),
    archiveNotification: builder.mutation<CustomerNotification, string>({
      query: (notificationId) => ({
        url: `/notifications/${notificationId}/archive`,
        method: 'PATCH',
      }),
      invalidatesTags: ['Notifications'],
    }),
    trackNotificationClick: builder.mutation<CustomerNotification, string>({
      query: (notificationId) => ({
        url: `/notifications/${notificationId}/click`,
        method: 'POST',
      }),
      invalidatesTags: ['Notifications'],
    }),
    getNotificationPreferences: builder.query<NotificationPreferenceResponse, void>({
      query: () => '/notifications/preferences',
      providesTags: ['Notifications'],
    }),
    updateNotificationPreferences: builder.mutation<
      NotificationPreferenceResponse,
      {
        categoryPreferences?: Record<string, boolean>;
        channelPreferences?: Record<string, boolean>;
        marketingConsent?: { emailPromotions?: boolean; smsPromotions?: boolean };
      }
    >({
      query: (body) => ({
        url: '/notifications/preferences',
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['Notifications'],
    }),
    markAllNotificationsRead: builder.mutation<{ updatedCount: number }, void>({
      query: () => ({
        url: '/notifications/read-all',
        method: 'PATCH',
      }),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        dispatch(markLiveNotificationsRead('ALL'));
        try {
          await queryFulfilled;
        } catch {
          // ignored
        }
      },
      invalidatesTags: ['Notifications'],
    }),
    getPushCapabilities: builder.query<
      {
        fcmConfigured: boolean;
        apnsKeyLoaded: boolean;
        apnsDirectReady: boolean;
        expoPushReady: boolean;
        webPushReady: boolean;
        vapidPublicKey: string | null;
      },
      void
    >({
      query: () => '/notifications/push/capabilities',
    }),
    registerPushDevice: builder.mutation<
      { registered: boolean },
      {
        token: string;
        tokenType: 'EXPO' | 'FCM' | 'APNS' | 'WEB_PUSH';
        platform: 'android' | 'ios' | 'web';
        deviceId?: string;
        appVersion?: string;
      }
    >({
      query: (body) => ({
        url: '/notifications/devices/register',
        method: 'POST',
        body,
      }),
    }),
    unregisterPushDevice: builder.mutation<
      { unregistered: boolean },
      { token?: string; deviceId?: string }
    >({
      query: (body) => ({
        url: '/notifications/devices/unregister',
        method: 'POST',
        body,
      }),
    }),
    removePushDeviceById: builder.mutation<{ deactivated: number }, string>({
      query: (deviceId) => ({
        url: `/notifications/devices/${deviceId}`,
        method: 'DELETE',
      }),
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetMyNotificationsQuery,
  useGetNotificationCenterQuery,
  useGetUnreadNotificationCountQuery,
  useMarkNotificationReadMutation,
  useMarkNotificationUnreadMutation,
  useArchiveNotificationMutation,
  useTrackNotificationClickMutation,
  useGetNotificationPreferencesQuery,
  useUpdateNotificationPreferencesMutation,
  useMarkAllNotificationsReadMutation,
  useGetPushCapabilitiesQuery,
  useRegisterPushDeviceMutation,
  useUnregisterPushDeviceMutation,
  useRemovePushDeviceByIdMutation,
} = notificationApi;
