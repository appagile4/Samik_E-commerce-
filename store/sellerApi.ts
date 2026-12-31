import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { getStoredTokens, refreshAuthSession } from '@/lib/api-client';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1';

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE_URL,
  prepareHeaders: (headers) => {
    const tokens = getStoredTokens();
    if (tokens?.accessToken) {
      headers.set('Authorization', `Bearer ${tokens.accessToken}`);
    }
    return headers;
  },
});

const baseQueryWithReauthAndUnwrap: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const usedAccessToken = getStoredTokens()?.accessToken;
  let result = await rawBaseQuery(args, api, extraOptions);

  if (result.error && result.error.status === 401) {
    const refreshed = await refreshAuthSession(usedAccessToken);
    if (refreshed) {
      result = await rawBaseQuery(args, api, extraOptions);
    }
  }

  if (
    result.data &&
    typeof result.data === 'object' &&
    'data' in result.data &&
    'success' in result.data
  ) {
    return { ...result, data: (result.data as { data: unknown }).data };
  }

  return result;
};

export interface SellerStoreRecord {
  _id: string;
  vendorId: string;
  shopName: string;
  slug: string;
  province: string;
  district: string;
  municipality: string;
  wardNumber: number;
  street: string;
  landmark?: string | null;
  latitude: number;
  longitude: number;
  openingTime: string;
  closingTime: string;
  weeklyClosingDays: string[];
  storeImages: string[];
  isActive: boolean;
  isPrimaryBranch: boolean;
}

export interface SellerVendorRecord {
  _id: string;
  ownerUserId: string;
  businessName: string;
  legalBusinessName: string;
  panNumber: string;
  vatNumber?: string | null;
  approvedCategories: string[];
  isApproved: boolean;
  isActive: boolean;
  isSuspended: boolean;
  suspensionReason?: string | null;
  codAllowed: boolean;
  ratingAvg: number;
  ratingCount: number;
}

export interface SellerDashboardOverview {
  vendor: SellerVendorRecord;
  stores: SellerStoreRecord[];
  application?: {
    applicationId: string;
    status: string;
    currentStep: number;
    selectedCategories: string[];
    submittedAt?: string | null;
    approvedAt?: string | null;
    verificationMessages?: Array<{
      senderId: string;
      senderRole: string;
      message: string;
      createdAt: string;
    }>;
  } | null;
}

export interface CatalogCategoryRecord {
  _id: string;
  name: string;
  slug: string;
  parentCategoryId?: string | null;
  restrictedLicenseRequired?: boolean;
  codAllowed?: boolean;
  isActive: boolean;
}

export interface CatalogBrandRecord {
  _id: string;
  name: string;
  slug: string;
  categoryIds?: string[];
  logoUrl?: string | null;
  isActive: boolean;
}

