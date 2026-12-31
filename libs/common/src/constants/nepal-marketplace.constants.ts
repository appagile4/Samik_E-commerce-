export const NEPAL_DEFAULTS = {
  COUNTRY: 'Nepal',
  COUNTRY_CODE: 'NP',
  CURRENCY: 'NPR',
  TIMEZONE: 'Asia/Kathmandu',
  CALLING_CODE: '+977',
  /** Shops farther than this from the customer are not shown and cannot be ordered from */
  DEFAULT_MAX_DELIVERY_DISTANCE_KM: 25,
  DEFAULT_COD_MAX_DISTANCE_KM: 10,
  DEFAULT_COD_MAX_ORDER_AMOUNT: 5000,
  DEFAULT_COD_MAX_ITEM_AMOUNT: 5000,
  PROVINCES: [
    'Koshi',
    'Madhesh',
    'Bagmati',
    'Gandaki',
    'Lumbini',
    'Karnali',
    'Sudurpashchim',
  ] as const,
} as const;

export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  STAFF_ADMIN = 'STAFF_ADMIN',
  OPERATIONS_ADMIN = 'OPERATIONS_ADMIN',
  FINANCE_ADMIN = 'FINANCE_ADMIN',
  FINANCE_MANAGER = 'FINANCE_MANAGER',
  FINANCE_EXECUTIVE = 'FINANCE_EXECUTIVE',
  VENDOR_VERIFICATION_ADMIN = 'VENDOR_VERIFICATION_ADMIN',
  PRODUCT_MODERATION_ADMIN = 'PRODUCT_MODERATION_ADMIN',
  DELIVERY_OPS_ADMIN = 'DELIVERY_OPS_ADMIN',
  DELIVERY_OPS_MANAGER = 'DELIVERY_OPS_MANAGER',
  DELIVERY_SUPPORT_EXECUTIVE = 'DELIVERY_SUPPORT_EXECUTIVE',
  RETURN_MANAGER = 'RETURN_MANAGER',
  WAREHOUSE_MANAGER = 'WAREHOUSE_MANAGER',
  WAREHOUSE_STAFF = 'WAREHOUSE_STAFF',
  ADVERTISEMENT_MANAGER = 'ADVERTISEMENT_MANAGER',
  SUPPORT_MANAGER = 'SUPPORT_MANAGER',
  SUPPORT_AGENT = 'SUPPORT_AGENT',
  CUSTOMER_SUPPORT = 'CUSTOMER_SUPPORT',
  SELLER_SUPPORT = 'SELLER_SUPPORT',
  MARKETING_ADMIN = 'MARKETING_ADMIN',
  VENDOR = 'VENDOR',
  DELIVERY_PARTNER = 'DELIVERY_PARTNER',
  CUSTOMER = 'CUSTOMER',
  BLOGGER = 'BLOGGER',
}

export enum Permission {
  USERS_READ = 'users.read',
  USERS_UPDATE = 'users.update',
  VENDORS_READ = 'vendors.read',
  VENDORS_APPROVE = 'vendors.approve',
  VENDORS_SUSPEND = 'vendors.suspend',
  PRODUCTS_APPROVE = 'products.approve',
  PRODUCTS_MODERATE = 'products.moderate',
  ORDERS_READ = 'orders.read',
  ORDERS_MANAGE = 'orders.manage',
  RETURNS_MANAGE = 'returns.manage',
  INSPECTIONS_MANAGE = 'inspections.manage',
  PAYMENTS_READ = 'payments.read',
  REFUNDS_APPROVE = 'refunds.approve',
  REFUNDS_EXECUTE = 'refunds.execute',
  WALLETS_READ = 'wallets.read',
  PAYOUTS_APPROVE = 'payouts.approve',
  DELIVERY_MANAGE = 'delivery.manage',
  SALARY_MANAGE = 'salary.manage',
  SUPPORT_MANAGE = 'support.manage',
  SUPPORT_ASSIGN = 'support.assign',
  MARKETING_MANAGE = 'marketing.manage',
  ADS_MANAGE = 'ads.manage',
  ADS_PRICING = 'ads.pricing',
  POLICIES_MANAGE = 'policies.manage',
  SETTINGS_UPDATE = 'settings.update',
  ANALYTICS_READ = 'analytics.read',
  AUDIT_READ = 'audit.read',
  MAKER_CHECKER_APPROVE = 'maker_checker.approve',

  // Support Management Granular Permissions
  SUPPORT_CUSTOMER_VIEW_PROFILE = 'support.customer.view_profile',
  SUPPORT_CUSTOMER_VIEW_CONTACT = 'support.customer.view_contact',
  SUPPORT_CUSTOMER_VIEW_ORDERS = 'support.customer.view_orders',
  SUPPORT_CUSTOMER_VIEW_ORDER_DETAILS = 'support.customer.view_order_details',
  SUPPORT_CUSTOMER_VIEW_PAYMENT = 'support.customer.view_payment',
  SUPPORT_CUSTOMER_VIEW_REFUND = 'support.customer.view_refund',
  SUPPORT_CUSTOMER_VIEW_RETURNS = 'support.customer.view_returns',
  SUPPORT_CUSTOMER_VIEW_REPLACEMENTS = 'support.customer.view_replacements',
  SUPPORT_CUSTOMER_VIEW_COMPLAINTS = 'support.customer.view_complaints',
  SUPPORT_CUSTOMER_REQUEST_REFUND = 'support.customer.request_refund',
  SUPPORT_CUSTOMER_REQUEST_REPLACEMENT = 'support.customer.request_replacement',
  SUPPORT_CUSTOMER_RESOLUTION_NOTES = 'support.customer.resolution_notes',

  SUPPORT_SELLER_VIEW_PROFILE = 'support.seller.view_profile',
  SUPPORT_SELLER_VIEW_KYC = 'support.seller.view_kyc',
  SUPPORT_SELLER_VIEW_PRODUCTS = 'support.seller.view_products',
  SUPPORT_SELLER_VIEW_ORDERS = 'support.seller.view_orders',
  SUPPORT_SELLER_VIEW_SETTLEMENTS = 'support.seller.view_settlements',
  SUPPORT_SELLER_VIEW_WALLET = 'support.seller.view_wallet',
  SUPPORT_SELLER_VIEW_COMMISSIONS = 'support.seller.view_commissions',
  SUPPORT_SELLER_VIEW_COMPLAINTS = 'support.seller.view_complaints',
  SUPPORT_SELLER_REQUEST_SETTLEMENT_INV = 'support.seller.request_settlement_investigation',
  SUPPORT_SELLER_REQUEST_PAYMENT_INV = 'support.seller.request_payment_investigation',

