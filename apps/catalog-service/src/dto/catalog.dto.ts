import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationQueryDto } from '@app/common';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Electronics' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'electronics' })
  @IsString()
  @IsNotEmpty()
  slug!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  parentCategoryId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  restrictedLicenseRequired?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  codAllowed?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ example: 'Electronics' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'electronics' })
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  parentCategoryId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  restrictedLicenseRequired?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  codAllowed?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class BrandQueryDto {
  @ApiPropertyOptional({ example: '6b142ad952cd0b56e38e3900' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  includeInactive?: string;
}

export class CreateBrandDto {
  @ApiProperty({ example: 'CG Electronics' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'cg-electronics' })
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiPropertyOptional({ isArray: true, example: ['6b142ad952cd0b56e38e3900'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categoryIds?: string[];

  @ApiPropertyOptional({ example: '6b142ad952cd0b56e38e3900' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  logoUrl?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateBrandDto {
  @ApiPropertyOptional({ example: 'CG Electronics' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ example: 'cg-electronics' })
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categoryIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  logoUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateProductDto {
  @ApiProperty()
  @IsString({ message: 'Store reference must be valid.' })
  @IsNotEmpty({ message: 'Your store profile is required before listing a product.' })
  storeId!: string;

  @ApiProperty({ example: 'Mustang Organic Marpha Apples 1kg' })
  @IsString({ message: 'Product title must be valid text.' })
  @IsNotEmpty({ message: 'Product title is required.' })
  @MinLength(3, { message: 'Product title must be at least 3 characters long.' })
  @MaxLength(160, { message: 'Product title cannot exceed 160 characters.' })
  name!: string;

  @ApiProperty({ example: 'SKU-MARPHA-001' })
  @IsString({ message: 'SKU must be valid text.' })
  @IsNotEmpty({ message: 'Product SKU is required.' })
  @MinLength(3, { message: 'SKU must be at least 3 characters long.' })
  @MaxLength(64, { message: 'SKU cannot exceed 64 characters.' })
  @Matches(/^[A-Za-z0-9][A-Za-z0-9-_]{2,63}$/, {
    message: 'SKU may only use letters, numbers, hyphens, or underscores.',
  })
  sku!: string;

  @ApiProperty()
  @IsString({ message: 'Product description must be valid text.' })
  @IsNotEmpty({ message: 'Full product description is required.' })
  @MinLength(15, { message: 'Product description must be at least 15 characters long.' })
  @MaxLength(4000, { message: 'Product description cannot exceed 4000 characters.' })
  description!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString({ message: 'Short highlight must be valid text.' })
  @MaxLength(240, { message: 'Short highlight cannot exceed 240 characters.' })
  shortDescription?: string;

  @ApiProperty()
  @IsString({ message: 'Please select a product category.' })
  @IsNotEmpty({ message: 'Please select a product category.' })
  categoryId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subcategoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  brandId?: string;

  @ApiPropertyOptional({ example: { Origin: 'Mustang, Nepal', Grade: 'A' } })
  @IsOptional()
  @IsObject()
  specifications?: Record<string, string>;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiProperty({ example: 'https://res.cloudinary.com/example/image/upload/apple.webp' })
  @IsString({ message: 'Main product display image must be a valid URL.' })
  @IsNotEmpty({ message: 'Main product display image is required.' })
  mainImageUrl!: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  galleryImageUrls?: string[];

  @ApiProperty({ example: 350 })
  @IsNumber({}, { message: 'Maximum Retail Price (MRP) must be a valid number.' })
  @Min(1, { message: 'Maximum Retail Price (MRP) must be at least NPR 1.' })
  basePrice!: number;

  @ApiPropertyOptional({ example: 320 })
  @IsOptional()
  @IsNumber({}, { message: 'Selling price must be a valid number.' })
  @Min(1, { message: 'Selling price must be at least NPR 1.' })
  discountPrice?: number;

  @ApiPropertyOptional({ enum: ['EXEMPT', 'STANDARD_VAT', 'ZERO_RATED'], default: 'STANDARD_VAT' })
  @IsOptional()
  @IsEnum(['EXEMPT', 'STANDARD_VAT', 'ZERO_RATED'], {
    message: 'Please choose a valid tax classification.',
  })
  taxClassification?: 'EXEMPT' | 'STANDARD_VAT' | 'ZERO_RATED';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @IsInt({ message: 'Minimum purchase quantity must be a whole number.' })
  @Min(1, { message: 'Minimum purchase quantity must be at least 1.' })
  minPurchaseQty?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @IsInt({ message: 'Maximum purchase quantity must be a whole number.' })
  @Min(1, { message: 'Maximum purchase quantity must be at least 1.' })
  maxPurchaseQty?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64, { message: 'Barcode cannot exceed 64 characters.' })
  barcode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^$|^https?:\/\/.+/i, {
    message: 'Product video URL must start with http:// or https://.',
  })
  videoUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  vendorActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  seoTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  seoDescription?: string;
}

export class CreateVariantDto {
  @ApiProperty({ example: 'SKU-SHIRT-RED-L' })
  @IsString({ message: 'Variant SKU must be valid text.' })
  @IsNotEmpty({ message: 'Variant SKU is required.' })
  @MinLength(3, { message: 'Variant SKU must be at least 3 characters long.' })
  @MaxLength(64, { message: 'Variant SKU cannot exceed 64 characters.' })
  @Matches(/^[A-Za-z0-9][A-Za-z0-9-_]{2,63}$/, {
    message: 'Variant SKU may only use letters, numbers, hyphens, or underscores.',
  })
  sku!: string;

  @ApiProperty({ example: 'Red / Size L' })
  @IsString({ message: 'Variant label must be valid text.' })
  @IsNotEmpty({ message: 'Variant label is required.' })
  @MinLength(1, { message: 'Variant label is required.' })
  @MaxLength(120, { message: 'Variant label cannot exceed 120 characters.' })
  variantName!: string;

  @ApiProperty({ example: { color: 'Red', size: 'L' } })
  @IsObject()
  attributes!: Record<string, string>;

  @ApiProperty({ example: 1800 })
  @IsNumber({}, { message: 'Original price must be a valid number.' })
  @Min(1, { message: 'Original price must be at least NPR 1.' })
  originalPrice!: number;

  @ApiProperty({ example: 1499 })
  @IsNumber({}, { message: 'Variant selling price must be a valid number.' })
  @Min(1, { message: 'Variant selling price must be at least NPR 1.' })
  sellingPrice!: number;

  @ApiPropertyOptional({ example: 1399 })
  @IsOptional()
  @IsNumber({}, { message: 'Variant discount price must be a valid number.' })
  @Min(1, { message: 'Variant discount price must be at least NPR 1.' })
  discountPrice?: number;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  images?: string[];

  @ApiPropertyOptional({ example: 350 })
  @IsOptional()
  @IsNumber({}, { message: 'Weight must be a valid number.' })
  @Min(1, { message: 'Weight must be at least 1 gram.' })
  weightGrams?: number;
}

export class InternalPricingItemDto {
  @IsString()
  @IsNotEmpty()
  productId!: string;

  @IsString()
  @IsNotEmpty()
  variantId!: string;
}

export class InternalPricingDto {
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => InternalPricingItemDto)
  items!: InternalPricingItemDto[];
}

/** Only the fields a seller may edit; the rest of the request is ignored. */
export class UpdateProductDto extends PartialType(
  OmitType(CreateProductDto, ['storeId'] as const),
) {}

/** Where the customer is. Sent together, or not at all. */
export class CustomerPositionQueryDto {
  @ApiPropertyOptional({ example: 27.72 })
  @ValidateIf((o: CustomerPositionQueryDto) => o.lat !== undefined || o.lng !== undefined)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @ApiPropertyOptional({ example: 85.32 })
  @ValidateIf((o: CustomerPositionQueryDto) => o.lat !== undefined || o.lng !== undefined)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;
}

export class ProductSearchQueryDto extends IntersectionType(
  PaginationQueryDto,
  CustomerPositionQueryDto,
) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subcategoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  brandId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vendorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ enum: ['newest', 'price_asc', 'price_desc', 'popular', 'rating'] })
  @IsOptional()
  @IsEnum(['newest', 'price_asc', 'price_desc', 'popular', 'rating'])
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'popular' | 'rating';
}

export class ModerateProductDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED', 'SUSPENDED'] })
  @IsEnum(['APPROVED', 'REJECTED', 'SUSPENDED'])
  approvalStatus!: 'APPROVED' | 'REJECTED' | 'SUSPENDED';

  @ApiPropertyOptional({
    description: 'Mandatory reason when approvalStatus is REJECTED or SUSPENDED',
  })
  @ValidateIf(
    (o: ModerateProductDto) =>
      o.approvalStatus === 'REJECTED' || o.approvalStatus === 'SUSPENDED',
  )
  @IsString({ message: 'Rejection reason must be valid text.' })
  @IsNotEmpty({ message: 'Please provide a rejection reason to notify the seller.' })
  @MinLength(3, { message: 'Rejection reason must be at least 3 characters long.' })
  @MaxLength(500, { message: 'Rejection reason cannot exceed 500 characters.' })
  reason?: string;
}