export interface ProductVariantRecord {
  _id: string;
  productId: string;
  vendorId: string;
  storeId: string;
  sku: string;
  variantName: string;
  attributes: Record<string, string>;
  originalPrice: number;
  sellingPrice: number;
  discountPrice?: number | null;
  images: string[];
  barcode?: string | null;
  weightGrams?: number;
  dimensionsCm?: Record<string, number>;
  isAvailable: boolean;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface SellerProductRecord {
  _id: string;
  vendorId: string;
  storeId: string;
  name: string;
  slug: string;
  sku: string;
  barcode?: string | null;
  description: string;
  shortDescription?: string;
  categoryId: string;
  subcategoryId?: string | null;
  brandId?: string | null;
  specifications?: Record<string, string>;
  tags?: string[];
  mainImageUrl: string;
  galleryImageUrls?: string[];
  videoUrl?: string | null;
  basePrice: number;
  discountPrice?: number | null;
  taxClassification?: 'EXEMPT' | 'STANDARD_VAT' | 'ZERO_RATED';
  minPurchaseQty?: number;
  maxPurchaseQty?: number;
  isPublished: boolean;
  vendorActive: boolean;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  moderationReason?: string | null;
  isFeatured?: boolean;
  ratingAvg?: number;
  salesCount?: number;
  seoTitle?: string | null;
  seoDescription?: string | null;
  createdAt?: string;
  updatedAt?: string;
  variants?: ProductVariantRecord[];
}

export interface SellerInventoryItem {
  id: string;
  vendorId: string;
  storeId: string;
  productId: string;
  variantId: string;
  sku: string;
  stockQty: number;
  reservedQty: number;
  availableQty: number;
  lowStockThreshold: number;
  version: number;
  updatedAt: string;
}

export interface SellerInventoryMovement {
  id: string;
  inventoryId: string;
  delta: number;
  balanceAfter: number;
  reservedAfter: number;
  movementType: string;
  referenceId?: string | null;
  actorId?: string | null;
  note?: string | null;
  createdAt: string;
  inventory?: { sku: string; variantId: string; productId: string; storeId: string };
}

export interface SellerStockAdjustment {
  id: string;
  inventoryId: string;
  previousQty: number;
  newQty: number;
  reason: string;
  adjustedBy: string;
  createdAt: string;
  inventory?: { sku: string; variantId: string; productId: string; storeId: string };
}

export interface SellerOrderItemRecord {
  id: string;
  productId: string;
  variantId: string;
  sku: string;
  productTitle: string;
  variantLabel?: string | null;
  categoryId: string;
  quantity: number;
  unitMrp: string | number;
  unitSellingPrice: string | number;
  discountAmount: string | number;
  taxAmount: string | number;
  lineTotal: string | number;
  commissionRatePct?: string | number;
  commissionAmount?: string | number;
}

export interface SellerSuborderRecord {
  id: string;
  orderId: string;
  suborderNumber: string;
  vendorId: string;
  storeId: string;
  status: string;
  subtotalAmount: string | number;
  discountAmount: string | number;
  deliveryFee: string | number;
  packagingFee: string | number;
  taxAmount: string | number;
  commissionAmount: string | number;
  commissionRatePct: string | number;
  vendorNetPayable: string | number;
  payableAmount: string | number;
  distanceKm: string | number;
  deliveryPartnerId?: string | null;
  acceptedAt?: string | null;
  readyForPickupAt?: string | null;
  dispatchedAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  updatedAt: string;
  items?: SellerOrderItemRecord[];
  statusHistory?: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    actorId: string;
    actorRole: string;
    reason?: string | null;
    createdAt: string;
  }>;
  cancellations?: Array<{
    id: string;
    reason: string;
    requestedBy: string;
    requesterRole: string;
    refundAmount: string | number;
    createdAt: string;
  }>;
  returnRequests?: Array<{ id: string; status: string; requestedAmount: string | number }>;
  settlements?: Array<{
    id: string;
    grossAmount: string | number;
    commissionAmount: string | number;
    netAmount: string | number;
    status: string;
    releasedAt?: string | null;
  }>;
  order?: {
    id: string;
    orderNumber: string;
    paymentMethod: string;
    paymentStatus: string;
    status: string;
    currency: string;
    placedAt?: string | null;
    addressSnapshot?: {
      recipientName: string;
      phone?: string;
      province: string;
      district: string;
      municipality: string;
      wardNumber?: number;
      streetAddress?: string;
      landmark?: string | null;
    } | null;
  };
}

export interface SellerAnalyticsResponse {
  currency: string;
  dateRange: { from: string; to: string };
  kpis: {
    totalSales: number;
    todaySales: number;
    totalCommission: number;
    netRevenue: number;
    totalOrders: number;
    pendingOrders: number;
    processingOrders: number;
    shippedOrders: number;
    deliveredOrders: number;
    cancelledOrders: number;
    returnRequestsCount: number;
    avgOrderValue: number;
  };
  orderStatusDistribution: Array<{ status: string; count: number }>;
  charts: {
    daily: Array<{
      date: string;
      sales: number;
      netRevenue: number;
      orders: number;
      cancelled: number;
      returns: number;
    }>;
    weekly: Array<{ period: string; sales: number; orders: number; returns: number }>;
    monthly: Array<{ period: string; sales: number; orders: number; returns: number }>;
  };
  topProducts: Array<{
    productId: string;
    productTitle: string;
    sku: string;
    unitsSold: number;
    revenue: number;
  }>;
  recentOrders: SellerSuborderRecord[];
}

