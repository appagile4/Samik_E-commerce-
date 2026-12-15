import { sellerApi } from './sellerApi';

export interface NotificationItemRecord {
  _id: string;
  userId: string;
  recipientRole?: string | null;
  campaignId?: string | null;
  eventId: string;
  title: string;
  body: string;
  description?: string | null;
  category?: string;
  customCategory?: string | null;
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  imageUrl?: string | null;
  icon?: string | null;
  actionUrl?: string | null;
  channel: string;
  isRead: boolean;
  readAt?: string | null;
  isArchived?: boolean;
  clickedAt?: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  items: NotificationItemRecord[];
  unreadCount: number;
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface RegisteredPushDeviceRecord {
  id: string;
  deviceId: string | null;
  platform: 'android' | 'ios' | 'web';
  tokenType: 'EXPO' | 'FCM' | 'APNS' | 'WEB_PUSH';
  tokenPreview: string;
  browserName: string | null;
  osName: string | null;
  deviceName: string | null;
  isActive: boolean;
  tokenStatus: 'ACTIVE' | 'INVALID' | 'LOGGED_OUT' | 'EXPIRED';
  lastSeenAt: string;
  deactivatedAt: string | null;
  deactivationReason: string | null;
  lastDeliveryStatus: string | null;
  lastError: string | null;
}

export interface NotificationPreferenceRecord {
  userId: string;
  role: string;
  categoryPreferences: Record<string, boolean>;
  channelPreferences: Record<string, boolean>;
  marketingConsent: { emailPromotions: boolean; smsPromotions: boolean };
  mandatoryCategories: string[];
  lockedKeys: string[];
}

export interface AudienceDefinitionPayload {
  audienceType:
    | 'EVERYONE'
    | 'ROLE'
    | 'MULTIPLE_ROLES'
    | 'DEPARTMENT'
    | 'TEAM'
    | 'INDIVIDUALS'
    | 'FILTERS';
  includeSuperAdmins?: boolean;
  selectedRoles?: string[];
  excludedRoles?: string[];
  selectedDepartments?: string[];
  selectedTeams?: string[];
  selectedUserIds?: string[];
  filters?: Record<string, unknown>;
}

export interface AudiencePreviewResponse {
  audienceType: string;
  selectedRoles: string[];
  excludedRoles: string[];
  selectedDepartments: string[];
  selectedTeams: string[];
  selectedIndividualCount: number;
  eligibleCount: number;
  excludedCount: number;
  invalidContactCount: number;
  invalidByChannel: { EMAIL: number; SMS: number };
  duplicateCount: number;
  byRole: Record<string, number>;
  byDepartment: Record<string, number>;
  samplePreview: Array<{
    userId: string;
    displayName: string;
    role: string;
    department: string | null;
    city: string | null;
    maskedEmail: string | null;
    maskedPhone: string | null;
  }>;
}

export interface BroadcastCampaignRecord {
  _id: string;
  campaignName: string;
  title: string;
  message: string;
  description?: string | null;
  imageUrl?: string | null;
  icon?: string | null;
  category: string;
  customCategory?: string | null;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  actionUrl?: string | null;
  audienceType: string;
  audienceDefinition: AudienceDefinitionPayload;
  selectedRoles: string[];
  excludedRoles: string[];
  selectedDepartments: string[];
  selectedTeams: string[];
  selectedUserIds: string[];
  filters: Record<string, unknown>;
  channels: string[];
  scheduleAt?: string | null;
  timezone: string;
  status: string;
  approvalRequired: boolean;
  approvedBy?: string | null;
  createdBy: string;
  createdByRole: string;
  createdAt: string;
  sentAt?: string | null;
  cancelledAt?: string | null;
  stats: {
    estimatedRecipients: number;
    excludedCount: number;
    invalidContactCount: number;
    duplicateCount: number;
    totalJobs: number;
    queuedCount: number;
    processingCount: number;
    providerAcceptedCount: number;
    deliveredCount: number;
    failedCount: number;
    skippedCount: number;
    readCount: number;
    clickedCount: number;
  };
}

export interface NotificationDeliveryItem {
  _id: string;
  campaignId: string;
  recipientUserId: string;
  recipientRole: string;
  recipientDepartment?: string | null;
  channel: string;
  provider: string;
  providerMessageId?: string | null;
  status: string;
  attemptCount: number;
  lastAttemptAt?: string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  clickedAt?: string | null;
  failureReason?: string | null;
  createdAt: string;
}

export interface NotificationAnalyticsResponse {
  kpis: {
    totalNotificationsSent: number;
    totalBroadcastCampaigns: number;
    totalRecipientsReached: number;
    successfullyDelivered: number;
    providerAccepted: number;
    pushNotificationsSent: number;
    emailNotificationsSent: number;
    smsNotificationsSent: number;
    failedNotifications: number;
    pendingNotifications: number;
    scheduledNotifications: number;
    draftNotifications: number;
    readNotifications: number;
    unreadNotifications: number;
    clickThroughRatePct: number;
  };
  charts: {
    dailySent: Array<{ _id: string; sent: number; failed: number }>;
    weeklyActivity: Array<{ week: string; sent: number; failed: number }>;
    monthlyActivity: Array<{ _id: string; sent: number; failed: number }>;
    roleDistribution: Array<{ role: string; count: number }>;
    channelPerformance: Array<{
      channel: string;
      total: number;
      accepted: number;
      delivered: number;
      failed: number;
      skipped: number;
    }>;
    readVsUnread: Array<{ label: string; count: number }>;
    failedVsSuccessful: Array<{ label: string; count: number }>;
  };
  providers: {
    inAppReady: boolean;
    realtimeSocketReady: boolean;
    push: Record<string, unknown>;
    emailConfigured: boolean;
    smsConfigured: boolean;
    smsProvider: string;
  };
}

export const notificationCenterApi = sellerApi.injectEndpoints({
  endpoints: (builder) => ({
    // User Center
    getMyNotificationCenter: builder.query<
      NotificationListResponse,
      { status?: string; category?: string; search?: string; page?: number; limit?: number }
    >({
      query: (params) => ({ url: '/notifications', params }),
      providesTags: ['NotificationCenter'],
    }),
    getUnreadNotificationCount: builder.query<{ unreadCount: number }, void>({
      query: () => '/notifications/unread-count',
      providesTags: ['NotificationCenter'],
    }),
    markUserNotificationRead: builder.mutation<NotificationItemRecord, string>({
      query: (id) => ({ url: `/notifications/${id}/read`, method: 'PATCH' }),
      invalidatesTags: ['NotificationCenter'],
    }),
    markUserNotificationUnread: builder.mutation<NotificationItemRecord, string>({
      query: (id) => ({ url: `/notifications/${id}/unread`, method: 'PATCH' }),
      invalidatesTags: ['NotificationCenter'],
    }),
    markAllUserNotificationsRead: builder.mutation<{ updatedCount: number }, void>({
      query: () => ({ url: '/notifications/read-all', method: 'PATCH' }),
      invalidatesTags: ['NotificationCenter'],
    }),
    archiveUserNotification: builder.mutation<NotificationItemRecord, string>({
      query: (id) => ({ url: `/notifications/${id}/archive`, method: 'PATCH' }),
      invalidatesTags: ['NotificationCenter'],
    }),
    trackUserNotificationClick: builder.mutation<NotificationItemRecord, string>({
      query: (id) => ({ url: `/notifications/${id}/click`, method: 'POST' }),
      invalidatesTags: ['NotificationCenter'],
    }),
    getMyNotificationPreferences: builder.query<NotificationPreferenceRecord, void>({
      query: () => '/notifications/preferences',
      providesTags: ['NotificationPreferences'],
    }),
    getMyRegisteredPushDevices: builder.query<RegisteredPushDeviceRecord[], void>({
      query: () => '/notifications/devices',
      providesTags: ['NotificationPreferences', 'NotificationCenter'],
    }),
    removeRegisteredPushDevice: builder.mutation<{ deactivated: number }, string>({
      query: (deviceId) => ({
        url: `/notifications/devices/${encodeURIComponent(deviceId)}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['NotificationPreferences', 'NotificationCenter'],
    }),
    updateMyNotificationPreferences: builder.mutation<
      NotificationPreferenceRecord,
      {
        categoryPreferences?: Record<string, boolean>;
        channelPreferences?: Record<string, boolean>;
        marketingConsent?: { emailPromotions?: boolean; smsPromotions?: boolean };
      }
    >({
      query: (body) => ({ url: '/notifications/preferences', method: 'PUT', body }),
      invalidatesTags: ['NotificationPreferences'],
    }),

    // Admin Broadcast Console
    getAdminNotificationAnalytics: builder.query<NotificationAnalyticsResponse, void>({
      query: () => '/admin/notifications/analytics',
      providesTags: ['NotificationAnalytics'],
    }),
    previewAdminAudience: builder.mutation<
      AudiencePreviewResponse,
      { audience: AudienceDefinitionPayload; channels?: string[] }
    >({
      query: (body) => ({ url: '/admin/notifications/preview-audience', method: 'POST', body }),
    }),
    searchAdminRecipients: builder.query<
      Array<{
        userId: string;
        fullName: string;
        role: string;
        department: string | null;
        employeeId: string | null;
        bloggerId: string | null;
        vendorId: string | null;
        deliveryPartnerId: string | null;
        maskedEmail: string | null;
        maskedPhone: string | null;
      }>,
      { search?: string; role?: string; department?: string; limit?: number }
    >({
      query: (params) => ({ url: '/admin/notifications/recipients/search', params }),
    }),
    createAdminBroadcast: builder.mutation<BroadcastCampaignRecord, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/notifications/broadcast', method: 'POST', body }),
      invalidatesTags: ['NotificationCampaigns', 'NotificationAnalytics'],
    }),
    getAdminCampaigns: builder.query<
      { items: BroadcastCampaignRecord[]; meta: { page: number; limit: number; total: number; totalPages: number } },
      { status?: string; category?: string; search?: string; page?: number; limit?: number }
    >({
      query: (params) => ({ url: '/admin/notifications/campaigns', params }),
      providesTags: ['NotificationCampaigns'],
    }),
    getAdminCampaignDetail: builder.query<BroadcastCampaignRecord, string>({
      query: (id) => `/admin/notifications/campaigns/${id}`,
      providesTags: ['NotificationCampaigns'],
    }),
    updateAdminCampaign: builder.mutation<
      BroadcastCampaignRecord,
      { id: string; body: Record<string, unknown> }
    >({
      query: ({ id, body }) => ({ url: `/admin/notifications/campaigns/${id}`, method: 'PUT', body }),
      invalidatesTags: ['NotificationCampaigns'],
    }),
    sendAdminCampaign: builder.mutation<
      BroadcastCampaignRecord,
      { id: string; confirmHighImpact?: boolean }
    >({
      query: ({ id, confirmHighImpact }) => ({
        url: `/admin/notifications/campaigns/${id}/send`,
        method: 'POST',
        body: { confirmHighImpact },
      }),
      invalidatesTags: ['NotificationCampaigns', 'NotificationAnalytics'],
    }),
    approveAdminCampaign: builder.mutation<BroadcastCampaignRecord, string>({
      query: (id) => ({ url: `/admin/notifications/campaigns/${id}/approve`, method: 'POST' }),
      invalidatesTags: ['NotificationCampaigns'],
    }),
    cancelAdminCampaign: builder.mutation<BroadcastCampaignRecord, string>({
      query: (id) => ({ url: `/admin/notifications/campaigns/${id}/cancel`, method: 'POST' }),
      invalidatesTags: ['NotificationCampaigns', 'NotificationAnalytics'],
    }),
    duplicateAdminCampaign: builder.mutation<BroadcastCampaignRecord, string>({
      query: (id) => ({ url: `/admin/notifications/campaigns/${id}/duplicate`, method: 'POST' }),
      invalidatesTags: ['NotificationCampaigns'],
    }),
    retryAdminCampaignFailed: builder.mutation<{ queued: number }, string>({
      query: (id) => ({ url: `/admin/notifications/campaigns/${id}/retry-failed`, method: 'POST' }),
      invalidatesTags: ['NotificationCampaigns', 'NotificationAnalytics'],
    }),
    retrySingleNotificationDelivery: builder.mutation<NotificationDeliveryItem, string>({
      query: (deliveryId) => ({
        url: `/admin/notifications/deliveries/${deliveryId}/retry`,
        method: 'POST',
      }),
      invalidatesTags: ['NotificationCampaigns', 'NotificationAnalytics'],
    }),
    getAdminCampaignDeliveries: builder.query<
      { items: NotificationDeliveryItem[]; meta: { page: number; limit: number; total: number; totalPages: number } },
      {
        campaignId: string;
        role?: string;
        department?: string;
        channel?: string;
        status?: string;
        userId?: string;
        from?: string;
        to?: string;
        page?: number;
        limit?: number;
      }
    >({
      query: ({ campaignId, ...params }) => ({
        url: `/admin/notifications/campaigns/${campaignId}/deliveries`,
        params,
      }),
      providesTags: ['NotificationCampaigns'],
    }),
    getAdminNotificationTemplates: builder.query<
      Array<{
        _id: string;
        eventKey: string;
        name: string;
        category: string;
        roleScope: string[];
        titleTemplate: string;
        bodyTemplate: string;
        channels: string[];
        placeholders: string[];
        status: string;
        isActive: boolean;
      }>,
      { status?: string } | void
    >({
      query: (params) => ({ url: '/admin/notifications/templates', params: params || undefined }),
      providesTags: ['NotificationCategories'],
    }),
    upsertAdminNotificationTemplate: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/notifications/templates', method: 'POST', body }),
      invalidatesTags: ['NotificationCategories'],
    }),
    archiveAdminNotificationTemplate: builder.mutation<unknown, string>({
      query: (id) => ({ url: `/admin/notifications/templates/${id}`, method: 'DELETE' }),
      invalidatesTags: ['NotificationCategories'],
    }),
    getAdminNotificationCategories: builder.query<
      Array<{
        _id: string;
        key: string;
        name: string;
        description: string;
        icon: string;
        isMandatory: boolean;
        isSystem: boolean;
        isActive: boolean;
      }>,
      void
    >({
      query: () => '/admin/notifications/categories',
      providesTags: ['NotificationCategories'],
    }),
    upsertAdminNotificationCategory: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/notifications/categories', method: 'POST', body }),
      invalidatesTags: ['NotificationCategories'],
    }),
    getAdminNotificationSettings: builder.query<
      { settings: Record<string, unknown>; providers: NotificationAnalyticsResponse['providers'] },
      void
    >({
      query: () => '/admin/notifications/settings',
      providesTags: ['NotificationCategories'],
    }),
    updateAdminNotificationSettings: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/notifications/settings', method: 'PUT', body }),
      invalidatesTags: ['NotificationCategories'],
    }),
    getAdminNotificationAuditLogs: builder.query<
      {
        items: Array<{
          _id: string;
          actorId: string;
          actorRole: string;
          action: string;
          campaignId?: string | null;
          targetId?: string | null;
          metadata?: Record<string, unknown>;
          createdAt: string;
        }>;
        meta: { page: number; limit: number; total: number; totalPages: number };
      },
      { page?: number; limit?: number }
    >({
      query: (params) => ({ url: '/admin/notifications/audit-logs', params }),
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetMyNotificationCenterQuery,
  useGetUnreadNotificationCountQuery,
  useMarkUserNotificationReadMutation,
  useMarkUserNotificationUnreadMutation,
  useMarkAllUserNotificationsReadMutation,
  useArchiveUserNotificationMutation,
  useTrackUserNotificationClickMutation,
  useGetMyNotificationPreferencesQuery,
  useGetMyRegisteredPushDevicesQuery,
  useRemoveRegisteredPushDeviceMutation,
  useUpdateMyNotificationPreferencesMutation,
  useGetAdminNotificationAnalyticsQuery,
  usePreviewAdminAudienceMutation,
  useSearchAdminRecipientsQuery,
  useCreateAdminBroadcastMutation,
  useGetAdminCampaignsQuery,
  useGetAdminCampaignDetailQuery,
  useUpdateAdminCampaignMutation,
  useSendAdminCampaignMutation,
  useApproveAdminCampaignMutation,
  useCancelAdminCampaignMutation,
  useDuplicateAdminCampaignMutation,
  useRetryAdminCampaignFailedMutation,
  useRetrySingleNotificationDeliveryMutation,
  useGetAdminCampaignDeliveriesQuery,
  useGetAdminNotificationTemplatesQuery,
  useUpsertAdminNotificationTemplateMutation,
  useArchiveAdminNotificationTemplateMutation,
  useGetAdminNotificationCategoriesQuery,
  useUpsertAdminNotificationCategoryMutation,
  useGetAdminNotificationSettingsQuery,
  useUpdateAdminNotificationSettingsMutation,
  useGetAdminNotificationAuditLogsQuery,
} = notificationCenterApi;
