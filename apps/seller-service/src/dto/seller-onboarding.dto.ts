import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { SellerBusinessType, SellerDocumentStatus, SellerDocumentType } from '@app/common';
import {
  IsFlexiblePan,
  IsGstinOrVat,
  IsIfscOrBankCode,
  IsInternationalPhone,
  IsPostalOrPinCode,
} from '@app/validation';

export class SellerBusinessDetailsDto {
  @ApiProperty({ enum: SellerBusinessType })
  @IsEnum(SellerBusinessType)
  businessType!: SellerBusinessType;

  @ApiProperty({ example: 'Himalayan Fresh Mart Pvt. Ltd.' })
  @IsString()
  @MinLength(2)
  legalBusinessName!: string;

  @ApiProperty({ example: 'Himalayan Fresh Mart' })
  @IsString()
  @MinLength(2)
  displayName!: string;

  @ApiProperty({ example: 'Bikram Shrestha' })
  @IsString()
  @MinLength(2)
  ownerFullName!: string;

  @ApiProperty({ example: '601234501' })
  @IsFlexiblePan()
  panNumber!: string;

  @ApiPropertyOptional({ example: '27ABCDE1234F1Z5' })
  @IsOptional()
  @IsGstinOrVat()
  gstin?: string;

  @ApiProperty({ example: 'REG-KTM-2024-8812' })
  @IsString()
  @IsNotEmpty()
  businessRegistrationNumber!: string;

  @ApiProperty({ example: 'contact@himalayanmart.com.np' })
  @IsEmail()
  businessEmail!: string;

  @ApiProperty({ example: '+9779801100001' })
  @IsInternationalPhone()
  businessPhone!: string;

  @ApiProperty({ example: '2022-04-14' })
  @IsString()
  @IsNotEmpty()
  establishmentDate!: string;

  @ApiPropertyOptional({ example: 'https://himalayanmart.com.np' })
  @IsOptional()
  @IsUrl({ require_tld: false })
  businessWebsite?: string;
}

export class SellerDocumentUploadDto {
  @ApiProperty({ enum: SellerDocumentType })
  @IsEnum(SellerDocumentType)
  docType!: SellerDocumentType;

  @ApiProperty({ example: 'shopixo/kyc-documents/pan-601234501' })
  @IsString()
  @IsNotEmpty()
  cloudinaryPublicId!: string;

  @ApiProperty({ example: 'pan-card.pdf' })
  @IsString()
  @IsNotEmpty()
  originalFileName!: string;

  @ApiProperty({ example: 'application/pdf' })
  @IsEnum(['application/pdf', 'image/jpeg', 'image/png'])
  mimeType!: 'application/pdf' | 'image/jpeg' | 'image/png';

  @ApiProperty({ example: 420000 })
  @IsInt()
  @Min(1)
  @Max(10 * 1024 * 1024)
  sizeBytes!: number;

  @ApiPropertyOptional({ description: 'Existing rejected document ID being replaced' })
  @IsOptional()
  @IsString()
  replacingDocId?: string;
}

export class SellerBusinessAddressDto {
  @ApiProperty({ example: 'Durbar Marg, Building 42' })
  @IsString()
  @IsNotEmpty()
  addressLine1!: string;

  @ApiPropertyOptional({ example: 'Floor 2, Hattisar' })
  @IsOptional()
  @IsString()
  addressLine2?: string;

  @ApiProperty({ example: 'Nepal' })
  @IsString()
  @IsNotEmpty()
  country!: string;

  @ApiProperty({ example: 'Bagmati' })
  @IsString()
  @IsNotEmpty()
  state!: string;

  @ApiProperty({ example: 'Kathmandu' })
  @IsString()
  @IsNotEmpty()
  district!: string;

  @ApiProperty({ example: 'Kathmandu' })
  @IsString()
  @IsNotEmpty()
  city!: string;

  @ApiProperty({ example: '44600' })
  @IsPostalOrPinCode()
  pinCode!: string;

  @ApiPropertyOptional({ example: 'Near Narayanhiti South Gate' })
  @IsOptional()
  @IsString()
  landmark?: string;
}

export class SellerPickupAddressDto {
  @ApiProperty({ default: false })
  @IsBoolean()
  sameAsBusinessAddress!: boolean;

  @ApiProperty({ example: 'Kathmandu Central Fulfillment Hub' })
  @IsString()
  @IsNotEmpty()
  warehouseName!: string;

  @ApiProperty({ example: 'Bikram Shrestha' })
  @IsString()
  @IsNotEmpty()
  contactPerson!: string;

  @ApiProperty({ example: '+9779801100001' })
  @IsInternationalPhone()
  mobileNumber!: string;

  @ApiPropertyOptional({ example: 'Durbar Marg, Building 42' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ example: 'Nepal' })
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional({ example: 'Bagmati' })
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional({ example: 'Kathmandu' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ example: '44600' })
  @IsOptional()
  @IsPostalOrPinCode()
  pinCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  landmark?: string;

