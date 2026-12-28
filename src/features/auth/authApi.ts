import { baseApi } from '@/services/api/baseApi';
import type {
  AuthMeResponse,
  AuthSessionItem,
  AuthTokensResponse,
  CustomerDeletionEligibility,
  DeleteAccountPayload,
  DeleteAccountResponse,
  EmailOtpRequestResponse,
  EmailOtpVerifyResponse,
} from '@/types/api';
import {
  disconnectRealtimeNotifications,
  unregisterCurrentDevicePushToken,
} from '@/services/notifications/realtimeSocket';
import { secureTokenStorage } from '@/utils/secureStorage';
import { assertCustomerRoleAuthTokens } from './authRolePolicy';
import { clearAuthSession, setCredentials } from './authSlice';

async function persistAndDispatchAuth(
  data: AuthTokensResponse,
  dispatch: (action: unknown) => unknown,
) {
  assertCustomerRoleAuthTokens(data);
  await secureTokenStorage.saveTokens(data.accessToken, data.refreshToken);
  dispatch(setCredentials({ accessToken: data.accessToken, user: data.user }));
}

export const authApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    loginWithPassword: builder.mutation<
      AuthTokensResponse,
      { email: string; password: string; deviceInfo?: string }
    >({
      query: (body) => ({
        url: '/auth/customer/login',
        method: 'POST',
        body,
      }),
      transformResponse: (res: AuthTokensResponse) => assertCustomerRoleAuthTokens(res),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          await persistAndDispatchAuth(data, dispatch);
        } catch {
          // handled by UI
        }
      },
      invalidatesTags: ['Auth', 'Profile', 'Addresses', 'Cart', 'Orders', 'Notifications'],
    }),

    requestEmailOtp: builder.mutation<
      EmailOtpRequestResponse,
      { email: string; purpose?: 'EMAIL_AUTH' | 'PASSWORD_RESET' }
    >({
      query: (body) => ({
        url: '/auth/email/otp/request',
        method: 'POST',
        body,
      }),
    }),

    verifyEmailOtp: builder.mutation<
      EmailOtpVerifyResponse,
      {
        email: string;
        otp: string;
        purpose?: 'EMAIL_AUTH' | 'PASSWORD_RESET';
        deviceInfo?: string;
      }
    >({
      query: (body) => ({
        url: '/auth/email/otp/verify',
        method: 'POST',
        body,
      }),
      transformResponse: (res: EmailOtpVerifyResponse) => {
        if ('status' in res && res.status === 'AUTHENTICATED') {
          assertCustomerRoleAuthTokens({
            accessToken: res.accessToken,
            refreshToken: res.refreshToken,
            user: res.user,
          });
        }
        return res;
      },
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          if ('status' in data && data.status === 'AUTHENTICATED') {
            await persistAndDispatchAuth(
              {
                accessToken: data.accessToken,
                refreshToken: data.refreshToken,
                user: data.user,
              },
              dispatch,
            );
          }
        } catch {
          // handled by UI
        }
      },
      invalidatesTags: ['Auth', 'Profile', 'Addresses', 'Cart', 'Orders', 'Notifications'],
    }),

    completeEmailRegistration: builder.mutation<
      AuthTokensResponse,
      {
        registrationToken: string;
        fullName: string;
        phone: string;
        password: string;
        confirmPassword: string;
        avatarUrl?: string;
      }
    >({
      query: (body) => ({
        url: '/auth/customer/register',
        method: 'POST',
        body,
      }),
      transformResponse: (res: AuthTokensResponse) => assertCustomerRoleAuthTokens(res),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          await persistAndDispatchAuth(data, dispatch);
        } catch {
          // handled by UI
        }
      },
      invalidatesTags: ['Auth', 'Profile', 'Addresses', 'Cart', 'Orders', 'Notifications'],
    }),

    googleTokenLogin: builder.mutation<
      AuthTokensResponse,
      { idToken?: string; accessToken?: string; deviceInfo?: string }
    >({
      query: (body) => ({
        url: '/auth/google/token',
        method: 'POST',
        body,
      }),
      transformResponse: (res: AuthTokensResponse) => assertCustomerRoleAuthTokens(res),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          await persistAndDispatchAuth(data, dispatch);
        } catch {
          // handled by UI
        }
      },
      invalidatesTags: ['Auth', 'Profile', 'Addresses', 'Cart', 'Orders', 'Notifications'],
    }),

    googleMobileExchange: builder.mutation<
      AuthTokensResponse,
      {
        code: string;
        codeVerifier?: string;
        redirectUri: string;
        clientId?: string;
        deviceInfo?: string;
      }
    >({
      query: (body) => ({
        url: '/auth/google/mobile/exchange',
        method: 'POST',
        body,
      }),
      transformResponse: (res: AuthTokensResponse) => assertCustomerRoleAuthTokens(res),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          await persistAndDispatchAuth(data, dispatch);
        } catch {
          // handled by UI
        }
      },
      invalidatesTags: ['Auth', 'Profile', 'Addresses', 'Cart', 'Orders', 'Notifications'],
    }),

    forgotPassword: builder.mutation<EmailOtpRequestResponse, { email: string }>({
      query: (body) => ({
        url: '/auth/password/forgot',
        method: 'POST',
        body,
      }),
    }),

    resetPassword: builder.mutation<
      { reset: boolean },
      { resetToken: string; password: string; confirmPassword: string }
    >({
      query: (body) => ({
        url: '/auth/password/reset',
        method: 'POST',
        body,
      }),
    }),

    setupPassword: builder.mutation<
      { updated: boolean },
      { password: string; confirmPassword: string }
    >({
      query: (body) => ({
        url: '/auth/password/setup',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Auth'],
    }),

    changePassword: builder.mutation<
      { changed: boolean; sessionsRevoked?: boolean },
      { currentPassword: string; password: string; confirmPassword: string }
    >({
      query: (body) => ({
        url: '/auth/password/change',
        method: 'POST',
        body,
      }),
    }),

    getAuthMe: builder.query<AuthMeResponse, void>({
      query: () => '/auth/me',
      providesTags: ['Auth'],
    }),

    getAuthSessions: builder.query<AuthSessionItem[], void>({
      query: () => '/auth/sessions',
      providesTags: ['Auth'],
    }),

    logout: builder.mutation<{ loggedOut: boolean }, void>({
      query: () => ({
        url: '/auth/logout',
        method: 'POST',
      }),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { accessToken } = await secureTokenStorage.getTokens();
          await unregisterCurrentDevicePushToken(accessToken).catch(() => undefined);
          await queryFulfilled;
        } finally {
          disconnectRealtimeNotifications();
          await secureTokenStorage.clearTokens();
          dispatch(clearAuthSession());
          dispatch(baseApi.util.resetApiState());
        }
      },
    }),

    logoutAll: builder.mutation<{ loggedOutAll: boolean }, void>({
      query: () => ({
        url: '/auth/logout-all',
        method: 'POST',
      }),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          const { accessToken } = await secureTokenStorage.getTokens();
          await unregisterCurrentDevicePushToken(accessToken).catch(() => undefined);
          await queryFulfilled;
        } finally {
          disconnectRealtimeNotifications();
          await secureTokenStorage.clearTokens();
          dispatch(clearAuthSession());
          dispatch(baseApi.util.resetApiState());
        }
      },
    }),

    getDeletionEligibility: builder.query<CustomerDeletionEligibility, void>({
      query: () => '/auth/account/deletion-eligibility',
      keepUnusedDataFor: 0,
    }),

    deleteAccount: builder.mutation<DeleteAccountResponse, DeleteAccountPayload>({
      query: (body) => ({
        url: '/auth/account/delete',
        method: 'POST',
        body,
      }),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          disconnectRealtimeNotifications();
          await secureTokenStorage.clearTokens();
          dispatch(clearAuthSession());
          dispatch(baseApi.util.resetApiState());
        } catch {
          // Leave active session intact when deletion is blocked or password is invalid.
        }
      },
    }),
  }),
  overrideExisting: false,
});

export const {
  useLoginWithPasswordMutation,
  useRequestEmailOtpMutation,
  useVerifyEmailOtpMutation,
  useCompleteEmailRegistrationMutation,
  useGoogleTokenLoginMutation,
  useGoogleMobileExchangeMutation,
  useForgotPasswordMutation,
  useResetPasswordMutation,
  useSetupPasswordMutation,
  useChangePasswordMutation,
  useGetAuthMeQuery,
  useGetAuthSessionsQuery,
  useLogoutMutation,
  useLogoutAllMutation,
  useLazyGetDeletionEligibilityQuery,
  useDeleteAccountMutation,
} = authApi;
