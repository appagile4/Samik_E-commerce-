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
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: '+9779801234567' })
  @IsInternationalPhone()
  mobile!: string;

  @ApiProperty({ example: 'rohan@himalayanshop.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'SellerPass@2026' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message: 'Password must be 8-64 chars with uppercase, lowercase, number, and symbol',
  })
  password!: string;

  @ApiProperty({ example: 'SellerPass@2026' })
  @IsString()
  @IsNotEmpty()
  confirmPassword!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class SendSellerEmailOtpDto {
  @ApiProperty({ example: 'rohan@himalayanshop.com' })
  @IsEmail()
  email!: string;
}

export class ConfirmSellerEmailOtpDto {
  @ApiProperty({ example: 'rohan@himalayanshop.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '482910' })
  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/, { message: 'OTP must be a 6-digit numeric code' })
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
  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/, { message: 'OTP must be a 6-digit numeric code' })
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
