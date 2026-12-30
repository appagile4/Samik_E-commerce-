import { sellerApi } from './sellerApi';

export interface PaymentGatewayConfigItem {
  id?: string;
  provider: string;
  displayName: string;
  isEnabled: boolean;
  mode: 'SANDBOX' | 'LIVE';
  supportedMethodsJson: string[];
  minOrderAmount?: string | number | null;
  maxOrderAmount?: string | number | null;
}

export interface PolicyDocumentItem {
  id: string;
  policyType: string;
  version: string;
  title: string;
  summary?: string | null;
  contentMarkdown: string;
  targetRoles: string[];
  effectiveDate: string;
  status: 'DRAFT' | 'PUBLISHED' | 'RETIRED';
  publishedAt?: string | null;
  _count?: { consents: number };
}

export interface AdPricingRuleItem {
  id?: string;
  name: string;
  campaignCreateFee: string | number;
  creativeReviewFee: string | number;
  homepageSlotDailyFee: string | number;
  categorySlotDailyFee: string | number;
  featuredListingFee: string | number;
  minCpcBid: string | number;
  minCpmBid: string | number;
  locationSurchargePct: string | number;
  festivalSurchargePct: string | number;
  urgentApprovalFee: string | number;
  taxRatePct: string | number;
}

export interface AdCampaignItem {
  id: string;
  vendorId: string;
  name: string;
  adType: string;
  billingModel: string;
  billingMode: string;
  placement: string;
  categoryId?: string | null;
  targetKeywords: string[];
  targetLocations: string[];
  dailyBudget: string | number;
  totalBudget: string | number;
  spentAmount: string | number;
  todaySpend: string | number;
  bidAmount: string | number;
  extraChargesTotal: string | number;
  taxAmount: string | number;
  impressionsCount: number;
  validClicksCount: number;
  fraudClicksCount: number;
  conversionsCount: number;
  attributedRevenue: string | number;
  status: string;
  rejectionReason?: string | null;
  startDate: string;
  endDate: string;
  createdAt: string;
  products?: Array<{ id: string; productId: string }>;
}

export interface CompensationRuleItem {
  id: string;
  name: string;
  version: number;
  isActive: boolean;
  modelType: string;
  baseAmount: string | number;
  perDeliveryAmount: string | number;
  perKmRate: string | number;
  fixedDailyPay: string | number;
  fixedWeeklyPay: string | number;
  fixedMonthlyPay: string | number;
  waitingPerMinRate: string | number;
  peakHourAllowance: string | number;
  attendanceBonus: string | number;
  nightBonus?: string | number;
  nightMultiplier?: string | number;
  nightStartTime?: string;
  nightEndTime?: string;
  weekendBonus?: string | number;
  loadingAllowance?: string | number;
  priorityBonus?: string | number;
  codHandlingBonus?: string | number;
  baseDistanceKm?: string | number;
  minGuaranteedAmount: string | number;
  maxEarningCap?: string | number | null;
  zone?: string | null;
  vehicleType?: string | null;
  payoutSchedule: string;
}

export interface DeliveryZoneItem {
  _id: string;
  name: string;
  code: string;
  city: string;
  province: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  isActive: boolean;
  surgeMultiplier: number;
  allowedVehicleTypes?: string[];
}

export interface SecurityDepositConfigItem {
  id: string;
  vehicleType: string;
  requiredAmount: string | number;
  isDepositRequired: boolean;
  allowPartialPayment: boolean;
  minPartialAmount: string | number;
  dueDaysAfterApproval: number;
  refundEligibilityNote?: string | null;
  isActive: boolean;
}

export interface DeliveryTaskItem {
  _id: string;
  orderId: string;
  suborderId: string;
  vendorId: string;
  storeId: string;
  jobType: 'FORWARD' | 'REVERSE';
  returnRequestId?: string | null;
  pickupLat: number;
  pickupLng: number;
  dropLat: number;
  dropLng: number;
  distanceKm: number;
  codAmountToCollect: string;
  status: string;
  barcodeScanned?: string | null;
  pickupProofUrl?: string | null;
  deliveryProofUrl?: string | null;
  failureReason?: string | null;
  createdAt: string;
  completedAt?: string | null;
}

