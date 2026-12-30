export type DeliveryVehicleCategory =
  | 'BICYCLE'
  | 'ELECTRIC_BICYCLE'
  | 'ELECTRIC_SCOOTER'
  | 'PETROL_SCOOTER'
  | 'MOTORCYCLE'
  | 'THREE_WHEELER'
  | 'FOUR_WHEELER'
  | 'OTHER_APPROVED';

export type DeliveryDutyStatus =
  | 'OFFLINE'
  | 'ONLINE'
  | 'BUSY'
  | 'ON_BREAK'
  | 'ORDER_ASSIGNED'
  | 'DELIVERING'
  | 'SUSPENDED';

export type SecurityDepositStatus =
  | 'NOT_REQUIRED'
  | 'PENDING'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'REFUND_PENDING'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED'
  | 'UNDER_DISPUTE';

export type KycDocStatus =
  | 'NOT_SUBMITTED'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'RESUBMISSION_REQUIRED'
  | 'EXPIRED';

export interface VehicleCategoryOption {
  category: DeliveryVehicleCategory;
  label: string;
  subtitle: string;
  maxWeightKg: number;
  maxDistanceKm: number;
  requiresMotorizedDocs: boolean;
  requiresCommercialPermit?: boolean;
}

export const VEHICLE_CATEGORY_OPTIONS: VehicleCategoryOption[] = [
  {
    category: 'BICYCLE',
    label: 'Bicycle',
    subtitle: 'Short local runs · Zero fuel cost',
    maxWeightKg: 8,
    maxDistanceKm: 4,
    requiresMotorizedDocs: false,
  },
  {
    category: 'ELECTRIC_BICYCLE',
    label: 'Electric Bicycle',
    subtitle: 'Eco neighbourhood express deliveries',
    maxWeightKg: 12,
    maxDistanceKm: 7,
    requiresMotorizedDocs: false,
  },
  {
    category: 'ELECTRIC_SCOOTER',
    label: 'Electric Scooter',
    subtitle: 'Fast urban multi-order delivery',
    maxWeightKg: 20,
    maxDistanceKm: 15,
    requiresMotorizedDocs: true,
  },
  {
    category: 'PETROL_SCOOTER',
    label: 'Petrol Scooter',
    subtitle: 'Citywide orders & medium parcels',
    maxWeightKg: 25,
    maxDistanceKm: 20,
    requiresMotorizedDocs: true,
  },
  {
    category: 'MOTORCYCLE',
    label: 'Motorcycle',
    subtitle: 'High-speed & long-distance routes',
    maxWeightKg: 30,
    maxDistanceKm: 30,
    requiresMotorizedDocs: true,
  },
  {
    category: 'THREE_WHEELER',
    label: 'Three-Wheeler',
    subtitle: 'Bulk cartons & appliance pickups',
    maxWeightKg: 180,
    maxDistanceKm: 35,
    requiresMotorizedDocs: true,
    requiresCommercialPermit: true,
  },
  {
    category: 'FOUR_WHEELER',
    label: 'Four-Wheeler',
    subtitle: 'Heavy furniture, bulk & hub transfers',
    maxWeightKg: 500,
    maxDistanceKm: 60,
    requiresMotorizedDocs: true,
    requiresCommercialPermit: true,
  },
  {
    category: 'OTHER_APPROVED',
    label: 'Other Approved Vehicle',
    subtitle: 'Assigned zone special carrier',
    maxWeightKg: 40,
    maxDistanceKm: 20,
    requiresMotorizedDocs: false,
  },
];

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  mobile?: string;
  role: 'DELIVERY_PARTNER';
  deliveryPartnerId?: string | null;
  isEmailVerified?: boolean;
  isMobileVerified?: boolean;
  profileImageUrl?: string | null;
  status?: string;
  hasPasswordConfigured?: boolean;
}

export interface PartnerDeletionEligibility {
  eligible: boolean;
  blockers: string[];
  isOnline: boolean;
  activeJobsCount: number;
  unsettledCodCount: number;
  unsettledCodAmount: number;
  pendingWithdrawalsCount: number;
  walletUnpaidAmount: number;
  heldDepositAmount: number;
  inFlightRefundsCount: number;
  hasPasswordConfigured?: boolean;
  requiresPassword?: boolean;
}

export interface DeliveryDeleteAccountPayload {
  confirmationText: string;
  currentPassword?: string;
  reason?: string;
}

export interface DeliveryDeleteAccountResponse {
  deleted: boolean;
  userId: string;
  deletedAt: string;
  message: string;
}

