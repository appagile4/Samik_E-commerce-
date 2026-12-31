import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '@app/common';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

/**
 * Price, tax, seller and store are looked up on the server. The optional fields are only accepted
 * because released versions of the apps still send them; their values are ignored.
 */
export class AddCartItemDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  variantId!: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  quantity!: number;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  vendorId?: unknown;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  storeId?: unknown;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  categoryId?: unknown;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  productTitle?: unknown;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  variantLabel?: unknown;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  sku?: unknown;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  unitMrp?: unknown;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  unitSellingPrice?: unknown;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  taxRatePct?: unknown;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  storeLat?: unknown;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  storeLng?: unknown;
}

export class CheckoutQuoteDto {
  @ApiProperty({ example: 27.705 })
  @IsLatitude()
  customerLat!: number;

  @ApiProperty({ example: 85.324 })
  @IsLongitude()
  customerLng!: number;

  @ApiPropertyOptional({ example: 'Kathmandu' })
  @IsOptional()
  @IsString()
  deliveryZone?: string;

  @ApiPropertyOptional({ example: 'NEPALFEST10' })
  @IsOptional()
  @IsString()
  couponCode?: string;

  @ApiPropertyOptional({ enum: PaymentMethod, default: PaymentMethod.COD })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;
}

export class CreateCouponDto {
  @ApiProperty({ example: 'DASHAI500' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ enum: ['PERCENTAGE', 'FIXED'] })
  @IsEnum(['PERCENTAGE', 'FIXED'])
  discountType!: 'PERCENTAGE' | 'FIXED';

  @ApiProperty({ example: 10 })
  @IsNumber()
  @Min(0)
  value!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxDiscountAmount?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minCartAmount?: number;

  @ApiProperty({ enum: ['PLATFORM', 'VENDOR', 'SHARED'], default: 'PLATFORM' })
  @IsEnum(['PLATFORM', 'VENDOR', 'SHARED'])
  fundingType!: 'PLATFORM' | 'VENDOR' | 'SHARED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vendorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  firstOrderOnly?: boolean;

  @ApiPropertyOptional({ description: 'Total number of orders that may use this coupon' })
  @IsOptional()
  @IsInt()
  @Min(1)
  usageLimit?: number;

  @ApiPropertyOptional({ description: 'Number of orders each customer may use this coupon on' })
  @IsOptional()
  @IsInt()
  @Min(1)
  perCustomerLimit?: number;

  @ApiProperty()
  @IsDateString()
  startsAt!: string;

  @ApiProperty()
  @IsDateString()
  expiresAt!: string;
}

export class CreateSellerCouponDto {
  @ApiProperty({ example: 'SAVE150' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ enum: ['PERCENTAGE', 'FIXED'] })
  @IsEnum(['PERCENTAGE', 'FIXED'])
  discountType!: 'PERCENTAGE' | 'FIXED';

  @ApiProperty({ example: 10 })
  @IsNumber()
  @Min(0)
  value!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxDiscountAmount?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minCartAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  firstOrderOnly?: boolean;

  @ApiPropertyOptional({ description: 'Total number of orders that may use this coupon' })
  @IsOptional()
  @IsInt()
  @Min(1)
  usageLimit?: number;

  @ApiPropertyOptional({ description: 'Number of orders each customer may use this coupon on' })
  @IsOptional()
  @IsInt()
  @Min(1)
  perCustomerLimit?: number;

  @ApiProperty()
  @IsDateString()
  startsAt!: string;

  @ApiProperty()
  @IsDateString()
  expiresAt!: string;
}

export class UpdateCodSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  globalEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  temporarySuspended?: boolean;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsNumber()
  @Min(0.5)
  maxDistanceKm?: number;

  @ApiPropertyOptional({ example: 5000 })
  @IsOptional()
  @IsNumber()
  @Min(100)
  maxOrderAmount?: number;

  @ApiPropertyOptional({ example: 5000 })
  @IsOptional()
  @IsNumber()
  @Min(100)
  maxItemPrice?: number;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  restrictedVendorIds?: string[];

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  restrictedCategoryIds?: string[];

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  restrictedCustomerIds?: string[];

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedZones?: string[];
}

export class UpdateCartItemDto {
  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  quantity!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  storeId?: string;
}

export class WishlistItemDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  variantId?: string;
}
