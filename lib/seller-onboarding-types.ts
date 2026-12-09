export type SellerOnboardingStatus =
  | 'PENDING_REGISTRATION'
  | 'PENDING_EMAIL_VERIFICATION'
  | 'PENDING_MOBILE_VERIFICATION'
  | 'PENDING_VERIFICATION'
  | 'PENDING_BUSINESS_DETAILS'
  | 'PENDING_DOCUMENTS'
  | 'PENDING_BANK_VERIFICATION'
  | 'PENDING_ADMIN_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'SUSPENDED';

export type SellerBusinessType =
  | 'INDIVIDUAL_PROPRIETORSHIP'
  | 'PARTNERSHIP'
  | 'LLP'
  | 'PRIVATE_LIMITED'
  | 'PUBLIC_LIMITED'
  | 'OTHER';

export type SellerDocumentType =
  | 'PAN_CARD'
  | 'GST_CERTIFICATE'
  | 'BUSINESS_REGISTRATION_CERTIFICATE'
  | 'ADDRESS_PROOF'
  | 'CANCELLED_CHEQUE'
  | 'BANK_STATEMENT'
  | 'BRAND_AUTHORIZATION_CERTIFICATE'
  | 'CATEGORY_LICENCE';

export interface SellerAccountSummary {
  _id: string;
  ownerUserId: string;
  sellerCode: string;
  email: string;
  mobile: string;
  fullName: string;
  status: SellerOnboardingStatus;
  currentStep: number;
  completionPercentage: number;
  approvedVendorId: string | null;
  approvedStoreId: string | null;
  rejectionReason: string | null;
  adminRequestMessage: string | null;
  reviewedBy: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
  registrationHistory: Array<{
    status: string;
    note: string;
    actorId: string;
    timestamp: string;
  }>;
}

export interface SellerVerificationState {
  emailVerified: boolean;
  mobileVerified: boolean;
  panVerified: boolean;
  gstVerified: boolean;
  bankVerified: boolean;
  documentsVerified: boolean;
  reviewedBy?: string | null;
  reviewNotes?: string | null;
  lastReviewedAt?: string | null;
}

export interface SellerDocumentItem {
  _id: string;
  sellerId: string;
  docType: SellerDocumentType;
  cloudinaryPublicId: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  signedPreviewUrl?: string;
  createdAt?: string;
}

export interface SellerBundleResponse {
  account: SellerAccountSummary;
  profile: {
    fullName: string;
    email: string;
    mobile: string;
    emailVerified: boolean;
    mobileVerified: boolean;
  } | null;
  verification: SellerVerificationState;
  businessDetails: {
    businessType: SellerBusinessType;
    legalBusinessName: string;
    displayName: string;
    ownerFullName: string;
    panNumber: string;
    gstin: string | null;
    businessRegistrationNumber: string;
    businessEmail: string;
    businessPhone: string;
    establishmentDate: string;
    businessWebsite: string | null;
  } | null;
  documents: SellerDocumentItem[];
  businessAddress: {
    addressLine1: string;
    addressLine2: string;
    country: string;
    state: string;
    district: string;
    city: string;
    pinCode: string;
    landmark: string | null;
  } | null;
  warehouses: Array<{
    _id: string;
    sameAsBusinessAddress: boolean;
    warehouseName: string;
    contactPerson: string;
    mobileNumber: string;
    address: string;
    country: string;
    state: string;
    city: string;
    pinCode: string;
    landmark: string | null;
    warehouseType: 'OWNED' | 'RENTED' | 'THIRD_PARTY' | 'RETAIL_STORE';
    isPrimary: boolean;
  }>;
  bankDetails: {
    accountHolderName: string;
    bankName: string;
    maskedAccountNumber: string;
    ifscCode: string;
    branchName: string;
    accountType: 'SAVINGS' | 'CURRENT';
    cancelledChequeDocId: string | null;
    verificationStatus: 'PENDING' | 'VERIFIED' | 'FAILED';
    verificationReference: string | null;
    verifiedAt: string | null;
  } | null;
  storeProfile: {
    storeName: string;
    storeLogoUrl: string | null;
    storeBannerUrl: string | null;
    storeDescription: string;
    contactEmail: string;
    contactPhone: string;
    customerSupportNumber: string;
    returnAddress: string;
    returnPolicy: string;
  } | null;
  productInfo: {
    primaryCategory: string;
    subcategory: string;
    brandName: string;
    manufacturer: string;
    brandOwnership: 'OWN_BRAND' | 'AUTHORIZED_RESELLER' | 'DISTRIBUTOR' | 'UNBRANDED';
    expectedProductCount: number;
    productOrigin: string;
    requiredCategoryLicences: string[];
  } | null;
  agreement: {
    version: string;
    sellerTermsAndConditions: boolean;
    privacyPolicy: boolean;
    commissionAndMarketplaceFees: boolean;
    returnAndRefundPolicy: boolean;
    productAuthenticityDeclaration: boolean;
    taxComplianceDeclaration: boolean;
    prohibitedProductsPolicy: boolean;
    ipAddress: string | null;
    acceptedAt: string;
  } | null;
  auditLogs: Array<{
    _id: string;
    actorId: string;
    actorRole: string;
    action: string;
    previousStatus: string | null;
    newStatus: string | null;
    notes: string | null;
    metadata: Record<string, unknown>;
    createdAt: string;
  }>;
  completedSteps: {
    account: boolean;
    emailOtp: boolean;
    mobileOtp: boolean;
    businessDetails: boolean;
    documents: boolean;
    businessAddress: boolean;
    pickupAddress: boolean;
    bankDetails: boolean;
    storeProfile: boolean;
    productInfo: boolean;
    agreement: boolean;
    submitted: boolean;
  };
  completionPercentage: number;
}

export interface AdminSellerListItem extends SellerAccountSummary {
  business: SellerBundleResponse['businessDetails'];
  store: SellerBundleResponse['storeProfile'];
  verification: SellerVerificationState | null;
  bank: {
    bankName: string;
    maskedAccountNumber: string;
    ifscCode: string;
    verificationStatus: string;
  } | null;
  documentSummary: {
    total: number;
    verified: number;
    rejected: number;
  };
}