export interface AuthSessionResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
  requiresMobileVerification?: boolean;
  requiresEmailVerification?: boolean;
  otpDispatch?: {
    channel: string;
    sent: boolean;
    expiresInSeconds?: number;
  };
}

export interface DeliveryZone {
  _id: string;
  name: string;
  code: string;
  city: string;
  province?: string;
  centerLat?: number;
  centerLng?: number;
  radiusKm?: number;
  surgeMultiplier?: number;
}

export interface PolicyDocument {
  _id: string;
  policyType: string;
  title: string;
  version: string;
  summary?: string;
  contentHtml?: string;
  contentText?: string;
  effectiveAt?: string;
}

export interface KycDocumentRecord {
  docType: string;
  cloudinaryPublicId?: string;
  signedUrl?: string;
  originalFileName?: string;
  status: KycDocStatus;
  rejectionReason?: string;
  uploadedAt?: string;
}

export interface DeliveryApplication {
  _id?: string;
  status?: string;
  currentStep?: number;
  rejectionReason?: string;
  remarks?: string;
  personalInfo?: {
    fullName?: string;
    mobile?: string;
    email?: string;
    dateOfBirth?: string;
    gender?: string;
    profilePhotoUrl?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
  };
  locationInfo?: {
    residentialAddress?: string;
    city?: string;
    state?: string;
    pinCode?: string;
    preferredZoneId?: string;
    preferredZoneName?: string;
  };
  vehicleInfo?: {
    category?: DeliveryVehicleCategory;
    registrationNumber?: string;
    model?: string;
    brand?: string;
    fuelType?: string;
    capacityKg?: number;
    bicycleType?: string;
    ownershipConfirmed?: boolean;
  };
  identityInfo?: {
    aadhaarOrNationalId?: string;
    panNumber?: string;
  };
  bankInfo?: {
    accountHolderName?: string;
    bankName?: string;
    maskedAccountNumber?: string;
    ifscCode?: string;
    verificationStatus?: string;
  };
  documents?: KycDocumentRecord[];
  acceptedPolicies?: {
    policyType: string;
    version: string;
    acceptedAt?: string;
  }[];
  updatedAt?: string;
}

export interface DeliveryPartnerProfile {
  application: DeliveryApplication | null;
  partner: {
    _id?: string;
    partnerCode?: string;
    status?: string;
    fullName?: string;
    mobile?: string;
    email?: string;
    profilePhotoUrl?: string;
    vehicleCategory?: DeliveryVehicleCategory;
    vehicleNumber?: string;
    vehicleModel?: string;
    kycStatus?: KycDocStatus | string;
    onboardingStatus?: string;
    rejectionCategory?: string | null;
    rejectionCategoryLabel?: string | null;
    rejectionReason?: string | null;
    rejectedAt?: string | null;
    dutyStatus?: DeliveryDutyStatus;
    isOnline?: boolean;
    assignedZone?: string;
    assignedZoneName?: string;
    rating?: number;
    securityDepositStatus?: SecurityDepositStatus;
    lastHeartbeatAt?: string;
    lastLat?: number;
    lastLng?: number;
    notificationPreferences?: {
      orderOffers?: boolean;
      earningsUpdates?: boolean;
      depositAlerts?: boolean;
      promotions?: boolean;
      soundEnabled?: boolean;
    };
  } | null;
  rejectionDetails?: {
    rejected?: boolean;
    rejectionCategory?: string | null;
    rejectionCategoryLabel?: string | null;
    rejectionReason?: string | null;
    rejectedAt?: string | null;
  } | null;
  depositRefundSummary?: {
    hasVerifiedDeposit?: boolean;
    verifiedPaidAmount?: string | number;
    refundableAmount?: string | number;
    originalGateway?: string | null;
    originalPaymentTxId?: string | null;
    latestRefund?: DepositRefundRequest | null;
  } | null;
  stats?: {
    completedDeliveries?: number;
    acceptanceRatePct?: number;
    onTimeRatePct?: number;
  };
}

export interface DepositLedgerEntry {
  id: string;
  txType: string;
  amount: number;
  balanceAfter: number;
  reason?: string;
  policyBasis?: string;
  evidenceUrl?: string;
  paymentRef?: string;
  createdAt: string;
}

export interface DepositRefundRequest {
  id: string;
  refundCode?: string | null;
  status: string;
  requestedAmount: number;
  deductedAmount?: number;
  deductionAmount?: number;
  approvedAmount?: number;
  refundReference?: string | null;
  gatewayRefundRef?: string | null;
  manualPaymentMethod?: string | null;
  refundGateway?: string | null;
  failureReason?: string | null;
  reason?: string;
  adminNotes?: string;
  createdAt: string;
  initiatedAt?: string | null;
  refundedAt?: string | null;
  processedAt?: string;
}

