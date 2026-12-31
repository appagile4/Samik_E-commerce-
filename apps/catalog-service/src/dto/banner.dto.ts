import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { CustomerPositionQueryDto } from './catalog.dto';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class BannerQueryDto {
  @ApiPropertyOptional({ enum: ['WEBSITE', 'APP'] })
  @IsOptional()
  @IsEnum(['WEBSITE', 'APP'])
  platform?: 'WEBSITE' | 'APP';

  @ApiPropertyOptional({ enum: ['HOME_TOP', 'DEALS_BANNER'] })
  @IsOptional()
  @IsEnum(['HOME_TOP', 'DEALS_BANNER'])
  placement?: 'HOME_TOP' | 'DEALS_BANNER';
}

export class PublicBannerQueryDto extends IntersectionType(
  BannerQueryDto,
  CustomerPositionQueryDto,
) {}

export class CreateBannerDto {
  @ApiProperty({ enum: ['WEBSITE', 'APP'] })
  @IsEnum(['WEBSITE', 'APP'])
  platform!: 'WEBSITE' | 'APP';

  @ApiProperty({ enum: ['HOME_TOP', 'DEALS_BANNER'] })
  @IsEnum(['HOME_TOP', 'DEALS_BANNER'])
  placement!: 'HOME_TOP' | 'DEALS_BANNER';

  @ApiProperty({ example: 'THE BIG SHOPPING FESTIVAL' })
  @IsString()
  @IsNotEmpty()
  eyebrow!: string;

  @ApiProperty({ example: 'Up to 60% OFF on Top Brands' })
  @IsString()
  @IsNotEmpty()
  headline!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subline?: string;

  @ApiPropertyOptional({ default: 'Shop Now' })
  @IsOptional()
  @IsString()
  ctaLabel?: string;

  @ApiPropertyOptional({ default: '/products?sort=popular' })
  @IsOptional()
  @IsString()
  ctaHref?: string;

  @ApiPropertyOptional({ enum: ['PRODUCTS', 'DEALS', 'CATEGORY', 'PRODUCT', 'STORES'] })
  @IsOptional()
  @IsEnum(['PRODUCTS', 'DEALS', 'CATEGORY', 'PRODUCT', 'STORES'])
  targetType?: 'PRODUCTS' | 'DEALS' | 'CATEGORY' | 'PRODUCT' | 'STORES';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetId?: string;

  @ApiPropertyOptional({ default: 'Featured' })
  @IsOptional()
  @IsString()
  badgeLeft?: string;

  @ApiPropertyOptional({ default: 'Top Picks' })
  @IsOptional()
  @IsString()
  badgeRight?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bannerImageUrl?: string;

  @ApiPropertyOptional({ default: '#0B4CD4' })
  @IsOptional()
  @IsString()
  gradientFrom?: string;

  @ApiPropertyOptional({ default: '#1662F0' })
  @IsOptional()
  @IsString()
  gradientTo?: string;

