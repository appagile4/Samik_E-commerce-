import {
  type BaseQueryFn,
  createApi,
  type FetchArgs,
  fetchBaseQuery,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { APP_ENV } from '@/constants/env';
import type {
  AuthSessionResponse,
  AuthUser,
  CodSummaryResponse,
  CompensationRule,
  DeliveryBatch,
  DeliveryDeleteAccountPayload,
  DeliveryDeleteAccountResponse,
  DeliveryJob,
  DeliveryPartnerProfile,
  DeliveryZone,
  EarningRecord,
  EarningsSummary,
  IncentiveCampaign,
  InitiateDepositResponse,
  NotificationItem,
  PartnerDeletionEligibility,
  PayoutRecord,
  PerformanceMetrics,
  PolicyDocument,
  SecurityDepositOverview,
  SupportKbArticle,
  SupportTicket,
  WalletOverview,
  WalletTransaction,
} from '@/types/delivery';
import { secureTokenStorage } from '@/utils/secureStorage';

export const DELIVERY_API_TAGS = [
  'Profile',
  'SecurityDeposit',
  'DeliveryOrders',
  'DeliveryOrderDetail',
  'Batches',
  'Performance',
  'Earnings',
  'Wallet',
  'Payouts',
  'CodSummary',
  'Incentives',
  'Notifications',
  'NotificationPreferences',
  'Support',
] as const;

interface EnvelopeShape<T = unknown> {
  success?: boolean;
  statusCode?: number;
  message?: string;
  data?: T;
}

interface StateWithAuth {
  auth?: {
    accessToken?: string | null;
  };
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: APP_ENV.apiUrl,
  timeout: APP_ENV.requestTimeoutMs,
  prepareHeaders: (headers, { getState }) => {
    const token = (getState() as StateWithAuth)?.auth?.accessToken;
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    return headers;
  },
});

export function unwrapApiEnvelope<T>(payload: unknown): T {
  if (
    payload &&
    typeof payload === 'object' &&
    'success' in payload &&
    'data' in payload
  ) {
    return (payload as EnvelopeShape<T>).data as T;
  }
  return payload as T;
}

let refreshMutex: Promise<boolean> | null = null;

async function performTokenRefresh(
  api: Parameters<BaseQueryFn>[1],
  extraOptions: Parameters<BaseQueryFn>[2],
): Promise<boolean> {
  if (refreshMutex) return refreshMutex;

  refreshMutex = (async () => {
    try {
      const { refreshToken } = await secureTokenStorage.getTokens();
      if (!refreshToken) return false;

      const refreshRes = await rawBaseQuery(
        {
          url: '/delivery/auth/refresh',
          method: 'POST',
          body: { refreshToken },
        },
        api,
        extraOptions,
      );

      if (refreshRes.error || !refreshRes.data) {
        await secureTokenStorage.clearTokens();
        api.dispatch({ type: 'auth/sessionExpired' });
        return false;
      }

      const session = unwrapApiEnvelope<AuthSessionResponse>(refreshRes.data);
      if (
        !session?.accessToken ||
        !session?.refreshToken ||
        session.user?.role !== 'DELIVERY_PARTNER'
      ) {
        await secureTokenStorage.clearTokens();
        api.dispatch({ type: 'auth/sessionExpired' });
        return false;
      }

      await secureTokenStorage.saveTokens(session.accessToken, session.refreshToken);
      api.dispatch({
        type: 'auth/setCredentials',
        payload: {
          user: session.user,
          accessToken: session.accessToken,
        },
      });
      return true;
    } catch {
      await secureTokenStorage.clearTokens();
      api.dispatch({ type: 'auth/sessionExpired' });
      return false;
    } finally {
      refreshMutex = null;
    }
  })();

  return refreshMutex;
}

const PUBLIC_AUTH_PATHS = new Set([
  '/delivery/auth/login',
  '/delivery/auth/register',
  '/delivery/auth/send-otp',
  '/delivery/auth/verify-otp',
  '/delivery/auth/forgot-password',
  '/delivery/auth/reset-password',
  '/delivery/auth/refresh',
  '/delivery/auth/logout',
]);