  SUPPORT_DELIVERY_VIEW_PROFILE = 'support.delivery.view_profile',
  SUPPORT_DELIVERY_VIEW_KYC = 'support.delivery.view_kyc',
  SUPPORT_DELIVERY_VIEW_DELIVERIES = 'support.delivery.view_deliveries',
  SUPPORT_DELIVERY_VIEW_EARNINGS = 'support.delivery.view_earnings',
  SUPPORT_DELIVERY_VIEW_WALLET = 'support.delivery.view_wallet',
  SUPPORT_DELIVERY_VIEW_PAYOUTS = 'support.delivery.view_payouts',
  SUPPORT_DELIVERY_VIEW_DISPUTES = 'support.delivery.view_disputes',
  SUPPORT_DELIVERY_REQUEST_PENALTY_REVIEW = 'support.delivery.request_penalty_review',
  SUPPORT_DELIVERY_REQUEST_PAYOUT_INV = 'support.delivery.request_payout_investigation',

  SUPPORT_TICKETS_VIEW_ASSIGNED = 'support.tickets.view_assigned',
  SUPPORT_TICKETS_VIEW_DEPARTMENT = 'support.tickets.view_department',
  SUPPORT_TICKETS_VIEW_TEAM = 'support.tickets.view_team',
  SUPPORT_TICKETS_CREATE = 'support.tickets.create',
  SUPPORT_TICKETS_REPLY = 'support.tickets.reply',
  SUPPORT_TICKETS_INTERNAL_NOTE = 'support.tickets.internal_note',
  SUPPORT_TICKETS_UPLOAD = 'support.tickets.upload',
  SUPPORT_TICKETS_ASSIGN = 'support.tickets.assign',
  SUPPORT_TICKETS_TRANSFER = 'support.tickets.transfer',
  SUPPORT_TICKETS_ESCALATE = 'support.tickets.escalate',
  SUPPORT_TICKETS_CLOSE = 'support.tickets.close',
  SUPPORT_TICKETS_REOPEN = 'support.tickets.reopen',
  SUPPORT_REPORTS_EXPORT = 'support.reports.export',
  SUPPORT_ANALYTICS_VIEW = 'support.analytics.view',
  SUPPORT_ADMIN_MANAGE = 'support.admin.manage',

  // Blogger Management Granular Permissions
  BLOG_ARTICLE_CREATE = 'blog.article.create',
  BLOG_ARTICLE_EDIT_OWN = 'blog.article.edit_own',
  BLOG_ARTICLE_EDIT_ASSIGNED = 'blog.article.edit_assigned',
  BLOG_ARTICLE_DELETE_OWN_DRAFT = 'blog.article.delete_own_draft',
  BLOG_ARTICLE_SUBMIT = 'blog.article.submit',
  BLOG_ARTICLE_VIEW_STATUS = 'blog.article.view_status',
  BLOG_MEDIA_UPLOAD = 'blog.media.upload',
  BLOG_ARTICLE_SEO = 'blog.article.seo',
  BLOG_ARTICLE_CANONICAL = 'blog.article.canonical',
  BLOG_ARTICLE_SCHEDULE_OWN = 'blog.article.schedule_own',
  BLOG_ARTICLE_PUBLISH = 'blog.article.publish',
  BLOG_ARTICLE_UNPUBLISH = 'blog.article.unpublish',
  BLOG_ARTICLE_ARCHIVE = 'blog.article.archive',
  BLOG_ARTICLE_SELF_APPROVE = 'blog.article.self_approve',

  BLOG_REVIEW_VIEW_SUBMISSIONS = 'blog.review.view_submissions',
  BLOG_REVIEW_COMMENT = 'blog.review.comment',
  BLOG_REVIEW_REQUEST_REVISIONS = 'blog.review.request_revisions',
  BLOG_REVIEW_APPROVE = 'blog.review.approve',
  BLOG_REVIEW_REJECT = 'blog.review.reject',
  BLOG_REVIEW_ASSIGN = 'blog.review.assign',
  BLOG_REVIEW_PUBLISH_APPROVED = 'blog.review.publish_approved',

  BLOG_CATEGORY_VIEW = 'blog.category.view',
  BLOG_CATEGORY_USE_ASSIGNED = 'blog.category.use_assigned',
  BLOG_CATEGORY_CREATE = 'blog.category.create',
  BLOG_CATEGORY_EDIT = 'blog.category.edit',
  BLOG_CATEGORY_ASSIGN = 'blog.category.assign',

  BLOG_ANALYTICS_OWN = 'blog.analytics.own',
  BLOG_ANALYTICS_TEAM = 'blog.analytics.team',
  BLOG_REPORTS_VIEW = 'blog.reports.view',
  BLOG_REPORTS_EXPORT = 'blog.reports.export',
  BLOG_ADMIN_MANAGE = 'blog.admin.manage',