export interface SellerReturnRecord {
  id: string;
  suborderId: string;
  orderItemId?: string | null;
  quantity: number;
  reason: string;
  description?: string | null;
  evidenceUrls: string[];
  refundPreference: string;
  requestedAmount: string | number;
  approvedAmount?: string | number | null;
  status: string;
  reviewedBy?: string | null;
  reviewNote?: string | null;
  createdAt: string;
  updatedAt: string;
  orderItem?: SellerOrderItemRecord | null;
  suborder?: {
    id: string;
    suborderNumber: string;
    status: string;
    payableAmount: string | number;
    vendorNetPayable: string | number;
    order?: {
      id: string;
      orderNumber: string;
      paymentMethod: string;
      paymentStatus: string;
    };
  };
}

export interface SellerReplacementRecord {
  id: string;
  requestNumber: string;
  requestType: string;
  suborderNumber: string | null;
  productTitle: string | null;
  variantLabel: string | null;
  originalVariantId: string;
  targetVariantId: string;
  quantity: number;
  reason: string;
  status: string;
  priceDifference: string | number;
  adjustmentDirection: string;
  reviewNote?: string | null;
  updatedAt: string;
}

export interface SellerShipmentRecord {
  _id: string;
  suborderId: string;
  orderId: string;
  vendorId: string;
  storeId: string;
  distanceKm: number;
  codAmountToCollect: string;
  status: string;
  /** Code the seller gives the rider when a returned parcel comes back */
  returnHandoverOtp?: string | null;
  pickupOtpVerifiedBySeller?: boolean;
  pickedUpAt?: string | null;
  arrivedAtPickupAt?: string | null;
  preparationStatus?: string;
  estimatedPackingMinutes?: number;
  packingReadyAt?: string | null;
  packingDelayReason?: string | null;
  partnerEstimatedArrivalAt?: string | null;
  waitingAtSellerMinutes?: number | null;
  handoverStatus?: string | null;
  assignedPartnerId?: string | null;
  assignedPartner?: {
    _id: string;
    fullName: string;
    phone: string;
    vehicleType: string;
    vehicleRegistrationNumber?: string | null;
  } | null;
  statusHistory: Array<{ from: string | null; to: string; actorId: string; at: string }>;
  completedAt?: string | null;
  createdAt?: string;
}

export interface SellerPackingProfile {
  sellerId?: string;
  defaultPackingMinutes: number;
  busyDayMode: boolean;
  busyDayExtraMinutes: number;
  categoryPackingMinutes: Record<string, number>;
  productPackingMinutes: Record<string, number>;
}

export interface SellerWarehouseRecord {
  _id: string;
  sellerId: string;
  ownerUserId: string;
  vendorId?: string | null;
  warehouseName: string;
  contactPerson: string;
  mobileNumber: string;
  address: string;
  country: string;
  state: string;
  city: string;
  pinCode: string;
  landmark?: string | null;
  warehouseType: string;
  isPrimary: boolean;
}

export interface SellerFinanceSummaryResponse {
  wallet: {
    id: string;
    vendorId: string;
    currency: string;
    pendingBalance: string;
    availableBalance: string;
    reservedBalance: string;
    withdrawnBalance: string;
    ledgerEntries: Array<{
      id: string;
      direction: 'CREDIT' | 'DEBIT';
      bucket: string;
      amount: string;
      balanceAfter: string;
      entryType: string;
      referenceId: string;
      description: string;
      createdAt: string;
    }>;
    withdrawals: Array<{
      id: string;
      amount: string;
      status: string;
      rejectionReason?: string | null;
      bankSnapshotJson: Record<string, string>;
      createdAt: string;
      payout?: { payoutRef: string; status: string; paidAt?: string | null } | null;
    }>;
    settlements: Array<{
      id: string;
      suborderId: string;
      grossAmount: string;
      commissionAmount: string;
      gatewayFeeAmount: string;
      refundAdjAmount: string;
      netAmount: string;
      status: string;
      releasedAt?: string | null;
      createdAt: string;
      suborder?: {
        suborderNumber: string;
        status: string;
        payableAmount: string;
        order?: { orderNumber: string; paymentMethod: string; paymentStatus: string; placedAt?: string | null };
      };
    }>;
  };
  summary: {
    availableBalance: string;
    pendingBalance: string;
    reservedBalance: string;
    withdrawnBalance: string;
    currency: string;
    totalGrossEarnings: string;
    totalCommissionsPaid: string;
    totalGatewayFees: string;
    totalRefundDeductions: string;
    totalNetSettled: string;
    settlementCount: number;
    pendingSettlements: number;
    releasedSettlements: number;
  };
  recentPayments: Array<{
    id: string;
    suborderNumber: string;
    status: string;
    subtotalAmount: string;
    commissionAmount: string;
    vendorNetPayable: string;
    payableAmount: string;
    createdAt: string;
    order?: { orderNumber: string; paymentMethod: string; paymentStatus: string; placedAt?: string | null };
  }>;
  bankAccounts: Array<{
    id: string;
    sellerId: string;
    accountHolderName: string;
    bankName: string;
    maskedAccountNumber: string;
    ifscCode: string;
    branchName: string;
    accountType: string;
    verificationStatus: string;
    verifiedAt?: string | null;
  }>;
}

