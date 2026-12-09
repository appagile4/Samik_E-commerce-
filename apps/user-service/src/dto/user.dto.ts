import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { NEPAL_DEFAULTS } from '@app/common';
import { IsInternationalPhone, IsNepalPhone } from '@app/validation';

export class UpsertProfileDto {
  @ApiPropertyOptional({ example: 'Aarav Shrestha' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  fullName?: string;

  @ApiPropertyOptional({ example: '+9779801234567' })
  @IsOptional()
  @IsInternationalPhone()
  phone?: string;

  @ApiPropertyOptional({ enum: ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'] })
  @IsOptional()
  @IsEnum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'])
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  avatarUrl?: string;

  @ApiPropertyOptional({ enum: ['en', 'ne'], default: 'en' })
  @IsOptional()
  @IsEnum(['en', 'ne'])
  preferredLanguage?: 'en' | 'ne';
}

export class CreateAddressDto {
  @ApiProperty({ example: 'Aarav Shrestha' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: '+9779801234567' })
  @IsNepalPhone()
  phone!: string;

  @ApiProperty({ enum: NEPAL_DEFAULTS.PROVINCES, example: 'Bagmati' })
  @IsEnum(NEPAL_DEFAULTS.PROVINCES)
  province!: string;

  @ApiProperty({ example: 'Kathmandu' })
  @IsString()
  district!: string;

  @ApiProperty({ example: 'Kathmandu Metropolitan City' })
  @IsString()
  municipality!: string;

  @ApiProperty({ example: 10 })
  @IsInt()
  @Min(1)
  @Max(35)
  wardNumber!: number;

  @ApiProperty({ example: 'Baneshwor Chowk Marg' })
  @IsString()
  street!: string;

  @ApiPropertyOptional({ example: '42B' })
  @IsOptional()
  @IsString()
  houseNumber?: string;

  @ApiPropertyOptional({ example: 'Near Everest Bank' })
  @IsOptional()
  @IsString()
  landmark?: string;

  @ApiProperty({ example: 27.6915 })
  @IsLatitude()
  latitude!: number;

  @ApiProperty({ example: 85.342 })
  @IsLongitude()
  longitude!: number;

  @ApiPropertyOptional({ example: 'Call upon arrival at gate' })
  @IsOptional()
  @IsString()
  deliveryInstructions?: string;

  @ApiPropertyOptional({ enum: ['HOME', 'OFFICE', 'OTHER'], default: 'HOME' })
  @IsOptional()
  @IsEnum(['HOME', 'OFFICE', 'OTHER'])
  label?: 'HOME' | 'OFFICE' | 'OTHER';

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateAddressDto {
  @ApiPropertyOptional({ example: 'Aarav Shrestha' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  fullName?: string;

  @ApiPropertyOptional({ example: '+9779801234567' })
  @IsOptional()
  @IsNepalPhone()
  phone?: string;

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  street?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  houseNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  landmark?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLongitude()
  longitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deliveryInstructions?: string;

  @ApiPropertyOptional({ enum: ['HOME', 'OFFICE', 'OTHER'] })
  @IsOptional()
  @IsEnum(['HOME', 'OFFICE', 'OTHER'])
  label?: 'HOME' | 'OFFICE' | 'OTHER';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
