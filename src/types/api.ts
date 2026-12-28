import { NepalProvince } from '@/constants/nepal';

export type UserRole =
  | 'CUSTOMER'
  | 'VENDOR'
  | 'DELIVERY_PARTNER'
  | 'SUPER_ADMIN'
  | 'STAFF_ADMIN'
  | string;

export interface AuthUser {
  id: string;
  email: string;
  fullName?: string;
  phone?: string;
  avatarUrl?: string | null;
  role: UserRole;
  permissions?: string[];
  emailVerified?: boolean;
  phoneVerified?: boolean;
  vendorId?: string | null;
  deliveryPartnerId?: string | null;
  sellerOnboardingStatus?: string | null;
  hasPasswordConfigured?: boolean;
}

export interface AuthMeResponse {
  userId: string;
  email: string;
  role: UserRole;
  permissions?: string[];
  vendorId?: string | null;
  deliveryPartnerId?: string | null;
  hasPasswordConfigured?: boolean;
  sessionId?: string;
}

export interface CustomerDeletionEligibility {
  customerId?: string;
  eligible: boolean;
  activeSubordersCount: number;
  openReturnsCount: number;
  openReplacementsCount: number;
  blockers: string[];
  hasPasswordConfigured?: boolean;
  requiresPassword?: boolean;
}

export interface DeleteAccountPayload {
  confirmationText: string;
  currentPassword?: string;
  reason?: string;
}

export interface DeleteAccountResponse {
  deleted: boolean;
  userId: string;
  deletedAt: string;
  message: string;
}

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
  isNewUser?: boolean;
  hasPasswordConfigured?: boolean;
}

export interface EmailOtpRequestResponse {
  email: string;
  purpose: 'EMAIL_AUTH' | 'PASSWORD_RESET';
  expiresAt: string;
  resendAvailableAt?: string;
  message: string;
}

export type EmailOtpVerifyResponse =
  | {
      verified: true;
      purpose: 'PASSWORD_RESET';
      resetToken: string;
    }
  | {
      status: 'AUTHENTICATED';
      isNewUser: false;
      accessToken: string;
      refreshToken: string;
      user: AuthUser;
    }
  | {
      status: 'REGISTRATION_REQUIRED';
      isNewUser: true;
      email: string;
      registrationToken: string;
    };

export interface AuthSessionItem {
  _id: string;
  deviceInfo?: string;
  ipAddress?: string;
  createdAt: string;
  expiresAt: string;
}