export interface SellerCouponRecord {
  _id: string;
  code: string;
  discountType: 'PERCENTAGE' | 'FIXED';
  value: number;
  maxDiscountAmount?: number | null;
  minCartAmount: number;
  fundingType: 'PLATFORM' | 'VENDOR' | 'SHARED';
  vendorId?: string | null;
  categoryId?: string | null;
  firstOrderOnly: boolean;
  startsAt: string;
  expiresAt: string;
  isActive: boolean;
  createdAt?: string;
}

export interface SellerReviewRecord {
  _id: string;
  productId: string;
  vendorId: string;
  customerId: string;
  customerName?: string | null;
  orderId?: string | null;
  rating: number;
  comment: string;
  imageUrls?: string[];
  verifiedPurchase: boolean;
  moderationStatus: string;
  vendorReply?: string | null;
  vendorRepliedAt?: string | null;
  createdAt?: string;
}

export interface SellerQuestionRecord {
  _id: string;
  productId: string;
  vendorId: string;
  customerId: string;
  question: string;
  answer?: string | null;
  answeredBy?: string | null;
  answeredAt?: string | null;
  status: 'UNANSWERED' | 'ANSWERED' | 'HIDDEN';
  createdAt?: string;
}

export interface SellerNotificationRecord {
  _id: string;
  userId: string;
  channel?: string;
  type?: string;
  title: string;
  body?: string;
  message?: string;
  metadata?: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
}

export interface SellerTicketRecord {
  _id: string;
  ticketNumber: string;
  requesterId: string;
  requesterType: string;
  orderId?: string | null;
  category: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  messages: Array<{ senderId: string; senderRole: string; body: string; sentAt: string }>;
  createdAt: string;
  updatedAt: string;
}