  // Notification & Broadcast Management Permissions
  NOTIFICATIONS_BROADCAST_GLOBAL = 'notifications.broadcast.global',
  NOTIFICATIONS_BROADCAST_SCOPED = 'notifications.broadcast.scoped',
  NOTIFICATIONS_TEMPLATES_MANAGE = 'notifications.templates.manage',
  NOTIFICATIONS_SETTINGS_MANAGE = 'notifications.settings.manage',
  NOTIFICATIONS_ANALYTICS_READ = 'notifications.analytics.read',
  NOTIFICATIONS_AUDIT_READ = 'notifications.audit.read',
  NOTIFICATIONS_TARGET_SUPER_ADMIN = 'notifications.target.super_admin',
}

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, Permission[]> = {
  [UserRole.SUPER_ADMIN]: Object.values(Permission),
  [UserRole.STAFF_ADMIN]: [Permission.ORDERS_READ, Permission.SUPPORT_MANAGE],
  [UserRole.OPERATIONS_ADMIN]: [
    Permission.USERS_READ,
    Permission.VENDORS_READ,
    Permission.ORDERS_READ,
    Permission.ORDERS_MANAGE,
    Permission.RETURNS_MANAGE,
    Permission.DELIVERY_MANAGE,
    Permission.ANALYTICS_READ,
  ],
  [UserRole.FINANCE_ADMIN]: [
    Permission.PAYMENTS_READ,
    Permission.REFUNDS_APPROVE,
    Permission.REFUNDS_EXECUTE,
    Permission.WALLETS_READ,
    Permission.PAYOUTS_APPROVE,
    Permission.SALARY_MANAGE,
    Permission.ANALYTICS_READ,
  ],
  [UserRole.FINANCE_MANAGER]: [
    Permission.PAYMENTS_READ,
    Permission.REFUNDS_APPROVE,
    Permission.REFUNDS_EXECUTE,
    Permission.WALLETS_READ,
    Permission.PAYOUTS_APPROVE,
    Permission.SALARY_MANAGE,
    Permission.ANALYTICS_READ,
    Permission.AUDIT_READ,
  ],
  [UserRole.FINANCE_EXECUTIVE]: [
    Permission.PAYMENTS_READ,
    Permission.WALLETS_READ,
    Permission.ANALYTICS_READ,
  ],
  [UserRole.VENDOR_VERIFICATION_ADMIN]: [
    Permission.VENDORS_READ,
    Permission.VENDORS_APPROVE,
    Permission.VENDORS_SUSPEND,
  ],
  [UserRole.PRODUCT_MODERATION_ADMIN]: [Permission.PRODUCTS_APPROVE, Permission.PRODUCTS_MODERATE],
  [UserRole.DELIVERY_OPS_ADMIN]: [
    Permission.DELIVERY_MANAGE,
    Permission.ORDERS_READ,
    Permission.RETURNS_MANAGE,
    Permission.ANALYTICS_READ,
  ],
  [UserRole.DELIVERY_OPS_MANAGER]: [
    Permission.DELIVERY_MANAGE,
    Permission.SALARY_MANAGE,
    Permission.ORDERS_READ,
    Permission.RETURNS_MANAGE,
    Permission.ANALYTICS_READ,
  ],
  [UserRole.DELIVERY_SUPPORT_EXECUTIVE]: [
    Permission.DELIVERY_MANAGE,
    Permission.ORDERS_READ,
    Permission.SUPPORT_MANAGE,
  ],
  [UserRole.RETURN_MANAGER]: [
    Permission.ORDERS_READ,
    Permission.ORDERS_MANAGE,
    Permission.RETURNS_MANAGE,
    Permission.INSPECTIONS_MANAGE,
    Permission.REFUNDS_APPROVE,
  ],
  [UserRole.WAREHOUSE_MANAGER]: [
    Permission.ORDERS_READ,
    Permission.RETURNS_MANAGE,
    Permission.INSPECTIONS_MANAGE,
    Permission.DELIVERY_MANAGE,
  ],
  [UserRole.WAREHOUSE_STAFF]: [Permission.ORDERS_READ, Permission.INSPECTIONS_MANAGE],
  [UserRole.ADVERTISEMENT_MANAGER]: [
    Permission.ADS_MANAGE,
    Permission.ADS_PRICING,
    Permission.MARKETING_MANAGE,
    Permission.ANALYTICS_READ,
  ],
  [UserRole.SUPPORT_MANAGER]: [
    Permission.SUPPORT_MANAGE,
    Permission.SUPPORT_ASSIGN,
    Permission.ORDERS_READ,
    Permission.USERS_READ,
    Permission.RETURNS_MANAGE,
    Permission.REFUNDS_APPROVE,
    Permission.ANALYTICS_READ,
  ],
  [UserRole.SUPPORT_AGENT]: [
    Permission.SUPPORT_MANAGE,
    Permission.ORDERS_READ,
    Permission.USERS_READ,
  ],
  [UserRole.CUSTOMER_SUPPORT]: [
    Permission.SUPPORT_MANAGE,
    Permission.ORDERS_READ,
    Permission.USERS_READ,
    Permission.RETURNS_MANAGE,
  ],
  [UserRole.SELLER_SUPPORT]: [
    Permission.SUPPORT_MANAGE,
    Permission.VENDORS_READ,
    Permission.ORDERS_READ,
    Permission.WALLETS_READ,
  ],
  [UserRole.MARKETING_ADMIN]: [
    Permission.MARKETING_MANAGE,
    Permission.ADS_MANAGE,
    Permission.ANALYTICS_READ,
  ],
  [UserRole.VENDOR]: [],
  [UserRole.DELIVERY_PARTNER]: [],
  [UserRole.CUSTOMER]: [],
  [UserRole.BLOGGER]: [],
};

export enum VendorApplicationStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  DOCUMENTS_REQUIRED = 'DOCUMENTS_REQUIRED',
  RESUBMITTED = 'RESUBMITTED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  SUSPENDED = 'SUSPENDED',
}

export enum SellerOnboardingStatus {
  PENDING_REGISTRATION = 'PENDING_REGISTRATION',
  PENDING_EMAIL_VERIFICATION = 'PENDING_EMAIL_VERIFICATION',
  PENDING_MOBILE_VERIFICATION = 'PENDING_MOBILE_VERIFICATION',
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
  PENDING_BUSINESS_DETAILS = 'PENDING_BUSINESS_DETAILS',
  PENDING_DOCUMENTS = 'PENDING_DOCUMENTS',
  PENDING_BANK_VERIFICATION = 'PENDING_BANK_VERIFICATION',
  PENDING_ADMIN_APPROVAL = 'PENDING_ADMIN_APPROVAL',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  SUSPENDED = 'SUSPENDED',
}

export enum SellerBusinessType {
  INDIVIDUAL_PROPRIETORSHIP = 'Individual / Proprietorship',
  PARTNERSHIP = 'Partnership',
  LLP = 'LLP',
  PRIVATE_LIMITED = 'Private Limited Company',
  PUBLIC_LIMITED = 'Public Limited Company',
  OTHER = 'Other',
}

export enum SellerDocumentType {
  PAN_CARD = 'PAN_CARD',
  GST_CERTIFICATE = 'GST_CERTIFICATE',
  BUSINESS_REGISTRATION = 'BUSINESS_REGISTRATION',
  ADDRESS_PROOF = 'ADDRESS_PROOF',
  CANCELLED_CHEQUE = 'CANCELLED_CHEQUE',
  BANK_STATEMENT = 'BANK_STATEMENT',
  BRAND_AUTHORIZATION = 'BRAND_AUTHORIZATION',
  CATEGORY_LICENSE = 'CATEGORY_LICENSE',
}

export enum SellerDocumentStatus {
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
}

