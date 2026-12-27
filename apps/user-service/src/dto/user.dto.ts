import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { NEPAL_DEFAULTS } from '@app/common';
import { IsInternationalPhone } from '@app/validation';

export class UpsertProfileDto {
  @ApiPropertyOptional({ example: 'Aarav Shrestha' })
  @IsOptional()
  @IsString({ message: 'Please enter a valid full name.' })
  @MinLength(2, { message: 'Full name must be at least 2 characters long.' })
  fullName?: string;

  @ApiPropertyOptional({ example: '+9779801234567' })
  @IsOptional()
  @IsInternationalPhone()
  phone?: string;

  @ApiPropertyOptional({ enum: ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'] })
  @IsOptional()
  @IsEnum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'], {
    message: 'Please select a valid gender option.',
  })
  gender?: 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString({ message: 'Please provide a valid profile photo link.' })
  avatarUrl?: string;

  @ApiPropertyOptional({ enum: ['en', 'ne'], default: 'en' })
  @IsOptional()
  @IsEnum(['en', 'ne'], { message: 'Please select a supported language.' })
  preferredLanguage?: 'en' | 'ne';
}

export class CreateAddressDto {
  @ApiProperty({ example: 'Aarav Shrestha' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: '+9779801234567' })
  @IsInternationalPhone()
  phone!: string;

  @ApiPropertyOptional({ enum: NEPAL_DEFAULTS.PROVINCES, example: 'Bagmati' })
  @IsOptional()
  @IsEnum(NEPAL_DEFAULTS.PROVINCES)
  province?: string;

  @ApiPropertyOptional({ example: 'Kathmandu' })
  @IsOptional()
  @IsString()
  district?: string;

  @ApiPropertyOptional({ example: 'Kathmandu Metropolitan City' })
  @IsOptional()
  @IsString()
  municipality?: string;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(35)
  wardNumber?: number;

  @ApiProperty({ example: 'Baneshwor Chowk Marg' })
  @IsString()
  street!: string;

  @ApiPropertyOptional({ example: '44600' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9\s-]{4,10}$/, {
    message: 'pinCode must be 4 to 10 characters (e.g. 44600 or 110001)',
  })
  pinCode?: string;

  @ApiPropertyOptional({ example: '42B' })
  @IsOptional()
  @IsString()
  houseNumber?: string;

  @ApiPropertyOptional({ example: 'Near Everest Bank' })
  @IsOptional()
  @IsString()
  landmark?: string;

  @ApiPropertyOptional({ example: 27.6915 })
  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @ApiPropertyOptional({ example: 85.342 })
  @IsOptional()
  @IsLongitude()
  longitude?: number;

  @ApiPropertyOptional({ example: 'Call upon arrival at gate' })
  @IsOptional()
  @IsString()
  deliveryInstructions?: string;

  @ApiPropertyOptional({ enum: ['HOME', 'WORK', 'OFFICE', 'OTHER'], default: 'HOME' })
  @IsOptional()
  @IsEnum(['HOME', 'WORK', 'OFFICE', 'OTHER'])
  label?: 'HOME' | 'WORK' | 'OFFICE' | 'OTHER';

  @ApiPropertyOptional({ enum: ['HOME', 'WORK', 'OFFICE', 'OTHER'], default: 'HOME' })
  @IsOptional()
  @IsEnum(['HOME', 'WORK', 'OFFICE', 'OTHER'])
  addressType?: 'HOME' | 'WORK' | 'OFFICE' | 'OTHER';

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
  @IsInternationalPhone()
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

  @ApiPropertyOptional({ enum: ['HOME', 'WORK', 'OFFICE', 'OTHER'] })
  @IsOptional()
  @IsEnum(['HOME', 'WORK', 'OFFICE', 'OTHER'])
  label?: 'HOME' | 'WORK' | 'OFFICE' | 'OTHER';

  @ApiPropertyOptional({ enum: ['HOME', 'WORK', 'OFFICE', 'OTHER'] })
  @IsOptional()
  @IsEnum(['HOME', 'WORK', 'OFFICE', 'OTHER'])
  addressType?: 'HOME' | 'WORK' | 'OFFICE' | 'OTHER';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
