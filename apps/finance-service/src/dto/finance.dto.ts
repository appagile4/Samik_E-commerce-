import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaymentMethod } from '@app/common';
import { DomainEventName } from '@app/event-contracts';

export class InternalDeliveryEventDto {
  @IsString()
  @IsNotEmpty()
  eventId!: string;

  @IsIn([DomainEventName.DELIVERY_COMPLETED, DomainEventName.DELIVERY_FAILED])
  eventName!: DomainEventName;

  @IsObject()
  payload!: Record<string, unknown>;
}

export class InitiatePaymentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  orderId!: string;

  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  provider!: PaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class VerifyPaymentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  paymentId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  providerRef!: string;

  @ApiPropertyOptional()
  @IsOptional()
  payload?: Record<string, unknown>;
}

export class RetryPaymentDto {
  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  provider!: PaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class ApproveRefundDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  paymentId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  suborderId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  returnRequestId?: string;

  @ApiProperty()
  @IsNumber()
  @Min(1)
  amount!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class UpsertCommissionDto {
  @ApiProperty({
    enum: [
      'GLOBAL',
      'CATEGORY',
      'SUBCATEGORY',
      'BRAND',
      'VENDOR',
      'PRODUCT',
      'ORDER_VALUE',
      'SUBSCRIPTION',
    ],
  })
  @IsEnum([
    'GLOBAL',
    'CATEGORY',
    'SUBCATEGORY',
    'BRAND',
    'VENDOR',
    'PRODUCT',
    'ORDER_VALUE',
    'SUBSCRIPTION',
  ])
  scopeType!:
    | 'GLOBAL'
    | 'CATEGORY'
    | 'SUBCATEGORY'
    | 'BRAND'
    | 'VENDOR'
    | 'PRODUCT'
    | 'ORDER_VALUE'
    | 'SUBSCRIPTION';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scopeId?: string;

  @ApiProperty({ enum: ['PERCENTAGE', 'FIXED'] })
  @IsEnum(['PERCENTAGE', 'FIXED'])
  commissionType!: 'PERCENTAGE' | 'FIXED';

  @ApiProperty({ example: 10 })
  @IsNumber()
  @Min(0)
  rateValue!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  minOrderValue?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxOrderValue?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subscriptionPlan?: string;
}

export class DistanceSlabDto {
  @ApiProperty({ example: 0 })
  @IsNumber()
  @Min(0)
  minKm!: number;

  @ApiProperty({ example: 2 })
  @IsNumber()
  @Min(0)
  maxKm!: number;

  @ApiProperty({ example: 15 })
  @IsNumber()
  @Min(0)
  perKmRate!: number;

  @ApiProperty({ example: 20 })
  @IsNumber()
  @Min(0)
  flatBonus!: number;
}

export class UpsertFareRuleDto {
  @ApiProperty({ example: 'Kathmandu Valley Standard Fare 2026' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 40 })
  @IsNumber()
  @Min(0)
  baseEarning!: number;

  @ApiProperty({ example: 50 })
  @IsNumber()
  @Min(0)
  minGuaranteedEarning!: number;

  @ApiProperty({ example: 10 })
  @IsNumber()
  @Min(0)
  pickupAllowance!: number;

  @ApiProperty({ example: 15 })
  @IsNumber()
  @Min(0)
  completionIncentive!: number;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  waitingPerMinRate?: number;