export const SELLER_AGREEMENT_VERSION = '2026.1';

export const SELLER_AGREEMENT_POLICIES = [
  'sellerTermsAndConditions',
  'privacyPolicy',
  'commissionAndMarketplaceFees',
  'returnAndRefundPolicy',
  'productAuthenticityDeclaration',
  'taxComplianceDeclaration',
  'prohibitedProductsPolicy',
] as const;

export enum DeliveryPartnerStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  DOCUMENTS_PENDING = 'DOCUMENTS_PENDING',
  UNDER_REVIEW = 'UNDER_REVIEW',
  VERIFICATION_PENDING = 'VERIFICATION_PENDING',
  VERIFICATION_FAILED = 'VERIFICATION_FAILED',
  DOCUMENTS_REQUIRED = 'DOCUMENTS_REQUIRED',
  RESUBMISSION_REQUIRED = 'RESUBMISSION_REQUIRED',
  APPROVED = 'APPROVED',
  TRAINING_PENDING = 'TRAINING_PENDING',
  TRAINING_COMPLETED = 'TRAINING_COMPLETED',
  ACTIVE = 'ACTIVE',
  REJECTED = 'REJECTED',
  SUSPENDED = 'SUSPENDED',
  DEACTIVATED = 'DEACTIVATED',
}

export enum DeliveryRejectionCategory {
  DOCUMENT_VERIFICATION_FAILED = 'DOCUMENT_VERIFICATION_FAILED',
  IDENTITY_VERIFICATION_FAILED = 'IDENTITY_VERIFICATION_FAILED',
  INVALID_INFORMATION = 'INVALID_INFORMATION',
  VEHICLE_VERIFICATION_FAILED = 'VEHICLE_VERIFICATION_FAILED',
  ELIGIBILITY_CRITERIA_NOT_MET = 'ELIGIBILITY_CRITERIA_NOT_MET',
  FRAUDULENT_INFORMATION = 'FRAUDULENT_INFORMATION',
  OTHER = 'OTHER',
}

export const DELIVERY_REJECTION_CATEGORY_LABELS: Record<DeliveryRejectionCategory, string> = {
  [DeliveryRejectionCategory.DOCUMENT_VERIFICATION_FAILED]: 'Document Verification Failed',
  [DeliveryRejectionCategory.IDENTITY_VERIFICATION_FAILED]: 'Identity Verification Failed',
  [DeliveryRejectionCategory.INVALID_INFORMATION]: 'Invalid Information',
  [DeliveryRejectionCategory.VEHICLE_VERIFICATION_FAILED]: 'Vehicle Verification Failed',
  [DeliveryRejectionCategory.ELIGIBILITY_CRITERIA_NOT_MET]: 'Eligibility Criteria Not Met',
  [DeliveryRejectionCategory.FRAUDULENT_INFORMATION]: 'Fraudulent Information',
  [DeliveryRejectionCategory.OTHER]: 'Other',
};

export enum DeliveryDepositRefundStatus {
  NOT_ELIGIBLE = 'NOT_ELIGIBLE',
  REFUND_PENDING = 'REFUND_PENDING',
  REFUND_PROCESSING = 'REFUND_PROCESSING',
  REFUND_COMPLETED = 'REFUND_COMPLETED',
  REFUND_FAILED = 'REFUND_FAILED',
  MANUAL_REFUND_REQUIRED = 'MANUAL_REFUND_REQUIRED',
}

export enum DeliveryStatus {
  CREATED = 'CREATED',
  SEARCHING_PARTNER = 'SEARCHING_PARTNER',
  ASSIGNMENT_OFFERED = 'ASSIGNMENT_OFFERED',
  OFFERED = 'OFFERED',
  ASSIGNED = 'ASSIGNED',
  ACCEPTED = 'ACCEPTED',
  ARRIVING_AT_PICKUP = 'ARRIVING_AT_PICKUP',
  REACHED_PICKUP = 'REACHED_PICKUP',
  PICKED_UP = 'PICKED_UP',
  IN_TRANSIT = 'IN_TRANSIT',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  REACHED_CUSTOMER = 'REACHED_CUSTOMER',
  DELIVERY_VERIFICATION_PENDING = 'DELIVERY_VERIFICATION_PENDING',
  DELIVERED = 'DELIVERED',
  FAILED = 'FAILED',
  DELIVERY_FAILED = 'DELIVERY_FAILED',
  RESCHEDULED = 'RESCHEDULED',
  RETURN_TO_ORIGIN = 'RETURN_TO_ORIGIN',
  RETURN_TO_VENDOR = 'RETURN_TO_VENDOR',
  RETURNED_TO_SELLER = 'RETURNED_TO_SELLER',
  RETURN_PICKUP_ASSIGNED = 'RETURN_PICKUP_ASSIGNED',
  RETURN_PICKED_UP = 'RETURN_PICKED_UP',
  RETURN_IN_TRANSIT = 'RETURN_IN_TRANSIT',
  RETURN_DELIVERED = 'RETURN_DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum SuborderStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  PLACED = 'PLACED',
  ACCEPTED = 'ACCEPTED',
  PROCESSING = 'PROCESSING',
  READY_FOR_PICKUP = 'READY_FOR_PICKUP',
  DISPATCHED = 'DISPATCHED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
  RETURN_REQUESTED = 'RETURN_REQUESTED',
  RETURNED = 'RETURNED',
  REFUNDED = 'REFUNDED',
}

export enum PaymentMethod {
  ESEWA = 'ESEWA',
  KHALTI = 'KHALTI',
  FONEPAY = 'FONEPAY',
  RAZORPAY = 'RAZORPAY',
  CASHFREE = 'CASHFREE',
  PAYU = 'PAYU',
  UPI = 'UPI',
  CREDIT_CARD = 'CREDIT_CARD',
  DEBIT_CARD = 'DEBIT_CARD',
  NET_BANKING = 'NET_BANKING',
  WALLET = 'WALLET',
  GIFT_CARD = 'GIFT_CARD',
  COD = 'COD',
}

export enum PaymentStatus {
  PENDING = 'PENDING',
  INITIATED = 'INITIATED',
  PROCESSING = 'PROCESSING',
  PAID = 'PAID',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
  REFUND_PENDING = 'REFUND_PENDING',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  REFUNDED = 'REFUNDED',
}

