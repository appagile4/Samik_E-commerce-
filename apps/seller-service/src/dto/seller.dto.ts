import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { NEPAL_DEFAULTS } from '@app/common';
import { IsNepalPan, IsNepalPhone } from '@app/validation';

export class WizardStep1OwnerDto {
  @ApiProperty({ example: 'Sita Gurung' })
  @IsString()
  @IsNotEmpty()
  ownerFullName!: string;

  @ApiProperty({ example: 'sita@gurungmart.com.np' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '+9779812345678' })
  @IsNepalPhone()
  phone!: string;

  @ApiProperty({ example: '27-01-75-12345' })
  @IsString()
  @IsNotEmpty()
  citizenshipNumber!: string;

  @ApiProperty({ enum: NEPAL_DEFAULTS.PROVINCES })
  @IsEnum(NEPAL_DEFAULTS.PROVINCES)
  province!: string;

  @ApiProperty()
  @IsString()
  district!: string;

  @ApiProperty()
  @IsString()
  municipality!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(35)
  wardNumber!: number;

  @ApiProperty()
  @IsString()
  residentialAddress!: string;
}

export class WizardStep2BusinessDto {
  @ApiProperty({ example: 'Gurung Fresh Mart' })
  @IsString()
  @IsNotEmpty()
  businessName!: string;

  @ApiProperty({ example: 'Gurung Fresh Mart Pvt. Ltd.' })
  @IsString()
  @IsNotEmpty()
  legalBusinessName!: string;

  @ApiProperty({ example: 'Private Limited' })
  @IsString()
  businessType!: string;

  @ApiProperty()
  @IsString()
  shopDescription!: string;

  @ApiProperty()
  @IsString()
  businessRegistrationNumber!: string;

  @ApiProperty({ example: '601234567' })
  @IsNepalPan()
  panNumber!: string;

  @ApiPropertyOptional({ example: '601234567' })
  @IsOptional()
  @IsString()
  vatNumber?: string;

  @ApiProperty()
  @IsEmail()
  officialBusinessEmail!: string;

  @ApiProperty()
  @IsNepalPhone()
  officialContactNumber!: string;
}

export class WizardStep3ShopLocationDto {
  @ApiProperty({ example: 'Gurung Fresh Mart - Jhamsikhel' })
  @IsString()
  shopName!: string;

  @ApiProperty({ enum: NEPAL_DEFAULTS.PROVINCES })
  @IsEnum(NEPAL_DEFAULTS.PROVINCES)
  province!: string;

  @ApiProperty()
  @IsString()
  district!: string;

  @ApiProperty()
  @IsString()
  municipality!: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(35)
  wardNumber!: number;

  @ApiProperty()
  @IsString()
  street!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  landmark?: string;

  @ApiProperty({ example: 27.678 })
  @IsLatitude()
  latitude!: number;

  @ApiProperty({ example: 85.312 })
  @IsLongitude()
  longitude!: number;

  @ApiProperty({ example: '07:00' })
  @IsString()
  openingTime!: string;

  @ApiProperty({ example: '21:30' })
  @IsString()
  closingTime!: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  weeklyClosingDays?: string[];
}

export class WizardStep4CategoriesDto {
  @ApiProperty({ isArray: true, example: ['grocery', 'supermarket'] })
  @IsArray()
  @IsString({ each: true })
  selectedCategories!: string[];
}

export class WizardStep5BankingDto {
  @ApiProperty({ example: 'Gurung Fresh Mart Pvt. Ltd.' })
  @IsString()
  accountHolderName!: string;

  @ApiProperty({ example: 'Nabil Bank Ltd.' })
  @IsString()
  bankName!: string;

  @ApiProperty({ example: 'Pulchowk Branch' })
  @IsString()
  branchName!: string;

  @ApiProperty({ example: '01234567890123' })
  @IsString()
  accountNumber!: string;

  @ApiProperty({ example: 'CURRENT' })
  @IsString()
  accountType!: string;
}

export class WizardStep6DocumentDto {
  @ApiProperty({ example: 'PAN_CERTIFICATE' })
  @IsString()
  docType!: string;

  @ApiProperty({ example: 'shopixo/kyc-documents/vendor123/pan_cert' })
  @IsString()
  cloudinaryPublicId!: string;

  @ApiProperty({ example: 'pan-certificate.pdf' })
  @IsString()
  originalFileName!: string;
}

export class ReviewVendorApplicationDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT', 'REQUEST_DOCUMENTS'] })
  @IsEnum(['APPROVE', 'REJECT', 'REQUEST_DOCUMENTS'])
  decision!: 'APPROVE' | 'REJECT' | 'REQUEST_DOCUMENTS';

  @ApiPropertyOptional({ description: 'Mandatory when rejecting or requesting documents' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CreateStoreBranchDto extends OmitType(WizardStep3ShopLocationDto, [
  'latitude',
  'longitude',
] as const) {
  @ApiPropertyOptional({ description: 'Left out: the centre of the district is used' })
  @ValidateIf((o: CreateStoreBranchDto) => o.latitude !== undefined || o.longitude !== undefined)
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional()
  @ValidateIf((o: CreateStoreBranchDto) => o.latitude !== undefined || o.longitude !== undefined)
  @IsLongitude()
  longitude?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimaryBranch?: boolean;
}

export class UpdateSellerStoreDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  storeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  shopName?: string;

  @ApiPropertyOptional({ example: '09:00' })
  @IsOptional()
  @IsString()
  openingTime?: string;

  @ApiPropertyOptional({ example: '21:00' })
  @IsOptional()
  @IsString()
  closingTime?: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  weeklyClosingDays?: string[];

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  storeImages?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  landmark?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  street?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  codAllowed?: boolean;

  @ApiPropertyOptional({ description: 'Exact shop position; send together with longitude' })
  @ValidateIf((o: UpdateSellerStoreDto) => o.latitude !== undefined || o.longitude !== undefined)
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ description: 'Exact shop position; send together with latitude' })
  @ValidateIf((o: UpdateSellerStoreDto) => o.latitude !== undefined || o.longitude !== undefined)
  @IsLongitude()
  longitude?: number;
}