export interface CustomerProfile {
  _id: string;
  userId: string;
  email: string;
  fullName?: string;
  phone?: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';
  avatarUrl?: string;
  preferredLanguage?: 'en' | 'ne';
  preferredCurrency?: string;
  deletionRequested?: boolean;
  deletionRequestedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type AddressLabel = 'HOME' | 'OFFICE' | 'OTHER';

export interface CustomerAddress {
  _id: string;
  userId: string;
  fullName: string;
  phone: string;
  province: NepalProvince | string;
  district: string;
  municipality: string;
  wardNumber: number;
  street: string;
  houseNumber?: string;
  landmark?: string;
  deliveryInstructions?: string;
  latitude: number;
  longitude: number;
  label: AddressLabel;
  isDefault: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateAddressPayload {
  fullName: string;
  phone: string;
  province: NepalProvince | string;
  district: string;
  municipality: string;
  wardNumber: number;
  street: string;
  houseNumber?: string;
  landmark?: string;
  deliveryInstructions?: string;
  latitude: number;
  longitude: number;
  label?: AddressLabel;
  isDefault?: boolean;
}

export interface CategoryItem {
  _id: string;
  name: string;
  slug: string;
  parentCategoryId?: string | null;
  restrictedLicenseRequired?: boolean;
  codAllowed?: boolean;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface BrandItem {
  _id: string;
  name: string;
  slug: string;
  categoryIds?: string[];
  logoUrl?: string;
  isActive?: boolean;
}

export type BannerPlatform = 'WEBSITE' | 'APP';
export type BannerPlacement = 'HOME_TOP' | 'DEALS_BANNER';
export type BannerTargetType = 'PRODUCTS' | 'DEALS' | 'CATEGORY' | 'PRODUCT' | 'STORES';

export interface MarketplaceBannerItem {
  _id: string;
  platform: BannerPlatform;
  placement: BannerPlacement;
  eyebrow: string;
  headline: string;
  subline?: string;
  ctaLabel: string;
  ctaHref: string;
  targetType: BannerTargetType;
  targetId?: string | null;
  badgeLeft?: string;
  badgeRight?: string;
  bannerImageUrl?: string | null;
  gradientFrom: string;
  gradientTo: string;
  accentColor: string;
  countdownEndsAt?: string | null;
  featuredProductIds: string[];
  featuredProducts: ProductItem[];
  displayOrder: number;
  isActive: boolean;
}

export type TaxClassification = 'EXEMPT' | 'STANDARD_VAT' | 'ZERO_RATED';

export interface ProductItem {
  _id: string;
  vendorId: string;
  storeId: string;
  name: string;
  slug?: string;
  sku?: string;
  barcode?: string;
  description?: string;
  shortDescription?: string;
  categoryId: string;
  subcategoryId?: string;
  brandId?: string;
  specifications?: Record<string, string>;
  tags?: string[];
  mainImageUrl?: string;
  galleryImageUrls?: string[];
  videoUrl?: string;
  basePrice: number;
  discountPrice?: number;
  taxClassification?: TaxClassification;
  minPurchaseQty?: number;
  maxPurchaseQty?: number;
  isPublished?: boolean;
  vendorActive?: boolean;
  approvalStatus?: string;
  moderationReason?: string;
  isFeatured?: boolean;
  ratingAvg?: number;
  salesCount?: number;
  seoTitle?: string;
  seoDescription?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductVariantItem {
  _id: string;
  productId: string;
  vendorId: string;
  storeId: string;
  sku: string;
  variantName: string;
  attributes: Record<string, string>;
  originalPrice: number;
  sellingPrice: number;
  discountPrice?: number;
  images?: string[];
  barcode?: string;
  weightGrams?: number;
  dimensionsCm?: string;
  isAvailable: boolean;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface ProductDetailResponse {
  product: ProductItem;
  variants: ProductVariantItem[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export type ProductSortOption = 'newest' | 'price_asc' | 'price_desc' | 'popular' | 'rating';

export interface ProductPublicQuery {
  page?: number;
  limit?: number;
  q?: string;
  categoryId?: string;
  subcategoryId?: string;
  brandId?: string;
  vendorId?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: ProductSortOption;
}

export interface StoreItem {
  _id: string;
  vendorId: string;
  shopName: string;
  slug?: string;
  province?: string;
  district?: string;
  municipality?: string;
  wardNumber?: number;
  street?: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  openingTime?: string;
  closingTime?: string;
  weeklyClosingDays?: string[];
  storeImages?: string[];
  isActive?: boolean;
  isPrimaryBranch?: boolean;
}

export interface ProductReviewItem {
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
  moderationStatus?: string;
  vendorReply?: string;
  vendorRepliedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ProductQuestionItem {
  _id: string;
  productId: string;
  vendorId: string;
  customerId: string;
  question: string;
  answer?: string;
  answeredBy?: string;
  answeredAt?: string;
  status: 'UNANSWERED' | 'ANSWERED';
  createdAt: string;
}

export interface CartItem {
  productId: string;
  variantId: string;
  vendorId: string;
  storeId: string;
  categoryId: string;
  productTitle: string;
  variantLabel: string;
  sku: string;
  quantity: number;
  unitMrp: number;
  unitSellingPrice: number;
  taxRatePct?: number;
  storeLat: number;
  storeLng: number;
}

export type AddCartItemPayload = CartItem;

export interface CartVendorGroup {
  vendorId: string;
  storeId: string;
  storeLat: number;
  storeLng: number;
  items: CartItem[];
}

export interface CartResponse {
  customerId: string;
  appliedCouponCode: string | null;
  vendorGroups: CartVendorGroup[];
}

export interface WishlistResponse {
  _id?: string;
  customerId?: string;
  items: {
    productId: string;
    variantId?: string;
    addedAt?: string;
  }[];
}

export type BackendPaymentMethod = 'ESEWA' | 'KHALTI' | 'FONEPAY' | 'RAZORPAY' | 'COD';

export interface PublicCouponItem {
  _id: string;
  code: string;
  discountType: 'PERCENTAGE' | 'FIXED';
  value: number;
  maxDiscountAmount?: number | null;
  minCartAmount?: number;
  fundingType?: 'PLATFORM' | 'VENDOR' | 'SHARED';
  firstOrderOnly?: boolean;
  expiresAt?: string;
}

export interface PublicPlatformSettings {
  general?: {
    platformName?: string;
    currency?: string;
    timezone?: string;
    maintenanceMode?: boolean;
  };
  cod?: {
    maxDistanceKm?: number;
    maxOrderAmount?: number;
  };
}

export interface CheckoutQuoteRequest {
  customerLat: number;
  customerLng: number;
  deliveryZone?: string;
  couponCode?: string;
  paymentMethod?: BackendPaymentMethod;
}

export interface CheckoutQuoteResponse {
  currency: string;
  breakdown: {
    productSubtotal: string;
    productDiscount: string;
    couponDiscount: string;
    couponCode: string | null;
    discountFundingType: 'PLATFORM' | 'VENDOR' | 'SHARED' | null;
    deliveryFee: string;
    packagingFee: string;
    platformServiceFee: string;
    taxAmount: string;
    codFee: string;
    finalPayableAmount: string;
  };
  codEligibility: {
    codEligible: boolean;
    userMessage: string | null;
    reasons: string[];
    shipmentDistances: {
      vendorId: string;
      storeId: string;
      distanceKm: number;
      distanceSource: 'OSRM_ROAD' | 'GEODESIC_FALLBACK' | string;
    }[];
  };
  availablePaymentMethods: BackendPaymentMethod[];
  suborders: {
    vendorId: string;
    storeId: string;
    distanceKm: number;
    distanceSource: string;
    subtotalAmount: string;
    deliveryFee: string;
    packagingFee: string;
    taxAmount: string;
    items: CartItem[];
  }[];
}

export interface PaymentGatewayInfo {
  id?: string;
  provider: BackendPaymentMethod | string;
  displayName: string;
  isEnabled: boolean;
  mode: 'SANDBOX' | 'LIVE' | string;
  supportedMethodsJson?: string[];
  minOrderAmount?: number | string | null;
  maxOrderAmount?: number | string | null;
}

export interface OrderItemRecord {
  id: string;
  productId: string;
  variantId?: string;
  productTitle: string;
  variantLabel?: string;
  sku?: string;
  quantity: number;
  unitMrp?: string | number;
  unitSellingPrice: string | number;
  lineTotal?: string | number;
}

export interface SuborderStatusHistoryItem {
  id?: string;
  fromStatus?: string | null;
  toStatus: string;
  actorId?: string;
  actorRole?: string;
  reason?: string | null;
  createdAt: string;
}

export interface SuborderRecord {
  id: string;
  suborderNumber?: string;
  vendorId: string;
  storeId: string;
  status: string;
  subtotalAmount: string | number;
  deliveryFee?: string | number;
  packagingFee?: string | number;
  taxAmount?: string | number;
  totalAmount?: string | number;
  items: OrderItemRecord[];
  statusHistory?: SuborderStatusHistoryItem[];
  createdAt?: string;
}

export interface OrderAddressSnapshot {
  fullName: string;
  phone: string;
  province: string;
  district: string;
  municipality: string;
  wardNumber: number;
  street: string;
  houseNumber?: string;
  landmark?: string;
  latitude: number;
  longitude: number;
  deliveryInstructions?: string;
}

export interface PaymentRefundRecord {
  id: string;
  paymentId: string;
  suborderId?: string | null;
  returnRequestId?: string | null;
  refundType: string;
  amount: string | number;
  status: string;
  providerRef?: string | null;
  processedAt?: string | null;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  provider: string;
  providerRef?: string | null;
  status: string;
  amount: string | number;
  currency?: string;
  createdAt: string;
  updatedAt?: string;
  order?: {
    orderNumber?: string;
    status?: string;
    placedAt?: string;
  };
  refunds?: PaymentRefundRecord[];
  attempts?: {
    id?: string;
    attemptNumber: number;
    provider: string;
    status: string;
    providerRef?: string | null;
    createdAt: string;
  }[];
  statusHistory?: {
    status: string;
    note?: string | null;
    createdAt: string;
  }[];
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerId: string;
  status: string;
  paymentMethod: BackendPaymentMethod | string;
  paymentStatus?: string;
  currency?: string;
  productSubtotal?: string | number;
  productDiscount?: string | number;
  couponDiscount?: string | number;
  deliveryFee?: string | number;
  packagingFee?: string | number;
  platformServiceFee?: string | number;
  taxAmount?: string | number;
  codFee?: string | number;
  finalPayableAmount: string | number;
  placedAt?: string;
  createdAt: string;
  suborders: SuborderRecord[];
  addressSnapshot?: OrderAddressSnapshot;
  payments?: PaymentRecord[];
}

export interface PlaceOrderPayload {
  paymentMethod: BackendPaymentMethod;
  shippingAddress: OrderAddressSnapshot;
  couponCode?: string;
  idempotencyKey?: string;
}

export interface InitiatePaymentResponse {
  paymentId: string;
  provider: string;
  providerRef?: string;
  redirectUrl?: string;
  formFields?: Record<string, string | number>;
  checkoutOptions?: Record<string, unknown>;
  status?: string;
  attemptNumber?: number;
}

export interface ReturnPolicyConfig {
  id: string;
  scopeType: string;
  scopeId?: string | null;
  returnWindowDays: number;
  isReturnable: boolean;
  replacementAllowed: boolean;
  exchangeAllowed: boolean;
  evidenceRequired: boolean;
  restockingFeePct?: number | string;
  allowedReasons?: string[];
  exclusionsNote?: string | null;
  isActive: boolean;
}

export interface ReturnRequestRecord {
  id: string;
  returnNumber?: string;
  suborderId: string;
  orderItemId?: string | null;
  quantity: number;
  reason: string;
  description?: string | null;
  evidenceUrls?: string[];
  resolutionType?: 'REFUND' | 'REPLACEMENT' | 'EXCHANGE' | string;
  refundPreference?: 'WALLET' | 'ORIGINAL_METHOD' | string;
  status: string;
  requestedAmount?: string | number;
  approvedAmount?: string | number | null;
  rejectionReason?: string | null;
  createdAt: string;
  updatedAt?: string;
  orderItem?: OrderItemRecord;
  inspection?: {
    status?: string;
    notes?: string;
    inspectedAt?: string;
  } | null;
  suborder?: {
    id: string;
    order?: {
      id: string;
      orderNumber: string;
    };
  };
}

export interface ReplacementExchangeRecord {
  id: string;
  requestNumber: string;
  returnRequestId?: string | null;
  suborderId: string;
  orderItemId?: string | null;
  requestType: 'REPLACEMENT' | 'EXCHANGE' | string;
  originalVariantId: string;
  targetVariantId: string;
  quantity: number;
  reason: string;
  priceDifference?: string | number;
  adjustmentDirection?: 'NONE' | 'CUSTOMER_PAY' | 'REFUND_DIFF' | string;
  status: string;
  stockReserved?: boolean;
  createdAt: string;
}

export interface CustomerNotification {
  _id: string;
  userId: string;
  recipientRole?: string | null;
  eventId?: string;
  title: string;
  body: string;
  description?: string | null;
  category?: string;
  customCategory?: string | null;
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  imageUrl?: string | null;
  actionUrl?: string | null;
  channel?: string;
  isRead: boolean;
  isArchived?: boolean;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt?: string;
}

export interface NotificationPreferenceResponse {
  userId: string;
  role: string;
  categoryPreferences: Record<string, boolean>;
  channelPreferences: Record<string, boolean>;
  marketingConsent: {
    emailPromotions: boolean;
    smsPromotions: boolean;
  };
  mandatoryCategories?: string[];
  lockedKeys?: string[];
}

export interface SupportTicketMessage {
  senderId: string;
  senderRole?: string;
  body: string;
  createdAt: string;
}

export interface SupportTicket {
  _id: string;
  ticketNumber: string;
  requesterType?: string;
  orderId?: string | null;
  category: string;
  subject: string;
  description: string;
  attachments?: string[];
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'EMERGENCY' | string;
  status: string;
  slaDueAt?: string;
  messages: SupportTicketMessage[];
  createdAt: string;
  updatedAt?: string;
}

export interface PolicyDocumentVersion {
  id: string;
  policyType: string;
  version: string;
  title: string;
  summary?: string | null;
  contentMarkdown: string;
  targetRoles?: string[];
  effectiveDate?: string;
  status: string;
  requiresReconsent?: boolean;
  publishedAt?: string;
}

export interface UserPolicyConsent {
  id: string;
  policyVersionId: string;
  consentedAt: string;
  policyVersion?: PolicyDocumentVersion;
}

export interface SignedMediaParams {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  type: 'upload' | 'authenticated' | string;
  allowedFormats?: string[];
  maxFileSizeBytes?: number;
}