export enum AuthPortal {
  CUSTOMER = 'CUSTOMER',
  SELLER = 'SELLER',
  DELIVERY = 'DELIVERY',
  STAFF_ADMIN = 'STAFF_ADMIN',
  SUPER_ADMIN = 'SUPER_ADMIN',
  CUSTOMER_SUPPORT = 'CUSTOMER_SUPPORT',
  SELLER_SUPPORT = 'SELLER_SUPPORT',
  DELIVERY_SUPPORT = 'DELIVERY_SUPPORT',
  BLOGGER = 'BLOGGER',
}

export enum SupportDepartmentCode {
  CUSTOMER_SUPPORT = 'CUSTOMER_SUPPORT',
  SELLER_SUPPORT = 'SELLER_SUPPORT',
  DELIVERY_SUPPORT = 'DELIVERY_SUPPORT',
}

export enum SupportStaffRole {
  SUPPORT_AGENT = 'SUPPORT_AGENT',
  SENIOR_SUPPORT_AGENT = 'SENIOR_SUPPORT_AGENT',
  SUPPORT_TEAM_LEADER = 'SUPPORT_TEAM_LEADER',
  SUPPORT_MANAGER = 'SUPPORT_MANAGER',
}

export enum TicketAccessScope {
  ASSIGNED_ONLY = 'ASSIGNED_ONLY',
  TEAM = 'TEAM',
  DEPARTMENT = 'DEPARTMENT',
}

export enum BloggerRoleType {
  BLOGGER = 'BLOGGER',
  SENIOR_BLOGGER = 'SENIOR_BLOGGER',
  CONTENT_EDITOR = 'CONTENT_EDITOR',
  BLOG_MANAGER = 'BLOG_MANAGER',
}

export const SUPPORT_PORTAL_ROLES: UserRole[] = [
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
  UserRole.CUSTOMER_SUPPORT,
  UserRole.SELLER_SUPPORT,
  UserRole.DELIVERY_SUPPORT_EXECUTIVE,
];

export const BLOGGER_PORTAL_ROLES: UserRole[] = [UserRole.BLOGGER];

export const STAFF_ADMIN_ROLES: UserRole[] = [
  UserRole.STAFF_ADMIN,
  UserRole.OPERATIONS_ADMIN,
  UserRole.FINANCE_ADMIN,
  UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_EXECUTIVE,
  UserRole.VENDOR_VERIFICATION_ADMIN,
  UserRole.PRODUCT_MODERATION_ADMIN,
  UserRole.DELIVERY_OPS_ADMIN,
  UserRole.DELIVERY_OPS_MANAGER,
  UserRole.RETURN_MANAGER,
  UserRole.WAREHOUSE_MANAGER,
  UserRole.WAREHOUSE_STAFF,
  UserRole.ADVERTISEMENT_MANAGER,
  UserRole.MARKETING_ADMIN,
];

export const SUPPORT_ROLE_DEFAULT_PERMISSIONS: Record<SupportStaffRole, Permission[]> = {
  [SupportStaffRole.SUPPORT_AGENT]: [
    Permission.SUPPORT_TICKETS_VIEW_ASSIGNED,
    Permission.SUPPORT_TICKETS_CREATE,
    Permission.SUPPORT_TICKETS_REPLY,
    Permission.SUPPORT_TICKETS_INTERNAL_NOTE,
    Permission.SUPPORT_TICKETS_UPLOAD,
  ],
  [SupportStaffRole.SENIOR_SUPPORT_AGENT]: [
    Permission.SUPPORT_TICKETS_VIEW_ASSIGNED,
    Permission.SUPPORT_TICKETS_VIEW_TEAM,
    Permission.SUPPORT_TICKETS_CREATE,
    Permission.SUPPORT_TICKETS_REPLY,
    Permission.SUPPORT_TICKETS_INTERNAL_NOTE,
    Permission.SUPPORT_TICKETS_UPLOAD,
    Permission.SUPPORT_TICKETS_ESCALATE,
    Permission.SUPPORT_TICKETS_CLOSE,
    Permission.SUPPORT_TICKETS_REOPEN,
    Permission.SUPPORT_ANALYTICS_VIEW,
  ],
  [SupportStaffRole.SUPPORT_TEAM_LEADER]: [
    Permission.SUPPORT_TICKETS_VIEW_ASSIGNED,
    Permission.SUPPORT_TICKETS_VIEW_TEAM,
    Permission.SUPPORT_TICKETS_VIEW_DEPARTMENT,
    Permission.SUPPORT_TICKETS_CREATE,
    Permission.SUPPORT_TICKETS_REPLY,
    Permission.SUPPORT_TICKETS_INTERNAL_NOTE,
    Permission.SUPPORT_TICKETS_UPLOAD,
    Permission.SUPPORT_TICKETS_ASSIGN,
    Permission.SUPPORT_TICKETS_TRANSFER,
    Permission.SUPPORT_TICKETS_ESCALATE,
    Permission.SUPPORT_TICKETS_CLOSE,
    Permission.SUPPORT_TICKETS_REOPEN,
    Permission.SUPPORT_ANALYTICS_VIEW,
  ],
  [SupportStaffRole.SUPPORT_MANAGER]: [
    Permission.SUPPORT_TICKETS_VIEW_ASSIGNED,
    Permission.SUPPORT_TICKETS_VIEW_TEAM,
    Permission.SUPPORT_TICKETS_VIEW_DEPARTMENT,
    Permission.SUPPORT_TICKETS_CREATE,
    Permission.SUPPORT_TICKETS_REPLY,
    Permission.SUPPORT_TICKETS_INTERNAL_NOTE,
    Permission.SUPPORT_TICKETS_UPLOAD,
    Permission.SUPPORT_TICKETS_ASSIGN,
    Permission.SUPPORT_TICKETS_TRANSFER,
    Permission.SUPPORT_TICKETS_ESCALATE,
    Permission.SUPPORT_TICKETS_CLOSE,
    Permission.SUPPORT_TICKETS_REOPEN,
    Permission.SUPPORT_ANALYTICS_VIEW,
    Permission.SUPPORT_REPORTS_EXPORT,
  ],
};

