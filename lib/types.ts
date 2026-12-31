export type UserRole =
  | 'SUPER_ADMIN'
  | 'STAFF_ADMIN'
  | 'OPERATIONS_ADMIN'
  | 'FINANCE_ADMIN'
  | 'FINANCE_MANAGER'
  | 'FINANCE_EXECUTIVE'
  | 'VENDOR_VERIFICATION_ADMIN'
  | 'PRODUCT_MODERATION_ADMIN'
  | 'DELIVERY_OPS_ADMIN'
  | 'DELIVERY_OPS_MANAGER'
  | 'DELIVERY_SUPPORT_EXECUTIVE'
  | 'RETURN_MANAGER'
  | 'WAREHOUSE_MANAGER'
  | 'WAREHOUSE_STAFF'
  | 'ADVERTISEMENT_MANAGER'
  | 'SUPPORT_MANAGER'
  | 'SUPPORT_AGENT'
  | 'CUSTOMER_SUPPORT'
  | 'SELLER_SUPPORT'
  | 'MARKETING_ADMIN'
  | 'VENDOR'
  | 'DELIVERY_PARTNER'
  | 'CUSTOMER'
  | 'BLOGGER';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: UserRole;
  permissions: string[];
  emailVerified: boolean;
  phoneVerified?: boolean;
  vendorId?: string | null;
  deliveryPartnerId?: string | null;
  sellerOnboardingStatus?: string | null;
  employeeId?: string | null;
  supportDepartment?: string | null;
  supportRole?: string | null;
  ticketAccessScope?: string | null;
  bloggerId?: string | null;
  bloggerRole?: string | null;
  username?: string | null;
  assignedBlogCategories?: string[];
  accountStatus?: string | null;
  hasPasswordConfigured?: boolean;
  avatarUrl?: string | null;
}

export interface CategoryItem {
  _id: string;
  name: string;
  slug: string;
  parentCategoryId?: string | null;
  imageUrl?: string | null;
  restrictedLicenseRequired?: boolean;
  codAllowed?: boolean;
  isActive?: boolean;
}

export interface BrandItem {
  _id: string;
  name: string;
  slug: string;
  categoryIds?: string[];
  logoUrl?: string | null;
  isActive?: boolean;
}

export interface StoreItem {
  _id: string;
  vendorId: string;
  shopName: string;
  slug: string;
  province: string;
  district: string;
  municipality: string;
  wardNumber: number;
  street: string;
  latitude: number;
  longitude: number;
  openingTime: string;
  closingTime: string;
  storeImages?: string[];
}

export interface ProductVariantItem {
  _id: string;
  productId: string;
  sku: string;
  variantName: string;
  attributes: Record<string, string>;
  originalPrice: number;
  sellingPrice: number;
  discountPrice?: number | null;
  images: string[];
  isAvailable: boolean;
}

export interface ProductItem {
  _id: string;
  vendorId: string;
  storeId: string;
  name: string;
  slug: string;
  sku: string;
  description: string;
  shortDescription?: string;
  categoryId: string;
  subcategoryId?: string | null;
  brandId?: string | null;
  specifications?: Record<string, string>;
  tags?: string[];
  mainImageUrl: string;
  galleryImageUrls?: string[];
  basePrice: number;
  discountPrice?: number | null;
  ratingAvg?: number;
  salesCount?: number;
  isFeatured?: boolean;
  approvalStatus?: string;
}

export interface CustomerAddress {
  _id: string;
  fullName: string;
  phone: string;
  province?: string;
  district?: string;
  municipality?: string;
  wardNumber?: number;
  street: string;
  pinCode?: string | null;
  houseNumber?: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  deliveryInstructions?: string;
  label: 'HOME' | 'WORK' | 'OFFICE' | 'OTHER';
  addressType?: 'HOME' | 'WORK' | 'OFFICE' | 'OTHER';
  isDefault: boolean;
}

export interface CartGroupItem {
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
  storeLat: number;
  storeLng: number;
  /** The shop no longer sells this item; it must be removed before checkout */
  unavailable?: boolean;
}