  @ApiPropertyOptional({ example: 20 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  multiOrderBonus?: number;

  @ApiProperty({ example: '06:00' })
  @IsString()
  dayStartTime!: string;

  @ApiProperty({ example: '21:00' })
  @IsString()
  dayEndTime!: string;

  @ApiProperty({ example: '21:00' })
  @IsString()
  nightStartTime!: string;

  @ApiProperty({ example: '06:00' })
  @IsString()
  nightEndTime!: string;

  @ApiProperty({ example: 35 })
  @IsNumber()
  @Min(0)
  nightBonus!: number;

  @ApiProperty({ example: 1.25 })
  @IsNumber()
  @Min(1)
  nightMultiplier!: number;

  @ApiPropertyOptional({ example: 25 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  weekendBonus?: number;

  @ApiPropertyOptional({ example: 50 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  holidayBonus?: number;

  @ApiPropertyOptional({ example: 20 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  peakHourBonus?: number;

  @ApiProperty({ type: [DistanceSlabDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DistanceSlabDto)
  distanceSlabs!: DistanceSlabDto[];
}

export class CalculateDeliveryEarningDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  partnerId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  deliveryId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  suborderId!: string;

  @ApiProperty({ example: 6.5 })
  @IsNumber()
  @Min(0)
  distanceKm!: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  waitingMinutes?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isMultiOrder?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPeakHour?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isHoliday?: boolean;
}

export class RequestWithdrawalDto {
  @ApiProperty({ example: 1500 })
  @IsNumber()
  @Min(100)
  amount!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class UpsertGatewayConfigDto {
  @ApiProperty({ example: 'RAZORPAY' })
  @IsString()
  @IsNotEmpty()
  provider!: string;

  @ApiProperty({ example: 'Razorpay UPI / Cards / NetBanking' })
  @IsString()
  @IsNotEmpty()
  displayName!: string;

  @ApiProperty({ default: true })
  @IsBoolean()
  isEnabled!: boolean;

  @ApiProperty({ enum: ['SANDBOX', 'LIVE'], default: 'SANDBOX' })
  @IsEnum(['SANDBOX', 'LIVE'])
  mode!: 'SANDBOX' | 'LIVE';

  @ApiProperty({ isArray: true })
  @IsArray()
  @IsString({ each: true })
  supportedMethods!: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  minOrderAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxOrderAmount?: number;
}

export class UpsertMarketplaceChargeDto {
  @ApiProperty({
    enum: [
      'FIXED_ORDER_FEE',
      'COLLECTION_FEE',
      'LOGISTICS_FEE',
      'SELLER_SUBSCRIPTION',
      'WAREHOUSE_FEE',
      'OTHER',
    ],
  })
  @IsEnum([
    'FIXED_ORDER_FEE',
    'COLLECTION_FEE',
    'LOGISTICS_FEE',
    'SELLER_SUBSCRIPTION',
    'WAREHOUSE_FEE',
    'OTHER',
  ])
  chargeType!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ enum: ['PERCENTAGE', 'FIXED'], default: 'FIXED' })
  @IsEnum(['PERCENTAGE', 'FIXED'])
  calcMode!: 'PERCENTAGE' | 'FIXED';

  @ApiProperty()
  @IsNumber()
  @Min(0)
  value!: number;

  @ApiPropertyOptional({ default: 'GLOBAL' })
  @IsOptional()
  @IsString()
  scopeType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scopeId?: string;
}

export class RecordCodCollectionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  suborderId!: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  collectedAmount!: number;

  @ApiProperty({ enum: ['CASH', 'UPI', 'PARTIAL'], default: 'CASH' })
  @IsEnum(['CASH', 'UPI', 'PARTIAL'])
  collectionMethod!: 'CASH' | 'UPI' | 'PARTIAL';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  depositReference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  depositProofUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  disputeNote?: string;
}

export class UpsertCompensationRuleDto {
  @ApiProperty({ example: 'Kathmandu Hybrid Delivery Plan' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    enum: [
      'PER_DELIVERY',
      'DISTANCE_BASED',
      'BASE_PLUS_DISTANCE',
      'FIXED_DAILY',
      'FIXED_WEEKLY',
      'FIXED_MONTHLY',
      'HYBRID',
    ],
  })
  @IsEnum([
    'PER_DELIVERY',
    'DISTANCE_BASED',
    'BASE_PLUS_DISTANCE',
    'FIXED_DAILY',
    'FIXED_WEEKLY',
    'FIXED_MONTHLY',
    'HYBRID',
  ])
  modelType!: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  baseAmount?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  perDeliveryAmount?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  perKmRate?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  fixedDailyPay?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  fixedWeeklyPay?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  fixedMonthlyPay?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  waitingPerMinRate?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  peakHourAllowance?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  attendanceBonus?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  nightBonus?: number;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  nightMultiplier?: number;

  @ApiPropertyOptional({ default: '21:00' })
  @IsOptional()
  @IsString()
  nightStartTime?: string;

  @ApiPropertyOptional({ default: '06:00' })
  @IsOptional()
  @IsString()
  nightEndTime?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  weekendBonus?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  loadingAllowance?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  priorityBonus?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  codHandlingBonus?: number;

  @ApiPropertyOptional({ default: 2 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  baseDistanceKm?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minGuaranteedAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxEarningCap?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  zone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vehicleType?: string;

  @ApiPropertyOptional({
    enum: ['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'CUSTOM'],
    default: 'WEEKLY',
  })
  @IsOptional()
  @IsEnum(['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'CUSTOM'])
  payoutSchedule?: string;
}

export class CreateIncentiveCampaignDto {
  @ApiProperty({ example: 'Weekly 50-Delivery Sprint' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    enum: ['WEEKLY', 'MONTHLY', 'JOINING', 'REFERRAL', 'STREAK', 'PEAK_TIME', 'WEEKEND'],
  })
  @IsEnum(['WEEKLY', 'MONTHLY', 'JOINING', 'REFERRAL', 'STREAK', 'PEAK_TIME', 'WEEKEND'])
  incentiveType!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  targetDeliveries!: number;

  @ApiProperty()
  @IsNumber()
  @Min(1)
  bonusAmount!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  eligibleZone?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  targetHours?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxBonusCap?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minQualityRating?: number;

  @ApiPropertyOptional({ default: 5 })
  @IsOptional()
  @IsInt()
  @Min(0)
  maxFailuresAllowed?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  exclusionRulesNote?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  startDate!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  endDate!: string;
}

export class UpsertAdPricingDto {
  @ApiProperty({ example: 'Default Marketplace Ad Rate Card 2026' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  campaignCreateFee?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  creativeReviewFee?: number;

  @ApiPropertyOptional({ default: 500 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  homepageSlotDailyFee?: number;

  @ApiPropertyOptional({ default: 250 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  categorySlotDailyFee?: number;

  @ApiPropertyOptional({ default: 300 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  featuredListingFee?: number;

  @ApiPropertyOptional({ default: 2 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minCpcBid?: number;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minCpmBid?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  locationSurchargePct?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  festivalSurchargePct?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  urgentApprovalFee?: number;

  @ApiPropertyOptional({ default: 13 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  taxRatePct?: number;
}

export class CreateAdCampaignDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    enum: [
      'SPONSORED_PRODUCT',
      'SPONSORED_SEARCH',
      'CATEGORY_BANNER',
      'HOMEPAGE_BANNER',
      'PROMO_BANNER',
      'BRAND_STORE',
      'KEYWORD',
      'FEATURED',
      'FESTIVAL',
    ],
  })
  @IsEnum([
    'SPONSORED_PRODUCT',
    'SPONSORED_SEARCH',
    'CATEGORY_BANNER',
    'HOMEPAGE_BANNER',
    'PROMO_BANNER',
    'BRAND_STORE',
    'KEYWORD',
    'FEATURED',
    'FESTIVAL',
  ])
  adType!: string;

  @ApiProperty({ enum: ['CPC', 'CPM', 'FIXED_SLOT', 'FEATURED'] })
  @IsEnum(['CPC', 'CPM', 'FIXED_SLOT', 'FEATURED'])
  billingModel!: string;

  @ApiPropertyOptional({ enum: ['PREPAID', 'POSTPAID'], default: 'PREPAID' })
  @IsOptional()
  @IsEnum(['PREPAID', 'POSTPAID'])
  billingMode?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  placement!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetKeywords?: string[];

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetLocations?: string[];

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  productIds?: string[];

  @ApiProperty()
  @IsNumber()
  @Min(10)
  dailyBudget!: number;

  @ApiProperty()
  @IsNumber()
  @Min(10)
  totalBudget!: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  bidAmount!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  startDate!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  endDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  urgentApproval?: boolean;
}

export class CreatePolicyVersionDto {
  @ApiProperty({
    enum: [
      'CUSTOMER_TERMS',
      'SELLER_AGREEMENT',
      'DELIVERY_PARTNER_AGREEMENT',
      'DELIVERY_EARNINGS_POLICY',
      'DELIVERY_INCENTIVE_POLICY',
      'DELIVERY_COD_POLICY',
      'RETURNS_REFUNDS_POLICY',
      'REPLACEMENT_EXCHANGE_POLICY',
      'PAYMENT_POLICY',
      'ADVERTISEMENT_TERMS',
      'ADVERTISEMENT_BILLING_POLICY',
      'PRIVACY_POLICY',
      'CANCELLATION_POLICY',
      'PROHIBITED_PRODUCTS_POLICY',
      'DISPUTE_RESOLUTION_POLICY',
    ],
  })
  @IsEnum([
    'CUSTOMER_TERMS',
    'SELLER_AGREEMENT',
    'DELIVERY_PARTNER_AGREEMENT',
    'DELIVERY_EARNINGS_POLICY',
    'DELIVERY_INCENTIVE_POLICY',
    'DELIVERY_COD_POLICY',
    'RETURNS_REFUNDS_POLICY',
    'REPLACEMENT_EXCHANGE_POLICY',
    'PAYMENT_POLICY',
    'ADVERTISEMENT_TERMS',
    'ADVERTISEMENT_BILLING_POLICY',
    'PRIVACY_POLICY',
    'CANCELLATION_POLICY',
    'PROHIBITED_PRODUCTS_POLICY',
    'DISPUTE_RESOLUTION_POLICY',
  ])
  policyType!: string;

  @ApiProperty({ example: '2026.2' })
  @IsString()
  @IsNotEmpty()
  version!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  summary?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  contentMarkdown!: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  targetRoles?: string[];

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  effectiveDate!: string;
}

export class CompletePendingRefundDto {
  @ApiProperty({ description: 'Transaction number of the money sent back to the customer' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3, { message: 'Enter the transaction reference of the refund you sent.' })
  @MaxLength(128)
  refundReference!: string;
}