export const SUPPORT_DEPARTMENT_DEFAULT_PERMISSIONS: Record<SupportDepartmentCode, Permission[]> = {
  [SupportDepartmentCode.CUSTOMER_SUPPORT]: [
    Permission.SUPPORT_CUSTOMER_VIEW_PROFILE,
    Permission.SUPPORT_CUSTOMER_VIEW_CONTACT,
    Permission.SUPPORT_CUSTOMER_VIEW_ORDERS,
    Permission.SUPPORT_CUSTOMER_VIEW_ORDER_DETAILS,
    Permission.SUPPORT_CUSTOMER_VIEW_PAYMENT,
    Permission.SUPPORT_CUSTOMER_VIEW_REFUND,
    Permission.SUPPORT_CUSTOMER_VIEW_RETURNS,
    Permission.SUPPORT_CUSTOMER_VIEW_REPLACEMENTS,
    Permission.SUPPORT_CUSTOMER_VIEW_COMPLAINTS,
    Permission.SUPPORT_CUSTOMER_REQUEST_REFUND,
    Permission.SUPPORT_CUSTOMER_REQUEST_REPLACEMENT,
    Permission.SUPPORT_CUSTOMER_RESOLUTION_NOTES,
  ],
  [SupportDepartmentCode.SELLER_SUPPORT]: [
    Permission.SUPPORT_SELLER_VIEW_PROFILE,
    Permission.SUPPORT_SELLER_VIEW_KYC,
    Permission.SUPPORT_SELLER_VIEW_PRODUCTS,
    Permission.SUPPORT_SELLER_VIEW_ORDERS,
    Permission.SUPPORT_SELLER_VIEW_SETTLEMENTS,
    Permission.SUPPORT_SELLER_VIEW_WALLET,
    Permission.SUPPORT_SELLER_VIEW_COMMISSIONS,
    Permission.SUPPORT_SELLER_VIEW_COMPLAINTS,
    Permission.SUPPORT_SELLER_REQUEST_SETTLEMENT_INV,
    Permission.SUPPORT_SELLER_REQUEST_PAYMENT_INV,
  ],
  [SupportDepartmentCode.DELIVERY_SUPPORT]: [
    Permission.SUPPORT_DELIVERY_VIEW_PROFILE,
    Permission.SUPPORT_DELIVERY_VIEW_KYC,
    Permission.SUPPORT_DELIVERY_VIEW_DELIVERIES,
    Permission.SUPPORT_DELIVERY_VIEW_EARNINGS,
    Permission.SUPPORT_DELIVERY_VIEW_WALLET,
    Permission.SUPPORT_DELIVERY_VIEW_PAYOUTS,
    Permission.SUPPORT_DELIVERY_VIEW_DISPUTES,
    Permission.SUPPORT_DELIVERY_REQUEST_PENALTY_REVIEW,
    Permission.SUPPORT_DELIVERY_REQUEST_PAYOUT_INV,
  ],
};

export const BLOGGER_ROLE_DEFAULT_PERMISSIONS: Record<BloggerRoleType, Permission[]> = {
  [BloggerRoleType.BLOGGER]: [
    Permission.BLOG_ARTICLE_CREATE,
    Permission.BLOG_ARTICLE_EDIT_OWN,
    Permission.BLOG_ARTICLE_DELETE_OWN_DRAFT,
    Permission.BLOG_ARTICLE_SUBMIT,
    Permission.BLOG_ARTICLE_VIEW_STATUS,
    Permission.BLOG_MEDIA_UPLOAD,
    Permission.BLOG_ARTICLE_SEO,
    Permission.BLOG_CATEGORY_VIEW,
    Permission.BLOG_CATEGORY_USE_ASSIGNED,
    Permission.BLOG_ANALYTICS_OWN,
  ],
  [BloggerRoleType.SENIOR_BLOGGER]: [
    Permission.BLOG_ARTICLE_CREATE,
    Permission.BLOG_ARTICLE_EDIT_OWN,
    Permission.BLOG_ARTICLE_EDIT_ASSIGNED,
    Permission.BLOG_ARTICLE_DELETE_OWN_DRAFT,
    Permission.BLOG_ARTICLE_SUBMIT,
    Permission.BLOG_ARTICLE_VIEW_STATUS,
    Permission.BLOG_MEDIA_UPLOAD,
    Permission.BLOG_ARTICLE_SEO,
    Permission.BLOG_REVIEW_VIEW_SUBMISSIONS,
    Permission.BLOG_REVIEW_COMMENT,
    Permission.BLOG_CATEGORY_VIEW,
    Permission.BLOG_CATEGORY_USE_ASSIGNED,
    Permission.BLOG_ANALYTICS_OWN,
    Permission.BLOG_ANALYTICS_TEAM,
  ],
  [BloggerRoleType.CONTENT_EDITOR]: [
    Permission.BLOG_ARTICLE_EDIT_ASSIGNED,
    Permission.BLOG_ARTICLE_VIEW_STATUS,
    Permission.BLOG_MEDIA_UPLOAD,
    Permission.BLOG_ARTICLE_SEO,
    Permission.BLOG_ARTICLE_CANONICAL,
    Permission.BLOG_REVIEW_VIEW_SUBMISSIONS,
    Permission.BLOG_REVIEW_COMMENT,
    Permission.BLOG_REVIEW_REQUEST_REVISIONS,
    Permission.BLOG_REVIEW_APPROVE,
    Permission.BLOG_REVIEW_REJECT,
    Permission.BLOG_REVIEW_ASSIGN,
    Permission.BLOG_CATEGORY_VIEW,
    Permission.BLOG_CATEGORY_USE_ASSIGNED,
    Permission.BLOG_ANALYTICS_TEAM,
  ],
  [BloggerRoleType.BLOG_MANAGER]: [
    Permission.BLOG_ARTICLE_CREATE,
    Permission.BLOG_ARTICLE_EDIT_OWN,
    Permission.BLOG_ARTICLE_EDIT_ASSIGNED,
    Permission.BLOG_ARTICLE_SUBMIT,
    Permission.BLOG_ARTICLE_VIEW_STATUS,
    Permission.BLOG_MEDIA_UPLOAD,
    Permission.BLOG_ARTICLE_SEO,
    Permission.BLOG_ARTICLE_CANONICAL,
    Permission.BLOG_ARTICLE_SCHEDULE_OWN,
    Permission.BLOG_ARTICLE_PUBLISH,
    Permission.BLOG_ARTICLE_UNPUBLISH,
    Permission.BLOG_ARTICLE_ARCHIVE,
    Permission.BLOG_REVIEW_VIEW_SUBMISSIONS,
    Permission.BLOG_REVIEW_COMMENT,
    Permission.BLOG_REVIEW_REQUEST_REVISIONS,
    Permission.BLOG_REVIEW_APPROVE,
    Permission.BLOG_REVIEW_REJECT,
    Permission.BLOG_REVIEW_ASSIGN,
    Permission.BLOG_REVIEW_PUBLISH_APPROVED,
    Permission.BLOG_CATEGORY_VIEW,
    Permission.BLOG_CATEGORY_USE_ASSIGNED,
    Permission.BLOG_CATEGORY_CREATE,
    Permission.BLOG_CATEGORY_EDIT,
    Permission.BLOG_CATEGORY_ASSIGN,
    Permission.BLOG_ANALYTICS_OWN,
    Permission.BLOG_ANALYTICS_TEAM,
    Permission.BLOG_REPORTS_VIEW,
    Permission.BLOG_REPORTS_EXPORT,
  ],
};

