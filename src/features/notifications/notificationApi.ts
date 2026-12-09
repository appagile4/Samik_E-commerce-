import { baseApi } from '@/services/api/baseApi';
import type { CustomerNotification } from '@/types/api';
import { markLiveNotificationsRead } from './notificationSlice';

export const notificationApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMyNotifications: builder.query<CustomerNotification[], void>({
      query: () => '/notifications/me',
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
    markAllNotificationsRead: builder.mutation<{ updatedCount: number }, void>({
      query: () => ({
        url: '/notifications/read-all',
        method: 'POST',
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
    sendTestNotification: builder.mutation<
      CustomerNotification,
      { title?: string; body?: string } | void
    >({
      query: (body) => ({
        url: '/notifications/test',
        method: 'POST',
        body: body || {},
      }),
      invalidatesTags: ['Notifications'],
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetMyNotificationsQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
  useGetPushCapabilitiesQuery,
  useRegisterPushDeviceMutation,
  useUnregisterPushDeviceMutation,
  useSendTestNotificationMutation,
} = notificationApi;