const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const urlString = typeof args === 'string' ? args : args.url;
  const isAuthBypass = PUBLIC_AUTH_PATHS.has(urlString.split('?')[0]);

  let result = await rawBaseQuery(args, api, extraOptions);
  const initialErrCode = (result.error?.data as { errorCode?: string } | undefined)?.errorCode;

  if (
    result.error?.status === 401 &&
    !isAuthBypass &&
    initialErrCode !== 'INVALID_CURRENT_PASSWORD'
  ) {
    const token = (api.getState() as StateWithAuth)?.auth?.accessToken;
    if (token) {
      const ok = await performTokenRefresh(api, extraOptions);
      if (ok) {
        result = await rawBaseQuery(args, api, extraOptions);
      }
    }
  }

  const errDataObj = result.error?.data as { errorCode?: string; message?: string } | undefined;
  const errCode = errDataObj?.errorCode;
  if (
    !isAuthBypass &&
    result.error &&
    (errCode === 'ACCOUNT_SUSPENDED' ||
      errCode === 'ACCOUNT_DELETED' ||
      errCode === 'SESSION_ROLE_CHANGED' ||
      errCode === 'SESSION_INVALIDATED')
  ) {
    await secureTokenStorage.clearTokens();
    api.dispatch({
      type: 'auth/sessionExpired',
      payload:
        typeof errDataObj?.message === 'string' && errDataObj.message.trim()
          ? errDataObj.message.trim()
          : undefined,
    });
  }

  if (result.data !== undefined) {
    return {
      ...result,
      data: unwrapApiEnvelope(result.data),
    };
  }

  return result;
};

export interface SignedUploadGrant {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  type?: string;
  allowedFormats?: string[];
  maxFileSizeBytes?: number;
  visibility?: string;
  uploadUrl?: string;
}