export function isStaffAdminRole(role?: string | null): boolean {
  if (!role) return false;
  return STAFF_ADMIN_ROLES.includes(role as UserRole);
}

export function isSupportPortalRole(role?: string | null): boolean {
  if (!role) return false;
  return SUPPORT_PORTAL_ROLES.includes(role as UserRole);
}

export function isBloggerRole(role?: string | null): boolean {
  return role === UserRole.BLOGGER;
}

export function isAnyAdminRole(role?: string | null): boolean {
  if (!role) return false;
  return role === UserRole.SUPER_ADMIN || isStaffAdminRole(role);
}

export function normalizeSupportDepartmentCode(dept?: string | null): string | undefined {
  if (!dept) return undefined;
  const upper = dept.trim().toUpperCase();
  if (!upper) return undefined;
  if (upper === 'VENDOR_SUPPORT') return SupportDepartmentCode.CUSTOMER_SUPPORT;
  return upper;
}

export function resolveDefaultDepartmentForSupportRole(role?: string | null): string | undefined {
  if (role === UserRole.CUSTOMER_SUPPORT) return SupportDepartmentCode.CUSTOMER_SUPPORT;
  if (role === UserRole.SELLER_SUPPORT) return SupportDepartmentCode.SELLER_SUPPORT;
  if (role === UserRole.DELIVERY_SUPPORT_EXECUTIVE) return SupportDepartmentCode.DELIVERY_SUPPORT;
  return undefined;
}

export function isRoleAllowedForPortal(
  role: string,
  portal: AuthPortal,
  supportDepartment?: string | null,
): boolean {
  const normalizedDept =
    normalizeSupportDepartmentCode(supportDepartment) ??
    resolveDefaultDepartmentForSupportRole(role);
  switch (portal) {
    case AuthPortal.CUSTOMER:
      return role === UserRole.CUSTOMER;
    case AuthPortal.SELLER:
      return role === UserRole.VENDOR;
    case AuthPortal.DELIVERY:
      return role === UserRole.DELIVERY_PARTNER;
    case AuthPortal.STAFF_ADMIN:
      return isStaffAdminRole(role);
    case AuthPortal.SUPER_ADMIN:
      return role === UserRole.SUPER_ADMIN;
    case AuthPortal.CUSTOMER_SUPPORT:
      return isSupportPortalRole(role) && normalizedDept === SupportDepartmentCode.CUSTOMER_SUPPORT;
    case AuthPortal.SELLER_SUPPORT:
      return isSupportPortalRole(role) && normalizedDept === SupportDepartmentCode.SELLER_SUPPORT;
    case AuthPortal.DELIVERY_SUPPORT:
      return isSupportPortalRole(role) && normalizedDept === SupportDepartmentCode.DELIVERY_SUPPORT;
    case AuthPortal.BLOGGER:
      return role === UserRole.BLOGGER;
    default:
      return false;
  }
}

export function getRoleDisplayName(role?: string | null, supportDepartment?: string | null): string {
  if (role === UserRole.CUSTOMER) return 'Customer';
  if (role === UserRole.VENDOR) return 'Seller';
  if (role === UserRole.DELIVERY_PARTNER) return 'Delivery Partner';
  if (role === UserRole.SUPER_ADMIN) return 'Super Admin';
  if (role === UserRole.BLOGGER) return 'Blogger';
  if (isSupportPortalRole(role)) {
    const dept =
      normalizeSupportDepartmentCode(supportDepartment) ??
      resolveDefaultDepartmentForSupportRole(role);
    if (dept === SupportDepartmentCode.SELLER_SUPPORT) return 'Seller Support';
    if (dept === SupportDepartmentCode.DELIVERY_SUPPORT) return 'Delivery Partner Support';
    if (dept === SupportDepartmentCode.CUSTOMER_SUPPORT) return 'Customer Support';
    return 'Support Staff';
  }
  if (isStaffAdminRole(role)) return 'Staff Admin';
  return 'User';
}

export function buildPortalAccessDeniedMessage(
  role: string,
  attemptedPortal: AuthPortal,
  supportDepartment?: string | null,
): string {
  if (attemptedPortal === AuthPortal.STAFF_ADMIN || attemptedPortal === AuthPortal.SUPER_ADMIN) {
    if (role === UserRole.SUPER_ADMIN && attemptedPortal === AuthPortal.STAFF_ADMIN) {
      return 'This account is registered as a Super Admin. Please use the Super Admin Login.';
    }
    if (isStaffAdminRole(role) && attemptedPortal === AuthPortal.SUPER_ADMIN) {
      return 'This account is registered as a Staff Admin. Please use the Staff Admin Login.';
    }
    if (isSupportPortalRole(role) || role === UserRole.BLOGGER) {
      const label = getRoleDisplayName(role, supportDepartment);
      return `You are not authorized to access the Admin Panel. This account belongs to ${label}.`;
    }
    return 'You are not authorized to access the Admin Panel.';
  }

  const roleLabel = getRoleDisplayName(role, supportDepartment);
  if (isSupportPortalRole(role)) {
    return `This account belongs to ${roleLabel}. Please use the ${roleLabel} Login.`;
  }
  return `This account is registered as a ${roleLabel}. Please use the ${roleLabel} Login.`;
}

export enum DeliveryVehicleCategory {
  BICYCLE = 'BICYCLE',
  ELECTRIC_BICYCLE = 'ELECTRIC_BICYCLE',
  ELECTRIC_SCOOTER = 'ELECTRIC_SCOOTER',
  PETROL_SCOOTER = 'PETROL_SCOOTER',
  MOTORCYCLE = 'MOTORCYCLE',
  THREE_WHEELER = 'THREE_WHEELER',
  FOUR_WHEELER = 'FOUR_WHEELER',
  OTHER = 'OTHER',
}