export interface CartResponse {
  customerId: string;
  appliedCouponCode: string | null;
  vendorGroups: Array<{
    vendorId: string;
    storeId: string;
    storeLat: number;
    storeLng: number;
    items: CartGroupItem[];
  }>;
}

export interface CheckoutQuoteResponse {
  currency: string;
  breakdown: {
    productSubtotal: string;
    productDiscount: string;
    couponDiscount: string;
    couponCode: string | null;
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
    shipmentDistances: Array<{
      vendorId: string;
      storeId: string;
      distanceKm: number;
      distanceSource: string;
    }>;
  };
  availablePaymentMethods: Array<'ESEWA' | 'KHALTI' | 'FONEPAY' | 'COD'>;
  suborders: Array<Record<string, unknown>>;
}

export interface VendorApplication {
  applicationId: string;
  status:
    | 'DRAFT'
    | 'SUBMITTED'
    | 'UNDER_REVIEW'
    | 'DOCUMENTS_REQUIRED'
    | 'RESUBMITTED'
    | 'APPROVED'
    | 'REJECTED'
    | 'SUSPENDED';
  currentStep: number;
  ownerInfo: Record<string, unknown>;
  businessInfo: Record<string, unknown>;
  shopLocationInfo: Record<string, unknown>;
  selectedCategories: string[];
  bankingInfoEncrypted: Record<string, unknown>;
  documents: Array<{
    docType: string;
    cloudinaryPublicId: string;
    originalFileName: string;
    verified: boolean;
    uploadedAt: string;
  }>;
  verificationMessages: Array<{
    senderId: string;
    senderRole: string;
    message: string;
    createdAt: string;
  }>;
  rejectionReason?: string | null;
}

export interface SupportTicketItem {
  _id: string;
  ticketNumber: string;
  requesterId: string;
  requesterType: 'CUSTOMER' | 'VENDOR' | 'DELIVERY_PARTNER';
  category: string;
  subject: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'EMERGENCY';
  status: string;
  assignedAgentId?: string | null;
  messages: Array<{ senderId: string; senderRole: string; body: string; sentAt: string }>;
  internalNotes?: Array<{ agentId: string; note: string; createdAt: string }>;
  createdAt: string;
}

export interface SuperadminAnalyticsOverview {
  currency: string;
  timezone: string;
  orders: { total: number; completed: number; cancelled: number };
  gmv: string;
  commissionRevenue: string;
  deliveryPartnerEarningsTotal: string;
  openSupportTickets: number;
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
  createdAt?: string;
  updatedAt?: string;
}

export interface SuperAdminBankAccount {
  id: string;
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  branchOrIfsc: string;
  swiftCode?: string | null;
  walletId?: string | null;
  qrImageUrl?: string | null;
  notes?: string | null;
  isPrimary: boolean;
  isActive: boolean;
}

export interface BannerPaymentConfig {
  _id?: string;
  platform: BannerPlatform;
  topBannerDailyFee: number;
  dealsBannerDailyFee: number;
  listingSetupFee: number;
  taxRatePct: number;
  maxProductsPerBanner: number;
  paymentInstructions: string;
  bankAccounts: SuperAdminBankAccount[];
}

export interface BannerListingRequestItem {
  _id: string;
  platform: BannerPlatform;
  placement: BannerPlacement;
  targetBannerId?: string | null;
  vendorId: string;
  storeId: string;
  storeName: string;
  productId: string;
  productName: string;
  productImageUrl?: string | null;
  productPrice: number;
  startDate: string;
  endDate: string;
  durationDays: number;
  dailyFeeSnapshot: number;
  setupFeeSnapshot: number;
  taxRatePctSnapshot: number;
  taxAmount: number;
  totalAmount: number;
  paymentMethod: 'BANK_TRANSFER' | 'QR_TRANSFER';
  bankAccountId: string;
  bankAccountSummary: string;
  transactionRef: string;
  payerAccountName?: string;
  paymentProofUrl?: string | null;
  sellerNotes?: string;
  status: 'PENDING_PAYMENT_VERIFICATION' | 'APPROVED_LISTED' | 'REJECTED';
  assignedSlotIndex?: number | null;
  adminReviewNote?: string | null;
  createdAt?: string;
}