export const deliveryApi = createApi({
  reducerPath: 'deliveryApi',
  baseQuery: baseQueryWithReauth,
  tagTypes: [...DELIVERY_API_TAGS],
  keepUnusedDataFor: 300,
  refetchOnFocus: false,
  refetchOnReconnect: true,
  endpoints: (builder) => ({
    loginPartner: builder.mutation<
      AuthSessionResponse,
      { identifier: string; password: string; deviceInfo?: Record<string, unknown> }
    >({
      query: ({ identifier, password, deviceInfo }) => ({
        url: '/delivery/auth/login',
        method: 'POST',
        body: {
          identifier: identifier.trim(),
          email: identifier.includes('@') ? identifier.trim() : undefined,
          mobile: !identifier.includes('@') ? identifier.trim() : undefined,
          password,
          deviceInfo,
        },
      }),
    }),

    registerPartner: builder.mutation<
      AuthSessionResponse,
      {
        fullName: string;
        mobile: string;
        email: string;
        password: string;
        confirmPassword: string;
        deviceInfo?: Record<string, unknown>;
      }
    >({
      query: (body) => ({
        url: '/delivery/auth/register',
        method: 'POST',
        body,
      }),
    }),

    sendOtp: builder.mutation<
      { sent: boolean; expiresInSeconds?: number; target?: string },
      {
        channel: 'MOBILE' | 'EMAIL';
        target: string;
        purpose: 'DELIVERY_MOBILE_VERIFY' | 'DELIVERY_EMAIL_VERIFY' | 'PASSWORD_RESET';
      }
    >({
      query: (body) => ({
        url: '/delivery/auth/send-otp',
        method: 'POST',
        body,
      }),
    }),

    verifyOtp: builder.mutation<
      {
        verified: boolean;
        resetToken?: string;
        expiresInSeconds?: number;
        user?: AuthUser;
      },
      {
        channel: 'MOBILE' | 'EMAIL';
        target: string;
        otp: string;
        purpose: 'DELIVERY_MOBILE_VERIFY' | 'DELIVERY_EMAIL_VERIFY' | 'PASSWORD_RESET';
      }
    >({
      query: (body) => ({
        url: '/delivery/auth/verify-otp',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Profile'],
    }),

    forgotPassword: builder.mutation<
      { sent: boolean; channel?: string },
      { identifier: string; channel?: 'MOBILE' | 'EMAIL' }
    >({
      query: (body) => ({
        url: '/delivery/auth/forgot-password',
        method: 'POST',
        body,
      }),
    }),

    resetPassword: builder.mutation<
      { reset: boolean },
      { resetToken: string; password: string; confirmPassword: string }
    >({
      query: (body) => ({
        url: '/delivery/auth/reset-password',
        method: 'POST',
        body,
      }),
    }),

    logoutPartner: builder.mutation<void, { refreshToken?: string }>({
      query: (body) => ({
        url: '/delivery/auth/logout',
        method: 'POST',
        body,
      }),
    }),

    getAuthMe: builder.query<AuthUser, void>({
      query: () => '/delivery/auth/me',
      providesTags: ['Profile'],
    }),

    getPartnerDeletionEligibility: builder.query<PartnerDeletionEligibility, void>({
      query: () => '/delivery/auth/account/deletion-eligibility',
      keepUnusedDataFor: 0,
    }),

    deletePartnerAccount: builder.mutation<
      DeliveryDeleteAccountResponse,
      DeliveryDeleteAccountPayload
    >({
      query: (body) => ({
        url: '/delivery/auth/account/delete',
        method: 'POST',
        body,
      }),
    }),

    getProfile: builder.query<DeliveryPartnerProfile, void>({
      query: () => '/delivery/profile',
      providesTags: ['Profile'],
    }),

    submitOnboardingStep: builder.mutation<
      DeliveryPartnerProfile,
      {
        step: number;
        personalInfo?: Record<string, unknown>;
        locationInfo?: Record<string, unknown>;
        vehicleInfo?: Record<string, unknown>;
        identityInfo?: Record<string, unknown>;
        bankInfo?: Record<string, unknown>;
        workPreferences?: Record<string, unknown>;
        documents?: {
          docType: string;
          cloudinaryPublicId: string;
          originalFileName?: string;
        }[];
        acceptedPolicies?: { policyType: string; version: string }[];
        submit?: boolean;
      }
    >({
      query: (body) => ({
        url: '/delivery/onboarding/step',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Profile', 'SecurityDeposit'],
    }),

    requestSignedDocUpload: builder.mutation<
      SignedUploadGrant,
      { docType: string; mimeType?: string; sizeBytes?: number }
    >({
      query: (body) => ({
        url: '/delivery/documents/signed-upload',
        method: 'POST',
        body,
      }),
    }),

    getPublicZones: builder.query<DeliveryZone[], void>({
      query: () => '/zones/public',
    }),

    getDeliveryPolicies: builder.query<PolicyDocument[], void>({
      query: () => '/delivery/policies',
    }),

    recordPolicyConsent: builder.mutation<void, { policyId: string; version?: string }>({
      query: ({ policyId, version }) => ({
        url: `/policies/${policyId}/consent`,
        method: 'POST',
        body: version ? { version } : {},
      }),
    }),

    getSecurityDeposit: builder.query<SecurityDepositOverview, void>({
      query: () => '/delivery/security-deposit',
      providesTags: ['SecurityDeposit'],
    }),

    getDepositLedger: builder.query<
      { items: SecurityDepositOverview['ledgerEntries']; meta?: { total: number } },
      { page?: number; limit?: number }
    >({
      query: ({ page = 1, limit = 20 } = {}) =>
        `/delivery/security-deposit/ledger?page=${page}&limit=${limit}`,
      providesTags: ['SecurityDeposit'],
    }),

    initiateDepositPayment: builder.mutation<
      InitiateDepositResponse,
      { provider: string; amount?: number; idempotencyKey?: string }
    >({
      query: (body) => ({
        url: '/delivery/security-deposit/initiate',
        method: 'POST',
        body,
      }),
    }),

    verifyDepositPayment: builder.mutation<
      SecurityDepositOverview,
      { paymentRef: string; provider: string; payload?: Record<string, unknown> }
    >({
      query: (body) => ({
        url: '/delivery/security-deposit/verify',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['SecurityDeposit', 'Profile'],
    }),

    requestDepositRefund: builder.mutation<
      { refundRequestId: string; status: string },
      { reason?: string; deactivateAccount?: boolean }
    >({
      query: (body) => ({
        url: '/delivery/security-deposit/refund-request',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['SecurityDeposit', 'Profile'],
    }),

    submitDepositDispute: builder.mutation<
      { disputed: boolean },
      { reason: string; refundRequestId?: string }
    >({
      query: (body) => ({
        url: '/delivery/security-deposit/dispute',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['SecurityDeposit'],
    }),

    toggleDuty: builder.mutation<
      {
        partnerId: string;
        isOnline: boolean;
        dutyStatus: string;
        securityDepositStatus?: string;
        lastHeartbeatAt?: string;
      },
      {
        action: 'GO_ONLINE' | 'GO_OFFLINE' | 'START_BREAK' | 'END_BREAK';
        lat?: number;
        lng?: number;
      }
    >({
      query: (body) => ({
        url: '/delivery/duty',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Profile', 'DeliveryOrders'],
    }),

    sendHeartbeat: builder.mutation<
      { acknowledged: boolean; dutyStatus?: string },
      { lat: number; lng: number; heading?: number; speedKmh?: number; batteryPct?: number }
    >({
      query: (body) => ({
        url: '/delivery/location/heartbeat',
        method: 'POST',
        body,
      }),
    }),

    getOrders: builder.query<
      { partnerId?: string; jobs: DeliveryJob[] },
      { bucket?: string; jobType?: 'FORWARD' | 'REVERSE' }
    >({
      query: ({ bucket = 'ALL', jobType } = {}) => {
        const params = new URLSearchParams();
        if (bucket) params.set('bucket', bucket);
        if (jobType) params.set('jobType', jobType);
        return `/delivery/orders?${params.toString()}`;
      },
      providesTags: ['DeliveryOrders'],
    }),

    getOrderDetail: builder.query<DeliveryJob, string>({
      query: (deliveryId) => `/delivery/orders/${deliveryId}`,
      providesTags: (_res, _err, deliveryId) => [
        { type: 'DeliveryOrderDetail', id: deliveryId },
      ],
    }),

    acceptOrder: builder.mutation<DeliveryJob, string>({
      query: (deliveryId) => ({
        url: `/delivery/orders/${deliveryId}/accept`,
        method: 'POST',
      }),
      invalidatesTags: ['DeliveryOrders', 'Profile', 'Batches'],
    }),

    rejectOrder: builder.mutation<
      { rejected: boolean },
      { deliveryId: string; reason?: string }
    >({
      query: ({ deliveryId, reason }) => ({
        url: `/delivery/orders/${deliveryId}/reject`,
        method: 'POST',
        body: reason ? { reason } : {},
      }),
      invalidatesTags: ['DeliveryOrders'],
    }),

    confirmPickup: builder.mutation<
      DeliveryJob,
      {
        deliveryId: string;
        barcodeScanned?: string;
        pickupProofUrl?: string;
        packageCount?: number;
        saveProofOnly?: boolean;
      }
    >({
      query: ({ deliveryId, ...body }) => ({
        url: `/delivery/orders/${deliveryId}/pickup`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (_r, _e, { deliveryId }) => [
        'DeliveryOrders',
        'Batches',
        { type: 'DeliveryOrderDetail', id: deliveryId },
      ],
    }),

    updateOrderStatus: builder.mutation<
      DeliveryJob,
      { deliveryId: string; status: string }
    >({
      query: ({ deliveryId, status }) => ({
        url: `/delivery/orders/${deliveryId}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: (_r, _e, { deliveryId }) => [
        'DeliveryOrders',
        'Batches',
        { type: 'DeliveryOrderDetail', id: deliveryId },
      ],
    }),

    completeDelivery: builder.mutation<
      DeliveryJob,
      {
        deliveryId: string;
        otp: string;
        deliveryProofUrl?: string;
        gpsLat?: number;
        gpsLng?: number;
        codCollectedAmount?: number;
        codCollectionMethod?: 'CASH' | 'UPI' | 'QR';
      }
    >({
      query: ({ deliveryId, ...body }) => ({
        url: `/delivery/orders/${deliveryId}/complete`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (_r, _e, { deliveryId }) => [
        'DeliveryOrders',
        'Batches',
        'Earnings',
        'Wallet',
        'CodSummary',
        'Performance',
        'Incentives',
        'Profile',
        { type: 'DeliveryOrderDetail', id: deliveryId },
      ],
    }),

    failDelivery: builder.mutation<
      DeliveryJob,
      { deliveryId: string; reason: string; note?: string; proofUrl?: string }
    >({
      query: ({ deliveryId, ...body }) => ({
        url: `/delivery/orders/${deliveryId}/fail`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (_r, _e, { deliveryId }) => [
        'DeliveryOrders',
        'Batches',
        'Performance',
        'Profile',
        { type: 'DeliveryOrderDetail', id: deliveryId },
      ],
    }),

    collectReplacementOldItem: builder.mutation<
      DeliveryJob,
      { deliveryId: string; proofUrl?: string; notes?: string }
    >({
      query: ({ deliveryId, ...body }) => ({
        url: `/delivery/orders/${deliveryId}/replacement/collect-old`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (_r, _e, { deliveryId }) => [
        'DeliveryOrders',
        { type: 'DeliveryOrderDetail', id: deliveryId },
      ],
    }),

    getBatches: builder.query<DeliveryBatch[], void>({
      query: () => '/delivery/batches',
      providesTags: ['Batches'],
    }),

    getBatchDetail: builder.query<{ batch: DeliveryBatch; jobs: DeliveryJob[] }, string>({
      query: (batchId) => `/delivery/batches/${batchId}`,
      providesTags: ['Batches'],
    }),

    getPerformance: builder.query<PerformanceMetrics, void>({
      query: () => '/delivery/performance',
      providesTags: ['Performance'],
    }),

    getEarningsSummary: builder.query<EarningsSummary, void>({
      query: () => '/delivery/earnings/summary',
      providesTags: ['Earnings'],
    }),

    getEarningsHistory: builder.query<
      { items: EarningRecord[]; meta?: { total: number; totalPages?: number } },
      { page?: number; limit?: number; period?: 'TODAY' | 'WEEK' | 'MONTH' | 'ALL' }
    >({
      query: ({ page = 1, limit = 20, period = 'ALL' } = {}) =>
        `/delivery/earnings/history?page=${page}&limit=${limit}&period=${period}`,
      providesTags: ['Earnings'],
    }),

    getWallet: builder.query<WalletOverview, void>({
      query: () => '/delivery/wallet',
      providesTags: ['Wallet'],
    }),

    getWalletTransactions: builder.query<
      { items: WalletTransaction[]; meta?: { total: number } },
      { page?: number; limit?: number; entryType?: string }
    >({
      query: ({ page = 1, limit = 25, entryType } = {}) => {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
        });
        if (entryType) params.set('entryType', entryType);
        return `/delivery/wallet/transactions?${params.toString()}`;
      },
      providesTags: ['Wallet'],
    }),

    withdrawWallet: builder.mutation<
      PayoutRecord,
      { amount: number; idempotencyKey?: string }
    >({
      query: (body) => ({
        url: '/delivery/wallet/withdraw',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Wallet', 'Payouts', 'Earnings'],
    }),

    getPayouts: builder.query<
      { items?: PayoutRecord[]; withdrawals?: PayoutRecord[]; meta?: { total: number } },
      { page?: number; limit?: number }
    >({
      query: ({ page = 1, limit = 20 } = {}) =>
        `/delivery/payouts?page=${page}&limit=${limit}`,
      providesTags: ['Payouts'],
    }),

    getCodSummary: builder.query<
      CodSummaryResponse,
      { page?: number; limit?: number; status?: string }
    >({
      query: ({ page = 1, limit = 20, status } = {}) => {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
        });
        if (status) params.set('status', status);
        return `/delivery/cod/summary?${params.toString()}`;
      },
      providesTags: ['CodSummary'],
    }),

    submitCodSettlement: builder.mutation<
      { settled: boolean },
      {
        suborderId: string;
        collectedAmount: number;
        collectionMethod: 'CASH' | 'UPI' | 'QR';
        depositReference?: string;
        depositProofUrl?: string;
        disputeNote?: string;
      }
    >({
      query: (body) => ({
        url: '/delivery/cod/settlement',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['CodSummary', 'Wallet', 'Earnings'],
    }),

    getIncentives: builder.query<
      { progress?: Record<string, unknown>; campaigns: IncentiveCampaign[] },
      void
    >({
      query: () => '/delivery/incentives',
      providesTags: ['Incentives'],
    }),

    getCompensationRules: builder.query<
      { applicableRule?: CompensationRule | null; allActiveRules: CompensationRule[] },
      { zone?: string; vehicleType?: string }
    >({
      query: ({ zone, vehicleType } = {}) => {
        const params = new URLSearchParams();
        if (zone) params.set('zone', zone);
        if (vehicleType) params.set('vehicleType', vehicleType);
        return `/delivery/compensation-rules?${params.toString()}`;
      },
    }),

    getNotifications: builder.query<
      { items: NotificationItem[]; total?: number; unreadCount?: number },
      { status?: string; category?: string; search?: string; page?: number; limit?: number }
    >({
      query: ({ status, category, search, page = 1, limit = 25 } = {}) => {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
        });
        if (status) params.set('status', status);
        if (category) params.set('category', category);
        if (search) params.set('search', search);
        return `/delivery/notifications?${params.toString()}`;
      },
      providesTags: ['Notifications'],
    }),

    getUnreadNotificationCount: builder.query<{ count?: number; unreadCount?: number }, void>({
      query: () => '/delivery/notifications/unread-count',
      providesTags: ['Notifications'],
    }),

    markNotificationRead: builder.mutation<void, string>({
      query: (id) => ({
        url: `/delivery/notifications/${id}/read`,
        method: 'PATCH',
      }),
      invalidatesTags: ['Notifications'],
    }),

    markAllNotificationsRead: builder.mutation<void, void>({
      query: () => ({
        url: '/delivery/notifications/read-all',
        method: 'POST',
      }),
      invalidatesTags: ['Notifications'],
    }),

    getNotificationPreferences: builder.query<Record<string, unknown>, void>({
      query: () => '/delivery/notifications/preferences',
      providesTags: ['NotificationPreferences'],
    }),

    updateNotificationPreferences: builder.mutation<
      Record<string, unknown>,
      Record<string, unknown>
    >({
      query: (body) => ({
        url: '/delivery/notifications/preferences',
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['NotificationPreferences'],
    }),

    registerDeviceToken: builder.mutation<
      void,
      {
        token: string;
        tokenType?: 'EXPO' | 'FCM' | 'APNS';
        platform: 'android' | 'ios' | 'web';
        deviceId?: string;
        deviceName?: string;
        appVersion?: string;
        appName?: string;
      }
    >({
      query: (body) => ({
        url: '/delivery/devices/register',
        method: 'POST',
        body,
      }),
    }),

    unregisterDeviceToken: builder.mutation<void, { token?: string; deviceId?: string }>({
      query: (body) => ({
        url: '/delivery/devices/unregister',
        method: 'POST',
        body,
      }),
    }),

    getSupportKb: builder.query<SupportKbArticle[], void>({
      query: () => '/delivery/support/kb',
      providesTags: ['Support'],
    }),

    getSupportTickets: builder.query<
      { items: SupportTicket[]; meta?: { total: number } },
      { page?: number; limit?: number; status?: string }
    >({
      query: ({ page = 1, limit = 20, status } = {}) => {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
        });
        if (status) params.set('status', status);
        return `/delivery/support/tickets?${params.toString()}`;
      },
      providesTags: ['Support'],
    }),

    getSupportTicketDetail: builder.query<SupportTicket, string>({
      query: (id) => `/delivery/support/tickets/${id}`,
      providesTags: ['Support'],
    }),

    createSupportTicket: builder.mutation<
      SupportTicket,
      {
        subject: string;
        category: string;
        priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
        description: string;
        relatedOrderId?: string;
        attachments?: string[];
      }
    >({
      query: (body) => ({
        url: '/delivery/support/tickets',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Support'],
    }),

    replySupportTicket: builder.mutation<
      SupportTicket,
      { id: string; body: string; attachments?: string[] }
    >({
      query: ({ id, ...body }) => ({
        url: `/delivery/support/tickets/${id}/reply`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Support'],
    }),

    reopenSupportTicket: builder.mutation<SupportTicket, { id: string; reason?: string }>({
      query: ({ id, reason }) => ({
        url: `/delivery/support/tickets/${id}/reopen`,
        method: 'POST',
        body: reason ? { reason } : {},
      }),
      invalidatesTags: ['Support'],
    }),

    submitSupportCsat: builder.mutation<
      void,
      { id: string; rating: number; comment?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/delivery/support/tickets/${id}/csat`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Support'],
    }),

    requestSupportMediaUpload: builder.mutation<
      SignedUploadGrant,
      { mimeType?: string; fileName?: string }
    >({
      query: (body) => ({
        url: '/delivery/support/media/signed-upload',
        method: 'POST',
        body,
      }),
    }),
  }),
});

export const {
  useLoginPartnerMutation,
  useRegisterPartnerMutation,
  useSendOtpMutation,
  useVerifyOtpMutation,
  useForgotPasswordMutation,
  useResetPasswordMutation,
  useLogoutPartnerMutation,
  useGetAuthMeQuery,
  useLazyGetPartnerDeletionEligibilityQuery,
  useDeletePartnerAccountMutation,
  useGetProfileQuery,
  useSubmitOnboardingStepMutation,
  useRequestSignedDocUploadMutation,
  useGetPublicZonesQuery,
  useGetDeliveryPoliciesQuery,
  useRecordPolicyConsentMutation,
  useGetSecurityDepositQuery,
  useGetDepositLedgerQuery,
  useInitiateDepositPaymentMutation,
  useVerifyDepositPaymentMutation,
  useRequestDepositRefundMutation,
  useSubmitDepositDisputeMutation,
  useToggleDutyMutation,
  useSendHeartbeatMutation,
  useGetOrdersQuery,
  useGetOrderDetailQuery,
  useAcceptOrderMutation,
  useRejectOrderMutation,
  useConfirmPickupMutation,
  useUpdateOrderStatusMutation,
  useCompleteDeliveryMutation,
  useFailDeliveryMutation,
  useCollectReplacementOldItemMutation,
  useGetBatchesQuery,
  useGetBatchDetailQuery,
  useGetPerformanceQuery,
  useGetEarningsSummaryQuery,
  useGetEarningsHistoryQuery,
  useGetWalletQuery,
  useGetWalletTransactionsQuery,
  useWithdrawWalletMutation,
  useGetPayoutsQuery,
  useGetCodSummaryQuery,
  useSubmitCodSettlementMutation,
  useGetIncentivesQuery,
  useGetCompensationRulesQuery,
  useGetNotificationsQuery,
  useGetUnreadNotificationCountQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
  useGetNotificationPreferencesQuery,
  useUpdateNotificationPreferencesMutation,
  useRegisterDeviceTokenMutation,
  useUnregisterDeviceTokenMutation,
  useGetSupportKbQuery,
  useGetSupportTicketsQuery,
  useGetSupportTicketDetailQuery,
  useCreateSupportTicketMutation,
  useReplySupportTicketMutation,
  useReopenSupportTicketMutation,
  useSubmitSupportCsatMutation,
  useRequestSupportMediaUploadMutation,
} = deliveryApi;