  @ApiProperty({ enum: ['OWNED', 'RENTED', 'THIRD_PARTY', 'RETAIL_STORE'] })
  @IsEnum(['OWNED', 'RENTED', 'THIRD_PARTY', 'RETAIL_STORE'])
  warehouseType!: 'OWNED' | 'RENTED' | 'THIRD_PARTY' | 'RETAIL_STORE';
}

export class SellerBankDetailsDto {
  @ApiProperty({ example: 'Himalayan Fresh Mart Pvt. Ltd.' })
  @IsString()
  @MinLength(2)
  accountHolderName!: string;

  @ApiProperty({ example: 'Nabil Bank Ltd.' })
  @IsString()
  @MinLength(2)
  bankName!: string;

  @ApiProperty({ example: '01234567890123' })
  @IsString()
  @MinLength(6)
  accountNumber!: string;

  @ApiProperty({ example: '01234567890123' })
  @IsString()
  @MinLength(6)
  confirmAccountNumber!: string;

  @ApiProperty({ example: 'NABIL000011' })
  @IsIfscOrBankCode()
  ifscCode!: string;

  @ApiProperty({ example: 'Durbar Marg Branch' })
  @IsString()
  @IsNotEmpty()
  branchName!: string;

  @ApiProperty({ enum: ['SAVINGS', 'CURRENT'] })
  @IsEnum(['SAVINGS', 'CURRENT'])
  accountType!: 'SAVINGS' | 'CURRENT';

  @ApiPropertyOptional({ example: 'shopixo/kyc-documents/cancelled-cheque' })
  @IsOptional()
  @IsString()
  cancelledChequeDocId?: string;
}

export class SellerStoreProfileDto {
  @ApiProperty({ example: 'Himalayan Fresh Mart' })
  @IsString()
  @MinLength(2)
  storeName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  storeLogoUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  storeBannerUrl?: string;

  @ApiProperty({ example: 'Certified organic produce, spices & kitchenware shipped across Nepal.' })
  @IsString()
  @MinLength(10)
  storeDescription!: string;

  @ApiProperty({ example: 'support@himalayanmart.com.np' })
  @IsEmail()
  contactEmail!: string;

  @ApiProperty({ example: '+9779801100001' })
  @IsInternationalPhone()
  contactPhone!: string;

  @ApiProperty({ example: '+977014422331' })
  @IsInternationalPhone()
  customerSupportNumber!: string;

  @ApiProperty({ example: 'Durbar Marg, Ward 1, Kathmandu 44600' })
  @IsString()
  @MinLength(5)
  returnAddress!: string;

  @ApiProperty({ example: '7-day unopened return & replacement policy for damaged items.' })
  @IsString()
  @MinLength(10)
  returnPolicy!: string;
}

export class SellerProductInfoDto {
  @ApiProperty({ example: 'groceries' })
  @IsString()
  @IsNotEmpty()
  primaryCategory!: string;

  @ApiPropertyOptional({ example: 'Organic Tea & Honey' })
  @IsOptional()
  @IsString()
  subcategory?: string;

  @ApiProperty({ example: 'Himalayan Organics' })
  @IsString()
  @IsNotEmpty()
  brandName!: string;

  @ApiProperty({ example: 'Himalayan Agro Industries' })
  @IsString()
  @IsNotEmpty()
  manufacturer!: string;

  @ApiProperty({ enum: ['OWN_BRAND', 'AUTHORIZED_RESELLER', 'DISTRIBUTOR', 'UNBRANDED'] })
  @IsEnum(['OWN_BRAND', 'AUTHORIZED_RESELLER', 'DISTRIBUTOR', 'UNBRANDED'])
  brandOwnership!: 'OWN_BRAND' | 'AUTHORIZED_RESELLER' | 'DISTRIBUTOR' | 'UNBRANDED';

  @ApiProperty({ example: 120 })
  @IsInt()
  @Min(1)
  expectedProductCount!: number;

  @ApiProperty({ example: 'Nepal' })
  @IsString()
  @IsNotEmpty()
  productOrigin!: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requiredCategoryLicences?: string[];
}

export class SellerAgreementDto {
  @ApiProperty()
  @IsBoolean()
  sellerTermsAndConditions!: boolean;

  @ApiProperty()
  @IsBoolean()
  privacyPolicy!: boolean;

  @ApiProperty()
  @IsBoolean()
  commissionAndMarketplaceFees!: boolean;

  @ApiProperty()
  @IsBoolean()
  returnAndRefundPolicy!: boolean;

  @ApiProperty()
  @IsBoolean()
  productAuthenticityDeclaration!: boolean;

  @ApiProperty()
  @IsBoolean()
  taxComplianceDeclaration!: boolean;

  @ApiProperty()
  @IsBoolean()
  prohibitedProductsPolicy!: boolean;
}

export class AdminSellerActionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  panVerified?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  gstVerified?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  bankVerified?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class AdminReviewSellerDocDto {
  @ApiProperty({ enum: [SellerDocumentStatus.VERIFIED, SellerDocumentStatus.REJECTED] })
  @IsEnum([SellerDocumentStatus.VERIFIED, SellerDocumentStatus.REJECTED])
  status!: SellerDocumentStatus.VERIFIED | SellerDocumentStatus.REJECTED;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rejectionReason?: string;
}