export interface SecurityDepositOverview {
  account?: Record<string, unknown> | null;
  config?: {
    vehicleCategory?: string;
    depositRequired?: boolean;
    requiredAmount?: number;
    currency?: string;
    dueDaysAfterApproval?: number;
  } | null;
  requiredAmount: number;
  paidAmount: number;
  verifiedPaidAmount?: string | number;
  pendingAmount: number;
  deductedAmount: number;
  refundedAmount: number;
  currentHeldBalance: number;
  status: SecurityDepositStatus;
  originalPaymentGateway?: string | null;
  originalPaymentTxId?: string | null;
  originalPaymentStatus?: string | null;
  dueDate?: string | null;
  refundEligible: boolean;
  eligibilityDetails?: {
    hasActiveOrders?: boolean;
    unresolvedCodAmount?: number;
    openDisputesCount?: number;
    unreturnedAssetsCount?: number;
    reasons?: string[];
  };
  latestRejection?: {
    id: string;
    rejectionCategory: string;
    rejectionReason: string;
    rejectedAt: string;
  } | null;
  isBlockingActiveDuty: boolean;
  bannerAlert?: string | null;
  ledgerEntries: DepositLedgerEntry[];
  refundRequests: DepositRefundRequest[];
}

export interface InitiateDepositResponse {
  paymentRef: string;
  amount: number;
  currency: string;
  provider: string;
  redirectUrl?: string;
  formFields?: Record<string, string>;
  checkoutOptions?: Record<string, unknown>;
}

export interface DeliveryJobItem {
  productId?: string;
  title: string;
  quantity: number;
  sku?: string;
  imageUrl?: string;
  unitPrice?: number;
}

export interface DeliveryJob {
  _id: string;
  deliveryNumber?: string;
  suborderId: string;
  orderId: string;
  masterOrderNumber?: string;
  jobType: 'FORWARD' | 'REVERSE';
  taskKind?: 'FORWARD_DELIVERY' | 'RETURN_PICKUP' | 'REPLACEMENT_SWAP' | 'REPLACEMENT_EXCHANGE';
  status: string;
  pickupLat?: number;
  pickupLng?: number;
  pickupAddress: string;
  pickupContactName?: string;
  pickupContactPhone?: string;
  sellerName?: string;
  sellerPhone?: string;
  dropLat?: number;
  dropLng?: number;
  dropAddress: string;
  customerName?: string;
  customerPhone?: string;
  items?: DeliveryJobItem[];
  packageWeightKg?: number;
  codAmountToCollect?: number;
  codCollectedAmount?: number;
  codCollectionMethod?: 'CASH' | 'UPI' | 'QR' | null;
  payoutAmount?: number;
  estimatedEarning?: number;
  distanceKm?: number;
  estimatedDurationMin?: number;
  routePolyline?: string;
  batchId?: string;
  offerExpiresAt?: string;
  assignedAt?: string;
  pickedUpAt?: string;
  deliveredAt?: string;
  oldItemCollected?: boolean;
  oldItemProofUrl?: string;
  pickupProofUrl?: string;
  deliveryProofUrl?: string;
  pickupOtp?: string | null;
  pickupOtpVerifiedBySeller?: boolean;
  arrivedAtPickupAt?: string;
  packingDurationMin?: number;
  packingReadyAt?: string;
  preparationStatus?: 'PACKING' | 'READY_FOR_PICKUP' | 'DELAYED' | 'HANDED_OVER' | string;
  packingDelayReason?: string | null;
  partnerEstimatedArrivalAt?: string;
  partnerTravelMinutes?: number;
  waitingAtSellerStartedAt?: string;
  waitingAtSellerMinutes?: number;
  assignmentDeadlineAt?: string;
  handoverStatus?: string | null;
  customerConfirmedAt?: string | null;
  customerConfirmationMethod?: string | null;
  selectionScore?: number | null;
  otpRequired?: boolean;
  failureReason?: string;
  statusHistory?: {
    status?: string;
    timestamp?: string;
    from?: string | null;
    to?: string;
    at?: string;
    note?: string;
  }[];
}

export interface DeliveryBatch {
  _id: string;
  batchCode?: string;
  status: string;
  totalStops?: number;
  totalDistanceKm?: number;
  estimatedDurationMin?: number;
  routePolyline?: string;
  stops?: {
    stopIndex: number;
    deliveryId: string;
    type: 'PICKUP' | 'DROP';
    lat?: number;
    lng?: number;
    address: string;
    contactName?: string;
    status: string;
  }[];
}