export const sellerApi = createApi({
  reducerPath: 'sellerApi',
  baseQuery: baseQueryWithReauthAndUnwrap,
  tagTypes: [
    'SellerOverview',
    'SellerProfile',
    'SellerStore',
    'SellerProducts',
    'SellerInventory',
    'SellerInventoryHistory',
    'SellerOrders',
    'SellerReturns',
    'SellerAnalytics',
    'SellerShipments',
    'SellerWarehouses',
    'SellerFinance',
    'SellerTransactions',
    'SellerCoupons',
    'SellerReviews',
    'SellerQuestions',
    'SellerNotifications',
    'SellerSupport',
    'Payments',
    'Returns',
    'DeliveryPortal',
    'Ads',
    'Policies',
    'AdminOps',
    'NotificationCampaigns',
    'NotificationAnalytics',
    'NotificationCenter',
    'NotificationPreferences',
    'NotificationCategories',
  ],
  endpoints: (builder) => ({
    getSellerDashboard: builder.query<SellerDashboardOverview, void>({
      query: () => '/seller/dashboard',
      providesTags: ['SellerOverview'],
    }),
    getSellerProfile: builder.query<Record<string, unknown>, void>({
      query: () => '/seller/profile',
      providesTags: ['SellerProfile'],
    }),
    getSellerStore: builder.query<
      { vendor: SellerVendorRecord; primaryStore: SellerStoreRecord | null; stores: SellerStoreRecord[] },
      void
    >({
      query: () => '/seller/store',
      providesTags: ['SellerStore'],
    }),
    updateSellerStore: builder.mutation<
      { vendor: SellerVendorRecord; store: SellerStoreRecord },
      {
        storeId?: string;
        shopName?: string;
        openingTime?: string;
        closingTime?: string;
        weeklyClosingDays?: string[];
        storeImages?: string[];
        landmark?: string;
        street?: string;
        latitude?: number;
        longitude?: number;
        isActive?: boolean;
        codAllowed?: boolean;
      }
    >({
      query: (body) => ({ url: '/seller/store', method: 'PATCH', body }),
      invalidatesTags: ['SellerStore', 'SellerOverview'],
    }),
    createStoreBranch: builder.mutation<SellerStoreRecord, Record<string, unknown>>({
      query: (body) => ({ url: '/stores/branches', method: 'POST', body }),
      invalidatesTags: ['SellerStore', 'SellerOverview'],
    }),

    getCategoriesPublic: builder.query<CatalogCategoryRecord[], void>({
      query: () => '/categories/public',
    }),
    getBrandsPublic: builder.query<CatalogBrandRecord[], string | void>({
      query: (categoryId) =>
        categoryId ? `/brands/public?categoryId=${encodeURIComponent(categoryId)}` : '/brands/public',
    }),
    getSellerProducts: builder.query<
      { items: SellerProductRecord[]; countsByStatus: Record<string, number> },
      { approvalStatus?: string; search?: string } | void
    >({
      query: (params) => {
        const qs = new URLSearchParams();
        if (params?.approvalStatus && params.approvalStatus !== 'ALL') {
          qs.set('approvalStatus', params.approvalStatus);
        }
        if (params?.search?.trim()) qs.set('search', params.search.trim());
        const qStr = qs.toString();
        return `/products/seller/my${qStr ? `?${qStr}` : ''}`;
      },
      providesTags: ['SellerProducts'],
    }),
    getSellerProductDetail: builder.query<
      { product: SellerProductRecord; variants: ProductVariantRecord[] },
      string
    >({
      query: (productId) => `/products/seller/${productId}`,
      providesTags: (_res, _err, productId) => [{ type: 'SellerProducts', id: productId }],
    }),
    createProduct: builder.mutation<SellerProductRecord, Record<string, unknown>>({
      query: (body) => ({ url: '/products', method: 'POST', body }),
      invalidatesTags: ['SellerProducts', 'SellerOverview'],
    }),
    updateProduct: builder.mutation<
      SellerProductRecord,
      { productId: string; data: Record<string, unknown> }
    >({
      query: ({ productId, data }) => ({ url: `/products/${productId}`, method: 'PATCH', body: data }),
      invalidatesTags: ['SellerProducts'],
    }),
    addProductVariant: builder.mutation<
      ProductVariantRecord,
      { productId: string; data: Record<string, unknown> }
    >({
      query: ({ productId, data }) => ({
        url: `/products/${productId}/variants`,
        method: 'POST',
        body: data,
      }),
      invalidatesTags: ['SellerProducts', 'SellerInventory'],
    }),
    duplicateProduct: builder.mutation<SellerProductRecord, string>({
      query: (productId) => ({ url: `/products/${productId}/duplicate`, method: 'POST' }),
      invalidatesTags: ['SellerProducts'],
    }),
    deleteProduct: builder.mutation<{ deleted: boolean; archived: boolean }, string>({
      query: (productId) => ({ url: `/products/${productId}`, method: 'DELETE' }),
      invalidatesTags: ['SellerProducts'],
    }),

    getSellerInventory: builder.query<SellerInventoryItem[], void>({
      query: () => '/inventory/vendor',
      providesTags: ['SellerInventory'],
    }),
    getSellerInventoryHistory: builder.query<
      { movements: SellerInventoryMovement[]; adjustments: SellerStockAdjustment[] },
      void
    >({
      query: () => '/inventory/vendor/history',
      providesTags: ['SellerInventoryHistory'],
    }),
    upsertInventory: builder.mutation<
      SellerInventoryItem,
      {
        storeId: string;
        productId: string;
        variantId: string;
        sku: string;
        stockQty: number;
        lowStockThreshold?: number;
      }
    >({
      query: (body) => ({ url: '/inventory/upsert', method: 'POST', body }),
      invalidatesTags: ['SellerInventory', 'SellerInventoryHistory'],
    }),
    adjustInventory: builder.mutation<
      SellerInventoryItem,
      { storeId: string; variantId: string; newStockQty: number; reason: string }
    >({
      query: (body) => ({ url: '/inventory/adjust', method: 'PATCH', body }),
      invalidatesTags: ['SellerInventory', 'SellerInventoryHistory'],
    }),
    bulkAdjustInventory: builder.mutation<
      { updatedCount: number },
      { items: Array<{ storeId: string; variantId: string; newStockQty: number; reason: string }> }
    >({
      query: (body) => ({ url: '/inventory/bulk-adjust', method: 'POST', body }),
      invalidatesTags: ['SellerInventory', 'SellerInventoryHistory'],
    }),

    getSellerOrders: builder.query<SellerSuborderRecord[], string | void>({
      query: (status) =>
        status && status !== 'ALL'
          ? `/orders/seller/suborders?status=${encodeURIComponent(status)}`
          : '/orders/seller/suborders',
      providesTags: ['SellerOrders'],
    }),
    getSellerOrderDetail: builder.query<SellerSuborderRecord, string>({
      query: (suborderId) => `/orders/seller/suborders/${suborderId}`,
      providesTags: (_r, _e, id) => [{ type: 'SellerOrders', id }],
    }),
    transitionOrderStatus: builder.mutation<
      SellerSuborderRecord,
      { suborderId: string; status: string; reason?: string }
    >({
      query: ({ suborderId, ...body }) => ({
        url: `/orders/seller/suborders/${suborderId}/status`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['SellerOrders', 'SellerAnalytics', 'SellerShipments', 'SellerInventory'],
    }),
    getSellerAnalytics: builder.query<
      SellerAnalyticsResponse,
      { range?: string; from?: string | null; to?: string | null } | void
    >({
      query: (params) => {
        const qs = new URLSearchParams();
        if (params?.range && params.range !== 'custom') qs.set('range', params.range);
        if (params?.from) qs.set('from', params.from);
        if (params?.to) qs.set('to', params.to);
        const s = qs.toString();
        return `/orders/seller/analytics${s ? `?${s}` : ''}`;
      },
      providesTags: ['SellerAnalytics'],
    }),
    getSellerReturns: builder.query<SellerReturnRecord[], string | void>({
      query: (status) =>
        status && status !== 'ALL'
          ? `/orders/seller/returns?status=${encodeURIComponent(status)}`
          : '/orders/seller/returns',
      providesTags: ['SellerReturns'],
    }),
    reviewSellerReturn: builder.mutation<
      SellerReturnRecord,
      {
        returnId: string;
        decision: 'APPROVED' | 'REJECTED' | 'PICKUP_SCHEDULED';
        approvedAmount?: number;
        reviewNote: string;
      }
    >({
      query: ({ returnId, ...body }) => ({
        url: `/orders/seller/returns/${returnId}/review`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['SellerReturns', 'SellerOrders', 'SellerAnalytics'],
    }),

    getSellerReplacements: builder.query<SellerReplacementRecord[], void>({
      query: () => '/orders/seller/replacements',
      providesTags: ['SellerReturns'],
    }),
    reviewSellerReplacement: builder.mutation<
      SellerReplacementRecord,
      {
        replacementId: string;
        decision: 'APPROVED' | 'REJECTED' | 'COMPLETED';
        reviewNote: string;
      }
    >({
      query: ({ replacementId, ...body }) => ({
        url: `/orders/seller/replacements/${replacementId}/review`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['SellerReturns', 'SellerInventory'],
    }),

    getSellerShipments: builder.query<SellerShipmentRecord[], string | void>({
      query: (status) =>
        status && status !== 'ALL'
          ? `/deliveries/seller/my?status=${encodeURIComponent(status)}`
          : '/deliveries/seller/my',
      providesTags: ['SellerShipments'],
    }),
    verifySellerPickupOtp: builder.mutation<
      {
        verified: boolean;
        deliveryId: string;
        suborderId: string;
        status: string;
        pickedUpAt: string;
        pickupOtpVerifiedBySeller: boolean;
      },
      { suborderId: string; otp: string; note?: string }
    >({
      query: ({ suborderId, otp, note }) => ({
        url: `/deliveries/seller/suborders/${suborderId}/verify-pickup-otp`,
        method: 'POST',
        body: { otp, ...(note ? { note } : {}) },
      }),
      invalidatesTags: ['SellerOrders', 'SellerShipments', 'SellerAnalytics'],
    }),
    getSellerPackingSettings: builder.query<SellerPackingProfile, void>({
      query: () => '/logistics/seller/packing-settings',
      providesTags: ['SellerStore'],
    }),
    updateSellerPackingSettings: builder.mutation<
      SellerPackingProfile,
      Partial<SellerPackingProfile>
    >({
      query: (body) => ({
        url: '/logistics/seller/packing-settings',
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['SellerStore'],
    }),
    updateOrderPackingEstimate: builder.mutation<
      { updated: boolean; suborderId: string; packingReadyAt?: string },
      {
        suborderId: string;
        packingDurationMin: number;
        preparationStatus?: 'CONFIRMED' | 'PACKING' | 'DELAYED' | 'READY_FOR_PICKUP';
        reason?: string;
      }
    >({
      query: ({ suborderId, ...body }) => ({
        url: `/deliveries/seller/suborders/${suborderId}/packing-estimate`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: ['SellerOrders', 'SellerShipments'],
    }),
    getSellerWarehouses: builder.query<SellerWarehouseRecord[], void>({
      query: () => '/logistics/warehouses/my',
      providesTags: ['SellerWarehouses'],
    }),
    saveSellerWarehouse: builder.mutation<SellerWarehouseRecord, Record<string, unknown>>({
      query: (body) => ({ url: '/logistics/warehouses', method: 'POST', body }),
      invalidatesTags: ['SellerWarehouses'],
    }),
    updateSellerWarehouse: builder.mutation<
      SellerWarehouseRecord,
      { warehouseId: string; data: Record<string, unknown> }
    >({
      query: ({ warehouseId, data }) => ({
        url: `/logistics/warehouses/${warehouseId}`,
        method: 'PATCH',
        body: data,
      }),
      invalidatesTags: ['SellerWarehouses'],
    }),

    getSellerFinanceSummary: builder.query<SellerFinanceSummaryResponse, void>({
      query: () => '/wallets/seller/summary',
      providesTags: ['SellerFinance'],
    }),
    getSellerTransactions: builder.query<
      {
        walletId: string;
        currency: string;
        entries: SellerFinanceSummaryResponse['wallet']['ledgerEntries'];
      },
      void
    >({
      query: () => '/wallets/seller/transactions',
      providesTags: ['SellerTransactions'],
    }),
    requestSellerWithdrawal: builder.mutation<
      unknown,
      {
        amount: number;
        idempotencyKey?: string;
      }
    >({
      query: (body) => ({ url: '/wallets/vendor/withdrawals', method: 'POST', body }),
      invalidatesTags: ['SellerFinance', 'SellerTransactions'],
    }),

    getSellerCoupons: builder.query<SellerCouponRecord[], void>({
      query: () => '/promotions/seller/coupons',
      providesTags: ['SellerCoupons'],
    }),
    createSellerCoupon: builder.mutation<SellerCouponRecord, Record<string, unknown>>({
      query: (body) => ({ url: '/promotions/seller/coupons', method: 'POST', body }),
      invalidatesTags: ['SellerCoupons'],
    }),
    toggleSellerCoupon: builder.mutation<SellerCouponRecord, string>({
      query: (couponId) => ({ url: `/promotions/seller/coupons/${couponId}/toggle`, method: 'PATCH' }),
      invalidatesTags: ['SellerCoupons'],
    }),

    getSellerReviews: builder.query<
      {
        items: SellerReviewRecord[];
        summary: {
          totalCount: number;
          averageRating: number;
          unansweredCount: number;
          ratingDistribution: Record<number, number>;
        };
      },
      number | void
    >({
      query: (rating) => (rating ? `/reviews/seller/my?rating=${rating}` : '/reviews/seller/my'),
      providesTags: ['SellerReviews'],
    }),
    replySellerReview: builder.mutation<SellerReviewRecord, { reviewId: string; reply: string }>({
      query: ({ reviewId, reply }) => ({
        url: `/reviews/seller/${reviewId}/reply`,
        method: 'POST',
        body: { reply },
      }),
      invalidatesTags: ['SellerReviews'],
    }),

    getSellerQuestions: builder.query<SellerQuestionRecord[], string | void>({
      query: (status) =>
        status && status !== 'ALL'
          ? `/questions/seller/my?status=${encodeURIComponent(status)}`
          : '/questions/seller/my',
      providesTags: ['SellerQuestions'],
    }),
    replySellerQuestion: builder.mutation<SellerQuestionRecord, { questionId: string; answer: string }>({
      query: ({ questionId, answer }) => ({
        url: `/questions/seller/${questionId}/reply`,
        method: 'POST',
        body: { answer },
      }),
      invalidatesTags: ['SellerQuestions'],
    }),

    getSellerNotifications: builder.query<SellerNotificationRecord[], void>({
      query: () => '/notifications/me',
      providesTags: ['SellerNotifications'],
    }),
    markNotificationRead: builder.mutation<SellerNotificationRecord, string>({
      query: (notificationId) => ({
        url: `/notifications/${notificationId}/read`,
        method: 'PATCH',
      }),
      invalidatesTags: ['SellerNotifications'],
    }),
    markAllNotificationsRead: builder.mutation<{ updatedCount: number }, void>({
      query: () => ({ url: '/notifications/read-all', method: 'POST' }),
      invalidatesTags: ['SellerNotifications'],
    }),

    getSellerTickets: builder.query<SellerTicketRecord[], void>({
      query: () => '/support/tickets/my',
      providesTags: ['SellerSupport'],
    }),
    getSellerTicketDetail: builder.query<SellerTicketRecord, string>({
      query: (ticketId) => `/support/tickets/${ticketId}`,
      providesTags: ['SellerSupport'],
    }),
    createSellerTicket: builder.mutation<
      SellerTicketRecord,
      {
        category: string;
        subject: string;
        description: string;
        orderId?: string;
        priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'EMERGENCY';
      }
    >({
      query: (body) => ({ url: '/support/tickets', method: 'POST', body }),
      invalidatesTags: ['SellerSupport'],
    }),
    replySellerTicket: builder.mutation<SellerTicketRecord, { ticketId: string; body: string }>({
      query: ({ ticketId, body }) => ({
        url: `/support/tickets/${ticketId}/reply`,
        method: 'POST',
        body: { body },
      }),
      invalidatesTags: ['SellerSupport'],
    }),

    updateBankDetails: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/seller/bank-details', method: 'POST', body }),
      invalidatesTags: ['SellerProfile', 'SellerFinance'],
    }),
    updateBusinessDetails: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/seller/business-details', method: 'POST', body }),
      invalidatesTags: ['SellerProfile', 'SellerOverview'],
    }),
    updateBusinessAddress: builder.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/seller/business-address', method: 'POST', body }),
      invalidatesTags: ['SellerProfile'],
    }),
  }),
});

export const {
  useGetSellerDashboardQuery,
  useGetSellerProfileQuery,
  useGetSellerStoreQuery,
  useUpdateSellerStoreMutation,
  useCreateStoreBranchMutation,
  useGetCategoriesPublicQuery,
  useGetBrandsPublicQuery,
  useGetSellerProductsQuery,
  useGetSellerProductDetailQuery,
  useCreateProductMutation,
  useUpdateProductMutation,
  useAddProductVariantMutation,
  useDuplicateProductMutation,
  useDeleteProductMutation,
  useGetSellerInventoryQuery,
  useGetSellerInventoryHistoryQuery,
  useUpsertInventoryMutation,
  useAdjustInventoryMutation,
  useBulkAdjustInventoryMutation,
  useGetSellerOrdersQuery,
  useGetSellerOrderDetailQuery,
  useTransitionOrderStatusMutation,
  useGetSellerAnalyticsQuery,
  useGetSellerReturnsQuery,
  useReviewSellerReturnMutation,
  useGetSellerReplacementsQuery,
  useReviewSellerReplacementMutation,
  useGetSellerShipmentsQuery,
  useVerifySellerPickupOtpMutation,
  useGetSellerPackingSettingsQuery,
  useUpdateSellerPackingSettingsMutation,
  useUpdateOrderPackingEstimateMutation,
  useGetSellerWarehousesQuery,
  useSaveSellerWarehouseMutation,
  useUpdateSellerWarehouseMutation,
  useGetSellerFinanceSummaryQuery,
  useGetSellerTransactionsQuery,
  useRequestSellerWithdrawalMutation,
  useGetSellerCouponsQuery,
  useCreateSellerCouponMutation,
  useToggleSellerCouponMutation,
  useGetSellerReviewsQuery,
  useReplySellerReviewMutation,
  useGetSellerQuestionsQuery,
  useReplySellerQuestionMutation,
  useGetSellerNotificationsQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
  useGetSellerTicketsQuery,
  useGetSellerTicketDetailQuery,
  useCreateSellerTicketMutation,
  useReplySellerTicketMutation,
  useUpdateBankDetailsMutation,
  useUpdateBusinessDetailsMutation,
  useUpdateBusinessAddressMutation,
} = sellerApi;
