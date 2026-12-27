import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { NEPAL_DEFAULTS, PaymentMethod, SuborderStatus } from '@app/common';
import { IsInternationalPhone } from '@app/validation';

export class CheckoutAddressDto {
  @ApiProperty({ example: 'Aarav Shrestha' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiProperty({ example: '+9779801234567' })
  @IsInternationalPhone()
  phone!: string;

  @ApiPropertyOptional({ enum: NEPAL_DEFAULTS.PROVINCES })
  @IsOptional()
  @IsEnum(NEPAL_DEFAULTS.PROVINCES)
  province?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  district?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  municipality?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(35)
  wardNumber?: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  street!: string;

  @ApiPropertyOptional({ example: '44600' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9\s-]{4,10}$/, {
    message: 'pinCode must be 4 to 10 characters (e.g. 44600 or 110001)',
  })
  pinCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  houseNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  landmark?: string;

  @ApiPropertyOptional({ example: 27.705 })
  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ example: 85.324 })
  @IsOptional()
  @IsLongitude()
  longitude?: number;

  @ApiPropertyOptional({ enum: ['HOME', 'WORK', 'OFFICE', 'OTHER'] })
  @IsOptional()
  @IsEnum(['HOME', 'WORK', 'OFFICE', 'OTHER'])
  addressType?: 'HOME' | 'WORK' | 'OFFICE' | 'OTHER';

  @ApiPropertyOptional({ enum: ['HOME', 'WORK', 'OFFICE', 'OTHER'] })
  @IsOptional()
  @IsEnum(['HOME', 'WORK', 'OFFICE', 'OTHER'])
  label?: 'HOME' | 'WORK' | 'OFFICE' | 'OTHER';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deliveryInstructions?: string;
}

export class PlaceOrderDto {
  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiProperty({ type: CheckoutAddressDto })
  @ValidateNested()
  @Type(() => CheckoutAddressDto)
  shippingAddress!: CheckoutAddressDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  couponCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class UpdateSuborderStatusDto {
  @ApiProperty({ enum: SuborderStatus })
  @IsEnum(SuborderStatus)
  status!: SuborderStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CancelOrderDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  suborderId?: string;
}

export class CreateReturnRequestDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  suborderId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  orderItemId?: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidenceUrls?: string[];

  @ApiProperty({ enum: ['WALLET', 'ORIGINAL_METHOD'], default: 'ORIGINAL_METHOD' })
  @IsEnum(['WALLET', 'ORIGINAL_METHOD'])
  refundPreference!: 'WALLET' | 'ORIGINAL_METHOD';

  @ApiPropertyOptional({ enum: ['REFUND', 'REPLACEMENT', 'EXCHANGE'], default: 'REFUND' })
  @IsOptional()
  @IsEnum(['REFUND', 'REPLACEMENT', 'EXCHANGE'])
  resolutionType?: 'REFUND' | 'REPLACEMENT' | 'EXCHANGE';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetVariantId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pickupSlot?: string;

  @ApiPropertyOptional()
  @IsOptional()
  pickupAddressJson?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  requestedAmount?: number;
}

export class ReviewReturnRequestDto {
  @ApiProperty({
    enum: [
      'APPROVED',
      'REJECTED',
      'PICKUP_SCHEDULED',
      'DISPUTED',
      'RECEIVED_AT_WAREHOUSE',
      'REFUNDED',
    ],
  })
  @IsEnum([
    'APPROVED',
    'REJECTED',
    'PICKUP_SCHEDULED',
    'DISPUTED',
    'RECEIVED_AT_WAREHOUSE',
    'REFUNDED',
  ])
  decision!:
    | 'APPROVED'
    | 'REJECTED'
    | 'PICKUP_SCHEDULED'
    | 'DISPUTED'
    | 'RECEIVED_AT_WAREHOUSE'
    | 'REFUNDED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  approvedAmount?: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reviewNote!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pickupSlot?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  disputeReason?: string;
}

export class RecordReturnInspectionDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  sku!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  serialOrImei?: string;

  @ApiProperty({ example: 'GOOD' })
  @IsString()
  @IsNotEmpty()
  productCondition!: string;

  @ApiProperty({ default: true })
  accessoriesPresent!: boolean;

  @ApiProperty({ example: 'INTACT' })
  @IsString()
  @IsNotEmpty()
  packagingCondition!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  missingItems?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  damageDetails?: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  photoUrls?: string[];

  @ApiProperty({
    enum: [
      'ACCEPTED',
      'DAMAGED',
      'WRONG_ITEM',
      'MISSING_ACCESSORIES',
      'NOT_MATCHING_ORDER',
      'NEEDS_MANUAL_REVIEW',
    ],
  })
  @IsEnum([
    'ACCEPTED',
    'DAMAGED',
    'WRONG_ITEM',
    'MISSING_ACCESSORIES',
    'NOT_MATCHING_ORDER',
    'NEEDS_MANUAL_REVIEW',
  ])
  result!:
    | 'ACCEPTED'
    | 'DAMAGED'
    | 'WRONG_ITEM'
    | 'MISSING_ACCESSORIES'
    | 'NOT_MATCHING_ORDER'
    | 'NEEDS_MANUAL_REVIEW';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpsertReturnPolicyDto {
  @ApiProperty({ enum: ['GLOBAL', 'CATEGORY', 'SELLER', 'PRODUCT'] })
  @IsEnum(['GLOBAL', 'CATEGORY', 'SELLER', 'PRODUCT'])
  scopeType!: 'GLOBAL' | 'CATEGORY' | 'SELLER' | 'PRODUCT';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scopeId?: string;

  @ApiProperty({ default: 7, minimum: 1, maximum: 365 })
  @IsInt({ message: 'Return window must be a whole number between 1 and 365 days.' })
  @Min(1, { message: 'Return window must be at least 1 day.' })
  @Max(365, { message: 'Return window cannot exceed 365 days.' })
  returnWindowDays!: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  isReturnable?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  replacementAllowed?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  exchangeAllowed?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  evidenceRequired?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  restockingFeePct?: number;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedReasons?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  exclusionsNote?: string;
}

export class CreateReplacementExchangeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  returnRequestId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  suborderId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  orderItemId?: string;

  @ApiProperty({ enum: ['REPLACEMENT', 'EXCHANGE'] })
  @IsEnum(['REPLACEMENT', 'EXCHANGE'])
  requestType!: 'REPLACEMENT' | 'EXCHANGE';

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  originalVariantId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  targetVariantId!: string;

  @ApiProperty({ default: 1 })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class ReviewReplacementExchangeDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED', 'DISPATCHED', 'COMPLETED'] })
  @IsEnum(['APPROVED', 'REJECTED', 'DISPATCHED', 'COMPLETED'])
  decision!: 'APPROVED' | 'REJECTED' | 'DISPATCHED' | 'COMPLETED';

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reviewNote!: string;
}