  @ApiPropertyOptional({ default: '#FFD400' })
  @IsOptional()
  @IsString()
  accentColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  countdownEndsAt?: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  featuredProductIds?: string[];

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBannerDto {
  @ApiPropertyOptional({ enum: ['WEBSITE', 'APP'] })
  @IsOptional()
  @IsEnum(['WEBSITE', 'APP'])
  platform?: 'WEBSITE' | 'APP';

  @ApiPropertyOptional({ enum: ['HOME_TOP', 'DEALS_BANNER'] })
  @IsOptional()
  @IsEnum(['HOME_TOP', 'DEALS_BANNER'])
  placement?: 'HOME_TOP' | 'DEALS_BANNER';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  eyebrow?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  headline?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subline?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ctaLabel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ctaHref?: string;

  @ApiPropertyOptional({ enum: ['PRODUCTS', 'DEALS', 'CATEGORY', 'PRODUCT', 'STORES'] })
  @IsOptional()
  @IsEnum(['PRODUCTS', 'DEALS', 'CATEGORY', 'PRODUCT', 'STORES'])
  targetType?: 'PRODUCTS' | 'DEALS' | 'CATEGORY' | 'PRODUCT' | 'STORES';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  badgeLeft?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  badgeRight?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bannerImageUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  gradientFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  gradientTo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  accentColor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  countdownEndsAt?: string | null;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  featuredProductIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class PlatformQueryDto {
  @ApiPropertyOptional({ enum: ['WEBSITE', 'APP'] })
  @IsOptional()
  @IsEnum(['WEBSITE', 'APP'])
  platform?: 'WEBSITE' | 'APP';
}

export class UpsertBannerPaymentConfigDto {
  @ApiProperty({ enum: ['WEBSITE', 'APP'] })
  @IsEnum(['WEBSITE', 'APP'])
  platform!: 'WEBSITE' | 'APP';

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  topBannerDailyFee?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  dealsBannerDailyFee?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  listingSetupFee?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  taxRatePct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  maxProductsPerBanner?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  paymentInstructions?: string;
}

export class UpsertSuperAdminBankDto {
  @ApiProperty({ enum: ['WEBSITE', 'APP'] })
  @IsEnum(['WEBSITE', 'APP'])
  platform!: 'WEBSITE' | 'APP';

  @ApiProperty({ example: 'Samik Marketplace Pvt. Ltd.' })
  @IsString()
  @IsNotEmpty()
  accountHolderName!: string;

  @ApiProperty({ example: 'Nabil Bank Limited' })
  @IsString()
  @IsNotEmpty()
  bankName!: string;

  @ApiProperty({ example: '00101234567890' })
  @IsString()
  @IsNotEmpty()
  accountNumber!: string;

  @ApiProperty({ example: 'Kathmandu Main / NABILNPKA' })
  @IsString()
  @IsNotEmpty()
  branchOrIfsc!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  swiftCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  walletId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  qrImageUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSuperAdminBankDto {
  @ApiProperty({ enum: ['WEBSITE', 'APP'] })
  @IsEnum(['WEBSITE', 'APP'])
  platform!: 'WEBSITE' | 'APP';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  accountHolderName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bankName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  accountNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  branchOrIfsc?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  swiftCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  walletId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  qrImageUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateBannerListingRequestDto {
  @ApiProperty({ enum: ['WEBSITE', 'APP'] })
  @IsEnum(['WEBSITE', 'APP'])
  platform!: 'WEBSITE' | 'APP';

  @ApiProperty({ enum: ['HOME_TOP', 'DEALS_BANNER'] })
  @IsEnum(['HOME_TOP', 'DEALS_BANNER'])
  placement!: 'HOME_TOP' | 'DEALS_BANNER';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetBannerId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  storeName?: string;

  @ApiProperty({ example: '2026-12-09' })
  @IsString()
  @IsNotEmpty()
  startDate!: string;

  @ApiProperty({ example: '2026-12-16' })
  @IsString()
  @IsNotEmpty()
  endDate!: string;

  @ApiPropertyOptional({ enum: ['BANK_TRANSFER', 'QR_TRANSFER'], default: 'BANK_TRANSFER' })
  @IsOptional()
  @IsEnum(['BANK_TRANSFER', 'QR_TRANSFER'])
  paymentMethod?: 'BANK_TRANSFER' | 'QR_TRANSFER';

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  bankAccountId!: string;

  @ApiProperty({ example: 'UTR20261209887766' })
  @IsString()
  @IsNotEmpty()
  transactionRef!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  payerAccountName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  paymentProofUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sellerNotes?: string;
}

export class BannerRequestsAdminQueryDto {
  @ApiPropertyOptional({ enum: ['WEBSITE', 'APP'] })
  @IsOptional()
  @IsEnum(['WEBSITE', 'APP'])
  platform?: 'WEBSITE' | 'APP';

  @ApiPropertyOptional({ enum: ['ALL', 'PENDING_PAYMENT_VERIFICATION', 'APPROVED_LISTED', 'REJECTED'] })
  @IsOptional()
  @IsString()
  status?: string;
}

export class ReviewBannerListingRequestDto {
  @ApiProperty({ enum: ['APPROVED_LISTED', 'REJECTED'] })
  @IsEnum(['APPROVED_LISTED', 'REJECTED'])
  decision!: 'APPROVED_LISTED' | 'REJECTED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetBannerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9)
  slotIndex?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reviewNote?: string;
}