export interface PerformanceMetrics {
  partnerCode?: string;
  acceptanceRatePct: number;
  customerRating: number;
  completedDeliveriesCount: number;
  failedDeliveriesCount: number;
  onTimeDeliveriesCount: number;
  onTimeRatePct: number;
  avgDeliveryMinutes: number;
  totalOnlineMinutesToday: number;
}

export interface EarningsSummary {
  currency: string;
  todayEarnings: number;
  todayDeliveries: number;
  weekEarnings: number;
  weekDeliveries: number;
  monthEarnings: number;
  monthDeliveries: number;
  totalEarnings: number;
  availableBalance: number;
  pendingEarnings: number;
  paidBalance: number;
  bonusEarnings: number;
  completedDeliveries: number;
  codOutstanding: number;
  codPendingCount: number;
  upcomingPayoutDate?: string | null;
}

export interface EarningRecord {
  id: string;
  suborderId?: string;
  masterOrderNumber?: string;
  earningType?: string;
  baseFee: number;
  distanceBonus?: number;
  nightBonus?: number;
  weekendBonus?: number;
  waitingAllowance?: number;
  incentiveBonus?: number;
  codHandlingBonus?: number;
  netAmount: number;
  status: string;
  createdAt: string;
}

export interface WalletOverview {
  balance: number;
  pendingBalance: number;
  totalWithdrawn: number;
  currency: string;
  codHeldAmount?: number;
  minimumWithdrawalAmount?: number;
}

export interface WalletTransaction {
  id: string;
  entryType: string;
  amount: number;
  balanceAfter?: number;
  referenceId?: string;
  description?: string;
  createdAt: string;
}

export interface PayoutRecord {
  id: string;
  amount: number;
  currency: string;
  status: string;
  referenceCode?: string;
  bankLast4?: string;
  requestedAt: string;
  processedAt?: string;
  rejectionReason?: string;
}

export interface CodLedgerItem {
  suborderId: string;
  masterOrderNumber?: string;
  expectedAmount: number;
  collectedAmount?: number;
  status: string;
  collectedAt?: string;
  settledAt?: string;
  depositReference?: string;
}

export interface CodSummaryResponse {
  summary: {
    pendingCashInHand: number;
    pendingCount: number;
    settledTotal: number;
    settledCount: number;
  };
  items: CodLedgerItem[];
  meta?: { total: number; page: number; limit: number; totalPages?: number };
}

export interface IncentiveCampaign {
  id: string;
  title: string;
  description?: string;
  targetDeliveries: number;
  completedDeliveries: number;
  rewardAmount: number;
  status: string;
  startsAt?: string;
  endsAt?: string;
}

export interface CompensationRule {
  id: string;
  name?: string;
  vehicleCategory?: string;
  zone?: string;
  basePayPerDelivery: number;
  perKmRate: number;
  nightShiftBonus?: number;
  nightShiftMultiplier?: number;
  weekendBonus?: number;
  fixedSalaryModel?: string;
  fixedSalaryAmount?: number;
  waitingAllowancePerMin?: number;
  codHandlingBonus?: number;
}

export interface NotificationItem {
  _id: string;
  title: string;
  body?: string;
  message?: string;
  description?: string;
  category: string;
  notificationType?: string;
  priority?: string;
  isRead: boolean;
  deepLink?: string | null;
  actionUrl?: string | null;
  recipientRole?: string | null;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  createdAt: string;
  metadata?: Record<string, unknown>;
  data?: Record<string, unknown>;
}

export interface NotificationPreferenceView {
  userId?: string;
  role?: string;
  categoryPreferences?: Record<string, boolean>;
  channelPreferences?: Record<string, boolean>;
  marketingConsent?: { emailPromotions?: boolean; smsPromotions?: boolean };
  pushEnabled?: boolean;
  inAppEnabled?: boolean;
  emailEnabled?: boolean;
  smsEnabled?: boolean;
  promotionalEnabled?: boolean;
  orderUpdates?: boolean;
  deliveryUpdates?: boolean;
  paymentUpdates?: boolean;
  supportUpdates?: boolean;
  accountSecurity?: boolean;
}

export interface SupportTicketMessage {
  _id?: string;
  senderRole: string;
  senderName?: string;
  body: string;
  attachments?: string[];
  createdAt: string;
}

export interface SupportTicket {
  _id: string;
  ticketNumber?: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  relatedOrderId?: string;
  createdAt: string;
  updatedAt: string;
  messages?: SupportTicketMessage[];
  csatRating?: number;
}

export interface SupportKbArticle {
  _id: string;
  title: string;
  category?: string;
  summary?: string;
  content?: string;
}