export const platformApi = sellerApi.injectEndpoints({
  overrideExisting: false,
  endpoints: (builder) => ({
    // ---- PAYMENTS & CHECKOUT ----
    getActiveGateways: builder.query<PaymentGatewayConfigItem[], void>({
      query: () => '/payments/gateways/active',
      providesTags: ['Payments'],
    }),
    initiatePayment: builder.mutation<
      {
        paymentId?: string;
        id?: string;
        provider: string;
        redirectUrl?: string;
        formFields?: Record<string, string>;
        checkoutOptions?: Record<string, unknown>;
        providerRef?: string;
      },
      { orderId: string; provider: string; idempotencyKey?: string }
    >({
      query: (body) => ({ url: '/payments/initiate', method: 'POST', body }),
      invalidatesTags: ['Payments'],
    }),
    retryPayment: builder.mutation<
      {
        paymentId: string;
        attemptNumber: number;
        provider: string;
        providerRef?: string;
        redirectUrl?: string;
        formFields?: Record<string, string>;
      },
      { paymentId: string; provider: string }
    >({
      query: ({ paymentId, provider }) => ({
        url: `/payments/${paymentId}/retry`,
        method: 'POST',
        body: { provider },
      }),
      invalidatesTags: ['Payments'],
    }),
    verifyPayment: builder.mutation<unknown, { paymentId: string; providerRef: string; payload?: Record<string, unknown> }>({
      query: (body) => ({ url: '/payments/verify', method: 'POST', body }),
      invalidatesTags: ['Payments'],
    }),
    getPaymentDetail: builder.query<Record<string, unknown>, string>({
      query: (paymentId) => `/payments/${paymentId}`,
      providesTags: ['Payments'],
    }),
    getMyPayments: builder.query<Array<Record<string, unknown>>, void>({
      query: () => '/payments/my',
      providesTags: ['Payments'],
    }),

    // ---- CUSTOMER RETURNS & REPLACEMENTS ----
    getReturnPolicies: builder.query<Array<Record<string, unknown>>, void>({
      query: () => '/return-policies',
      providesTags: ['Returns'],
    }),
    getMyReturns: builder.query<
      { returns: Array<Record<string, unknown>>; replacements: Array<Record<string, unknown>> },
      void
    >({
      query: () => '/returns/my',
      providesTags: ['Returns'],
    }),
    submitReturnRequest: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/returns', method: 'POST', body }),
      invalidatesTags: ['Returns'],
    }),
    createReplacementRequest: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/replacements', method: 'POST', body }),
      invalidatesTags: ['Returns'],
    }),

    // ---- SELLER ADVERTISING ----
    getActiveAdPricing: builder.query<AdPricingRuleItem, void>({
      query: () => '/ads/pricing',
      providesTags: ['Ads'],
    }),
    getSellerAdOverview: builder.query<
      {
        account: {
          id: string;
          billingMode: string;
          prepaidBalance: string | number;
          postpaidCreditLimit: string | number;
          postpaidOutstanding: string | number;
          totalSpend: string | number;
          isBillingHold: boolean;
          campaigns: AdCampaignItem[];
          invoices: Array<Record<string, unknown>>;
        };
        billingEvents: Array<Record<string, unknown>>;
        pricingRule: AdPricingRuleItem;
      },
      void
    >({
      query: () => '/ads/seller/overview',
      providesTags: ['Ads'],
    }),
    topUpAdBalance: builder.mutation<unknown, { amount: number; paymentRef?: string }>({
      query: (body) => ({ url: '/ads/seller/topup', method: 'POST', body }),
      invalidatesTags: ['Ads'],
    }),
    createSellerAdCampaign: builder.mutation<AdCampaignItem, Record<string, unknown>>({
      query: (body) => ({ url: '/ads/seller/campaigns', method: 'POST', body }),
      invalidatesTags: ['Ads'],
    }),

    // ---- DELIVERY PARTNER HUB ----
    getMyDeliveryProfile: builder.query<
      {
        application: Record<string, unknown> | null;
        partner: Record<string, unknown> | null;
        stats: { activeCount: number; completedCount: number; failedCount: number; offeredCount: number };
      },
      void
    >({
      query: () => '/delivery-partners/me',
      providesTags: ['DeliveryPortal'],
    }),
    saveDeliveryApplicationStep: builder.mutation<Record<string, unknown>, Record<string, unknown>>({
      query: (body) => ({ url: '/delivery-partners/application/step', method: 'POST', body }),
      invalidatesTags: ['DeliveryPortal'],
    }),
    setDeliveryAvailability: builder.mutation<unknown, { isOnline: boolean }>({
      query: (body) => ({ url: '/delivery-partners/availability', method: 'POST', body }),
      invalidatesTags: ['DeliveryPortal'],
    }),
    updateDeliveryLocation: builder.mutation<unknown, { lat: number; lng: number }>({
      query: (body) => ({ url: '/delivery-partners/location', method: 'POST', body }),
      invalidatesTags: ['DeliveryPortal'],
    }),
    getMyDeliveryTasks: builder.query<
      { partnerId: string; jobs: DeliveryTaskItem[] },
      { jobType?: string; bucket?: string } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams();
        if (params?.jobType) sp.set('jobType', params.jobType);
        if (params?.bucket) sp.set('bucket', params.bucket);
        const q = sp.toString();
        return `/delivery-partners/tasks${q ? `?${q}` : ''}`;
      },
      providesTags: ['DeliveryPortal'],
    }),
    getMyDeliveryTaskDetail: builder.query<DeliveryTaskItem, string>({
      query: (deliveryId) => `/delivery-partners/tasks/${deliveryId}`,
      providesTags: ['DeliveryPortal'],
    }),
    acceptDeliveryOffer: builder.mutation<unknown, string>({
      query: (deliveryId) => ({ url: `/dispatch/${deliveryId}/accept`, method: 'POST' }),
      invalidatesTags: ['DeliveryPortal'],
    }),
    rejectDeliveryOffer: builder.mutation<unknown, string>({
      query: (deliveryId) => ({ url: `/dispatch/${deliveryId}/reject`, method: 'POST' }),
      invalidatesTags: ['DeliveryPortal'],
    }),
    markDeliveryPickedUp: builder.mutation<
      unknown,
      { deliveryId: string; barcodeScanned?: string; pickupProofUrl?: string; packageCount?: number }
    >({
      query: ({ deliveryId, ...body }) => ({
        url: `/delivery-partners/tasks/${deliveryId}/pickup`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DeliveryPortal'],
    }),
    transitionDeliveryStatus: builder.mutation<unknown, { deliveryId: string; status: string }>({
      query: ({ deliveryId, status }) => ({
        url: `/deliveries/${deliveryId}/status`,
        method: 'PATCH',
        body: { status },
      }),
      invalidatesTags: ['DeliveryPortal'],
    }),
    completeDeliveryOtp: builder.mutation<
      unknown,
      { deliveryId: string; otp: string; deliveryProofUrl?: string; gpsLat?: number; gpsLng?: number }
    >({
      query: ({ deliveryId, ...body }) => ({
        url: `/deliveries/${deliveryId}/complete`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DeliveryPortal'],
    }),
    reportDeliveryFailed: builder.mutation<
      unknown,
      { deliveryId: string; reason: string; note?: string; proofUrl?: string }
    >({
      query: ({ deliveryId, ...body }) => ({
        url: `/delivery-partners/tasks/${deliveryId}/failed`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['DeliveryPortal'],
    }),
    getMyDeliveryWallet: builder.query<Record<string, unknown>, void>({
      query: () => '/wallets/delivery/me',
      providesTags: ['DeliveryPortal'],
    }),
    getMyDeliveryIncentives: builder.query<Array<Record<string, unknown>>, void>({
      query: () => '/wallets/delivery/incentives/me',
      providesTags: ['DeliveryPortal'],
    }),
    requestDeliveryWithdrawal: builder.mutation<unknown, { amount: number }>({
      query: (body) => ({ url: '/wallets/delivery/withdrawals', method: 'POST', body }),
      invalidatesTags: ['DeliveryPortal'],
    }),
    recordCodCollection: builder.mutation<
      unknown,
      { suborderId: string; collectedAmount: number; collectionMethod: 'CASH' | 'UPI' | 'PARTIAL'; depositReference?: string }
    >({
      query: (body) => ({ url: '/wallets/delivery/cod/collect', method: 'POST', body }),
      invalidatesTags: ['DeliveryPortal'],
    }),

    // ---- POLICIES & CONSENTS ----
    getPublishedPolicies: builder.query<PolicyDocumentItem[], string | void>({
      query: (policyType) =>
        `/policies/published${policyType ? `?policyType=${encodeURIComponent(policyType)}` : ''}`,
      providesTags: ['Policies'],
    }),
    acceptPolicyConsent: builder.mutation<unknown, string>({
      query: (policyId) => ({ url: `/policies/${policyId}/consent`, method: 'POST' }),
      invalidatesTags: ['Policies'],
    }),
    getMyPolicyConsents: builder.query<Array<Record<string, unknown>>, void>({
      query: () => '/policies/consents/me',
      providesTags: ['Policies'],
    }),

    // ---- ADMIN OPS & FINANCIAL GOVERNANCE ----
    getAdminLedgerOverview: builder.query<
      {
        accounts: Array<Record<string, unknown>>;
        transactions: Array<Record<string, unknown>>;
        reconciliations: Array<Record<string, unknown>>;
        charges: Array<Record<string, unknown>>;
        settlements: Array<Record<string, unknown>>;
        batches: Array<Record<string, unknown>>;
        refundRules: Array<Record<string, unknown>>;
      },
      void
    >({
      query: () => '/admin/finance/ledger',
      providesTags: ['AdminOps'],
    }),
    upsertGatewayConfig: builder.mutation<unknown, PaymentGatewayConfigItem & { supportedMethods: string[] }>({
      query: (body) => ({ url: '/admin/finance/gateways', method: 'PUT', body }),
      invalidatesTags: ['AdminOps', 'Payments'],
    }),
    upsertCommissionRule: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/commissions', method: 'PUT', body }),
      invalidatesTags: ['AdminOps'],
    }),
    upsertMarketplaceCharge: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/finance/charges', method: 'PUT', body }),
      invalidatesTags: ['AdminOps'],
    }),
    upsertRefundRule: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/finance/refund-rules', method: 'PUT', body }),
      invalidatesTags: ['AdminOps'],
    }),
    releaseMaturedSettlements: builder.mutation<unknown, void>({
      query: () => ({ url: '/admin/finance/settlements/release-matured', method: 'POST' }),
      invalidatesTags: ['AdminOps'],
    }),
    createSellerPayoutBatch: builder.mutation<
      unknown,
      { scheduleType: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM'; minThreshold?: number }
    >({
      query: (body) => ({ url: '/admin/finance/payouts/batch', method: 'POST', body }),
      invalidatesTags: ['AdminOps'],
    }),
    approveDeliveryWithdrawal: builder.mutation<unknown, string>({
      query: (withdrawalId) => ({ url: `/payouts/delivery/${withdrawalId}/approve`, method: 'POST' }),
      invalidatesTags: ['AdminOps'],
    }),
    rejectDeliveryWithdrawal: builder.mutation<unknown, { withdrawalId: string; reason: string }>({
      query: ({ withdrawalId, reason }) => ({
        url: `/payouts/delivery/${withdrawalId}/reject`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['AdminOps'],
    }),
    verifyCodReconciliation: builder.mutation<
      unknown,
      { reconciliationId: string; approved: boolean; note?: string }
    >({
      query: ({ reconciliationId, ...body }) => ({
        url: `/admin/finance/cod/${reconciliationId}/verify`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminOps'],
    }),
    getAdminSecurityDepositConfigs: builder.query<SecurityDepositConfigItem[], void>({
      query: () => '/admin/finance/security-deposits/configs',
      providesTags: ['AdminOps'],
    }),
    upsertSecurityDepositConfig: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/finance/security-deposits/configs', method: 'PUT', body }),
      invalidatesTags: ['AdminOps'],
    }),
    getAdminSecurityDepositAccounts: builder.query<{ items: Array<Record<string, unknown>> }, void>({
      query: () => '/admin/finance/security-deposits/accounts?limit=50',
      providesTags: ['AdminOps'],
    }),
    getAdminSecurityDepositRefunds: builder.query<{ items: Array<Record<string, unknown>> }, void>({
      query: () => '/admin/finance/security-deposits/refund-requests?limit=50',
      providesTags: ['AdminOps'],
    }),
    reviewSecurityDepositRefund: builder.mutation<
      unknown,
      { requestId: string } & Record<string, unknown>
    >({
      query: ({ requestId, ...body }) => ({
        url: `/admin/finance/security-deposits/refund-requests/${requestId}/review`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminOps'],
    }),
    runDeliverySalaryPayroll: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/finance/delivery/payroll/run', method: 'POST', body }),
      invalidatesTags: ['AdminOps'],
    }),
    getAdminLogisticsOverview: builder.query<Record<string, unknown>, void>({
      query: () => '/admin/logistics/overview',
      providesTags: ['AdminOps', 'DeliveryPortal'],
    }),
    getAdminDeliveryZones: builder.query<DeliveryZoneItem[], void>({
      query: () => '/admin/logistics/zones',
      providesTags: ['AdminOps'],
    }),
    upsertDeliveryZone: builder.mutation<unknown, { zoneId?: string } & Record<string, unknown>>({
      query: ({ zoneId, ...body }) => ({
        url: zoneId ? `/admin/logistics/zones/${zoneId}` : '/admin/logistics/zones',
        method: zoneId ? 'PUT' : 'POST',
        body,
      }),
      invalidatesTags: ['AdminOps'],
    }),
    deleteDeliveryZone: builder.mutation<unknown, string>({
      query: (zoneId) => ({ url: `/admin/logistics/zones/${zoneId}`, method: 'DELETE' }),
      invalidatesTags: ['AdminOps'],
    }),
    createAdminDeliveryBatch: builder.mutation<
      unknown,
      { deliveryIds: string[]; partnerId?: string }
    >({
      query: (body) => ({ url: '/admin/logistics/batches', method: 'POST', body }),
      invalidatesTags: ['AdminOps', 'DeliveryPortal'],
    }),
    manualAssignDeliveryJob: builder.mutation<
      unknown,
      { deliveryId: string; partnerId: string; reason?: string }
    >({
      query: ({ deliveryId, ...body }) => ({
        url: `/admin/logistics/deliveries/${deliveryId}/assign`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminOps', 'DeliveryPortal'],
    }),
    getAdminReturnsQueue: builder.query<
      {
        returns: Array<Record<string, unknown>>;
        inspections: Array<Record<string, unknown>>;
        replacements: Array<Record<string, unknown>>;
        policies: Array<Record<string, unknown>>;
      },
      void
    >({
      query: () => '/admin/returns',
      providesTags: ['AdminOps', 'Returns'],
    }),
    adminReviewReturn: builder.mutation<
      unknown,
      { returnId: string; decision: string; approvedAmount?: number; reviewNote: string; pickupSlot?: string }
    >({
      query: ({ returnId, ...body }) => ({
        url: `/admin/returns/${returnId}/review`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['AdminOps', 'Returns'],
    }),
    adminInspectReturn: builder.mutation<unknown, { returnId: string } & Record<string, unknown>>({
      query: ({ returnId, ...body }) => ({
        url: `/admin/returns/${returnId}/inspect`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminOps', 'Returns'],
    }),
    adminExecuteReturnRefund: builder.mutation<unknown, { returnId: string; reason?: string }>({
      query: ({ returnId, reason }) => ({
        url: `/admin/returns/${returnId}/refund`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['AdminOps', 'Returns'],
    }),
    getAdminReturnPolicies: builder.query<Array<Record<string, unknown>>, void>({
      query: () => '/return-policies',
      providesTags: ['AdminOps', 'Returns'],
    }),
    upsertReturnPolicy: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/return-policies', method: 'PUT', body }),
      invalidatesTags: ['AdminOps', 'Returns'],
    }),
    getAdminCompensationRules: builder.query<CompensationRuleItem[], void>({
      query: () => '/admin/finance/compensation-rules',
      providesTags: ['AdminOps'],
    }),
    upsertCompensationRule: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/finance/compensation-rules', method: 'PUT', body }),
      invalidatesTags: ['AdminOps'],
    }),
    getAdminIncentives: builder.query<Array<Record<string, unknown>>, void>({
      query: () => '/admin/finance/incentives',
      providesTags: ['AdminOps'],
    }),
    createIncentiveCampaign: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/finance/incentives', method: 'POST', body }),
      invalidatesTags: ['AdminOps'],
    }),
    getAdminPartnerApplications: builder.query<{ items: Array<Record<string, unknown>> }, void>({
      query: () => '/admin/delivery-partner-applications?limit=50',
      providesTags: ['AdminOps'],
    }),
    adminReviewDeliveryPartner: builder.mutation<
      unknown,
      {
        partnerId: string;
        status: string;
        reason?: string;
        compensationModelType?: string;
        assignedZoneId?: string;
        assignedZoneName?: string;
        vehicleType?: string;
        trainingCompleted?: boolean;
        internalRemarks?: string;
      }
    >({
      query: ({ partnerId, ...body }) => ({
        url: `/delivery-partners/admin/${partnerId}/review`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['AdminOps', 'DeliveryPortal'],
    }),
    getAdminAdsOverview: builder.query<
      {
        campaigns: AdCampaignItem[];
        pricingRules: AdPricingRuleItem[];
        invoices: Array<Record<string, unknown>>;
        adAccounts: Array<Record<string, unknown>>;
      },
      void
    >({
      query: () => '/admin/ads/campaigns',
      providesTags: ['AdminOps', 'Ads'],
    }),
    upsertAdPricing: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/ads/pricing', method: 'PUT', body }),
      invalidatesTags: ['AdminOps', 'Ads'],
    }),
    reviewAdCampaign: builder.mutation<
      unknown,
      { campaignId: string; decision: 'APPROVED' | 'REJECTED'; reason?: string }
    >({
      query: ({ campaignId, ...body }) => ({
        url: `/admin/ads/campaigns/${campaignId}/review`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminOps', 'Ads'],
    }),
    getAdminPolicies: builder.query<PolicyDocumentItem[], void>({
      query: () => '/admin/policies',
      providesTags: ['AdminOps', 'Policies'],
    }),
    createPolicyDraft: builder.mutation<PolicyDocumentItem, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/policies', method: 'POST', body }),
      invalidatesTags: ['AdminOps', 'Policies'],
    }),
    publishPolicyVersion: builder.mutation<PolicyDocumentItem, string>({
      query: (policyId) => ({ url: `/admin/policies/${policyId}/publish`, method: 'POST' }),
      invalidatesTags: ['AdminOps', 'Policies'],
    }),
    getAdminMakerChecker: builder.query<Array<Record<string, unknown>>, void>({
      query: () => '/admin/maker-checker',
      providesTags: ['AdminOps'],
    }),
    reviewMakerChecker: builder.mutation<
      unknown,
      { requestId: string; decision: 'APPROVED' | 'REJECTED'; reason?: string }
    >({
      query: ({ requestId, ...body }) => ({
        url: `/admin/maker-checker/${requestId}/review`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminOps'],
    }),
    getRbacRoles: builder.query<{ roles: string[]; permissions: string[]; defaults: Record<string, string[]> }, void>({
      query: () => '/rbac/roles',
      providesTags: ['AdminOps'],
    }),
    getRbacUsers: builder.query<Array<Record<string, unknown>>, string | void>({
      query: (search) => `/rbac/users${search ? `?search=${encodeURIComponent(search)}` : ''}`,
      providesTags: ['AdminOps'],
    }),
    assignUserRole: builder.mutation<unknown, { userId: string; role: string; permissions?: string[] }>({
      query: ({ userId, ...body }) => ({
        url: `/rbac/users/${userId}/role`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['AdminOps'],
    }),
    createStaffAdmin: builder.mutation<
      unknown,
      {
        fullName: string;
        email: string;
        phone: string;
        password: string;
        role: string;
        permissions?: string[];
      }
    >({
      query: (body) => ({
        url: '/rbac/staff-admins',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminOps'],
    }),
    suspendRbacUser: builder.mutation<
      unknown,
      { userId: string; suspended: boolean; reason?: string }
    >({
      query: ({ userId, ...body }) => ({
        url: `/rbac/users/${userId}/suspend`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['AdminOps'],
    }),
    updateRolePermissions: builder.mutation<unknown, { role: string; permissions: string[] }>({
      query: ({ role, permissions }) => ({
        url: `/rbac/roles/${encodeURIComponent(role)}/permissions`,
        method: 'PUT',
        body: { permissions },
      }),
      invalidatesTags: ['AdminOps'],
    }),
    getNotificationTemplates: builder.query<Array<Record<string, unknown>>, void>({
      query: () => '/admin/notification-templates',
      providesTags: ['AdminOps'],
    }),
    upsertNotificationTemplate: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/admin/notification-templates', method: 'PUT', body }),
      invalidatesTags: ['AdminOps'],
    }),
  }),
});

export const {
  useGetActiveGatewaysQuery,
  useInitiatePaymentMutation,
  useRetryPaymentMutation,
  useVerifyPaymentMutation,
  useGetPaymentDetailQuery,
  useGetMyPaymentsQuery,
  useGetReturnPoliciesQuery,
  useGetMyReturnsQuery,
  useSubmitReturnRequestMutation,
  useCreateReplacementRequestMutation,
  useGetActiveAdPricingQuery,
  useGetSellerAdOverviewQuery,
  useTopUpAdBalanceMutation,
  useCreateSellerAdCampaignMutation,
  useGetMyDeliveryProfileQuery,
  useSaveDeliveryApplicationStepMutation,
  useSetDeliveryAvailabilityMutation,
  useUpdateDeliveryLocationMutation,
  useGetMyDeliveryTasksQuery,
  useGetMyDeliveryTaskDetailQuery,
  useAcceptDeliveryOfferMutation,
  useRejectDeliveryOfferMutation,
  useMarkDeliveryPickedUpMutation,
  useTransitionDeliveryStatusMutation,
  useCompleteDeliveryOtpMutation,
  useReportDeliveryFailedMutation,
  useGetMyDeliveryWalletQuery,
  useGetMyDeliveryIncentivesQuery,
  useRequestDeliveryWithdrawalMutation,
  useRecordCodCollectionMutation,
  useGetPublishedPoliciesQuery,
  useAcceptPolicyConsentMutation,
  useGetMyPolicyConsentsQuery,
  useGetAdminLedgerOverviewQuery,
  useUpsertGatewayConfigMutation,
  useUpsertCommissionRuleMutation,
  useUpsertMarketplaceChargeMutation,
  useUpsertRefundRuleMutation,
  useReleaseMaturedSettlementsMutation,
  useCreateSellerPayoutBatchMutation,
  useApproveDeliveryWithdrawalMutation,
  useRejectDeliveryWithdrawalMutation,
  useVerifyCodReconciliationMutation,
  useGetAdminSecurityDepositConfigsQuery,
  useUpsertSecurityDepositConfigMutation,
  useGetAdminSecurityDepositAccountsQuery,
  useGetAdminSecurityDepositRefundsQuery,
  useReviewSecurityDepositRefundMutation,
  useRunDeliverySalaryPayrollMutation,
  useGetAdminLogisticsOverviewQuery,
  useGetAdminDeliveryZonesQuery,
  useUpsertDeliveryZoneMutation,
  useDeleteDeliveryZoneMutation,
  useCreateAdminDeliveryBatchMutation,
  useManualAssignDeliveryJobMutation,
  useGetAdminReturnsQueueQuery,
  useAdminReviewReturnMutation,
  useAdminInspectReturnMutation,
  useAdminExecuteReturnRefundMutation,
  useGetAdminReturnPoliciesQuery,
  useUpsertReturnPolicyMutation,
  useGetAdminCompensationRulesQuery,
  useUpsertCompensationRuleMutation,
  useGetAdminIncentivesQuery,
  useCreateIncentiveCampaignMutation,
  useGetAdminPartnerApplicationsQuery,
  useAdminReviewDeliveryPartnerMutation,
  useGetAdminAdsOverviewQuery,
  useUpsertAdPricingMutation,
  useReviewAdCampaignMutation,
  useGetAdminPoliciesQuery,
  useCreatePolicyDraftMutation,
  usePublishPolicyVersionMutation,
  useGetAdminMakerCheckerQuery,
  useReviewMakerCheckerMutation,
  useGetRbacRolesQuery,
  useGetRbacUsersQuery,
  useAssignUserRoleMutation,
  useCreateStaffAdminMutation,
  useSuspendRbacUserMutation,
  useUpdateRolePermissionsMutation,
  useGetNotificationTemplatesQuery,
  useUpsertNotificationTemplateMutation,
} = platformApi;
