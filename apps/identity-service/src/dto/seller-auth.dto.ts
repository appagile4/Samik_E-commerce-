import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';
import { IsInternationalPhone } from '@app/validation';

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;

export class SellerRegisterDto {
  @ApiProperty({ example: 'Rohan Sharma' })
  @IsString({ message: 'Please enter your full name.' })
  @MinLength(2, { message: 'Full name must be at least 2 characters long.' })
  fullName!: string;

  @ApiProperty({ example: '+9779801234567' })
  @IsInternationalPhone()
  mobile!: string;

  @ApiProperty({ example: 'rohan@himalayanshop.com' })
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;

  @ApiProperty({ example: 'SellerPass@2026' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message:
      'Password must be 8–64 characters and include uppercase, lowercase, number, and symbol.',
  })
  password!: string;

  @ApiProperty({ example: 'SellerPass@2026' })
  @IsString({ message: 'Please confirm your password.' })
  @IsNotEmpty({ message: 'Please confirm your password.' })
  confirmPassword!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class SendSellerEmailOtpDto {
  @ApiProperty({ example: 'rohan@himalayanshop.com' })
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;
}

export class ConfirmSellerEmailOtpDto {
  @ApiProperty({ example: 'rohan@himalayanshop.com' })
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;

  @ApiProperty({ example: '482910' })
  @IsString({ message: 'Please enter the 6-digit verification code.' })
  @Length(6, 6, { message: 'Verification code must be 6 digits.' })
  @Matches(/^\d{6}$/, { message: 'Verification code must contain 6 digits.' })
  otp!: string;
}

export class SendSellerMobileOtpDto {
  @ApiProperty({ example: '+9779801234567' })
  @IsInternationalPhone()
  mobile!: string;
}

export class ConfirmSellerMobileOtpDto {
  @ApiProperty({ example: '+9779801234567' })
  @IsInternationalPhone()
  mobile!: string;

  @ApiProperty({ example: '482910' })
  @IsString({ message: 'Please enter the 6-digit verification code.' })
  @Length(6, 6, { message: 'Verification code must be 6 digits.' })
  @Matches(/^\d{6}$/, { message: 'Verification code must contain 6 digits.' })
  otp!: string;
}

export class LinkSellerVendorDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  userId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vendorId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  onboardingStatus?: string;
}