export const LEGACY_VEHICLE_CATEGORY_ALIASES = ['SCOOTER', 'VAN'] as const;

export const ALL_DELIVERY_VEHICLE_CATEGORIES = [
  ...Object.values(DeliveryVehicleCategory),
  ...LEGACY_VEHICLE_CATEGORY_ALIASES,
] as const;

export enum DeliveryDutyStatus {
  OFFLINE = 'OFFLINE',
  ONLINE = 'ONLINE',
  BUSY = 'BUSY',
  ON_BREAK = 'ON_BREAK',
  ORDER_ASSIGNED = 'ORDER_ASSIGNED',
  DELIVERING = 'DELIVERING',
  SUSPENDED = 'SUSPENDED',
}

export enum SecurityDepositStatus {
  NOT_REQUIRED = 'NOT_REQUIRED',
  PENDING = 'PENDING',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
  REFUND_PENDING = 'REFUND_PENDING',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  REFUNDED = 'REFUNDED',
  UNDER_DISPUTE = 'UNDER_DISPUTE',
}

export const DELIVERY_AGREEMENT_VERSION = '2026.1';

export const DELIVERY_AGREEMENT_POLICIES = [
  'deliveryPartnerAgreement',
  'paymentAndEarningsPolicy',
  'securityDepositPolicy',
  'codPolicy',
  'cancellationPolicy',
  'penaltyAndDisputePolicy',
  'returnAndReplacementPolicy',
  'privacyPolicy',
] as const;

export interface VehicleCapabilitiesSpec {
  category: string;
  label: string;
  requiresLicenseAndRc: boolean;
  requiresFuelType: boolean;
  defaultMaxDistanceKm: number;
  defaultMaxWeightKg: number;
  defaultMaxConcurrentOrders: number;
  eligibleForBulkOrders: boolean;
  eligibleForHeavyPackages: boolean;
}

export const DELIVERY_VEHICLE_CAPABILITIES: Record<string, VehicleCapabilitiesSpec> = {
  BICYCLE: {
    category: 'BICYCLE',
    label: 'Bicycle',
    requiresLicenseAndRc: false,
    requiresFuelType: false,
    defaultMaxDistanceKm: 4,
    defaultMaxWeightKg: 8,
    defaultMaxConcurrentOrders: 2,
    eligibleForBulkOrders: false,
    eligibleForHeavyPackages: false,
  },
  ELECTRIC_BICYCLE: {
    category: 'ELECTRIC_BICYCLE',
    label: 'Electric Bicycle',
    requiresLicenseAndRc: false,
    requiresFuelType: false,
    defaultMaxDistanceKm: 7,
    defaultMaxWeightKg: 12,
    defaultMaxConcurrentOrders: 2,
    eligibleForBulkOrders: false,
    eligibleForHeavyPackages: false,
  },
  ELECTRIC_SCOOTER: {
    category: 'ELECTRIC_SCOOTER',
    label: 'Electric Scooter',
    requiresLicenseAndRc: true,
    requiresFuelType: false,
    defaultMaxDistanceKm: 15,
    defaultMaxWeightKg: 20,
    defaultMaxConcurrentOrders: 3,
    eligibleForBulkOrders: false,
    eligibleForHeavyPackages: false,
  },
  PETROL_SCOOTER: {
    category: 'PETROL_SCOOTER',
    label: 'Petrol Scooter',
    requiresLicenseAndRc: true,
    requiresFuelType: true,
    defaultMaxDistanceKm: 18,
    defaultMaxWeightKg: 22,
    defaultMaxConcurrentOrders: 3,
    eligibleForBulkOrders: false,
    eligibleForHeavyPackages: false,
  },
  SCOOTER: {
    category: 'SCOOTER',
    label: 'Scooter',
    requiresLicenseAndRc: true,
    requiresFuelType: true,
    defaultMaxDistanceKm: 18,
    defaultMaxWeightKg: 22,
    defaultMaxConcurrentOrders: 3,
    eligibleForBulkOrders: false,
    eligibleForHeavyPackages: false,
  },
  MOTORCYCLE: {
    category: 'MOTORCYCLE',
    label: 'Motorcycle',
    requiresLicenseAndRc: true,
    requiresFuelType: true,
    defaultMaxDistanceKm: 25,
    defaultMaxWeightKg: 25,
    defaultMaxConcurrentOrders: 3,
    eligibleForBulkOrders: false,
    eligibleForHeavyPackages: false,
  },
  THREE_WHEELER: {
    category: 'THREE_WHEELER',
    label: 'Three-Wheeler',
    requiresLicenseAndRc: true,
    requiresFuelType: true,
    defaultMaxDistanceKm: 35,
    defaultMaxWeightKg: 150,
    defaultMaxConcurrentOrders: 5,
    eligibleForBulkOrders: true,
    eligibleForHeavyPackages: true,
  },
  FOUR_WHEELER: {
    category: 'FOUR_WHEELER',
    label: 'Four-Wheeler',
    requiresLicenseAndRc: true,
    requiresFuelType: true,
    defaultMaxDistanceKm: 60,
    defaultMaxWeightKg: 450,
    defaultMaxConcurrentOrders: 8,
    eligibleForBulkOrders: true,
    eligibleForHeavyPackages: true,
  },
  VAN: {
    category: 'VAN',
    label: 'Four-Wheeler / Van',
    requiresLicenseAndRc: true,
    requiresFuelType: true,
    defaultMaxDistanceKm: 60,
    defaultMaxWeightKg: 450,
    defaultMaxConcurrentOrders: 8,
    eligibleForBulkOrders: true,
    eligibleForHeavyPackages: true,
  },
  OTHER: {
    category: 'OTHER',
    label: 'Other Approved Vehicle',
    requiresLicenseAndRc: false,
    requiresFuelType: false,
    defaultMaxDistanceKm: 12,
    defaultMaxWeightKg: 20,
    defaultMaxConcurrentOrders: 2,
    eligibleForBulkOrders: false,
    eligibleForHeavyPackages: false,
  },
};

export function getVehicleCapabilities(vehicleType?: string | null): VehicleCapabilitiesSpec {
  const key = (vehicleType || 'MOTORCYCLE').toUpperCase().trim();
  return DELIVERY_VEHICLE_CAPABILITIES[key] ?? DELIVERY_VEHICLE_CAPABILITIES.MOTORCYCLE;
}
