import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';
import { IsInternationalPhone } from '@app/validation';

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;

export type DeliveryOtpChannel = 'MOBILE' | 'EMAIL';
export type DeliveryOtpPurpose =
  | 'DELIVERY_MOBILE_VERIFY'
  | 'DELIVERY_EMAIL_VERIFY'
  | 'PASSWORD_RESET';

export class DeliveryRegisterDto {
  @ApiProperty({ example: 'Bikram Thapa' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: '+9779801234567' })
  @IsInternationalPhone()
  mobile!: string;

  @ApiProperty({ example: 'bikram.delivery@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'DeliveryPass@2026' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message: 'Password must be 8-64 chars with uppercase, lowercase, number, and symbol',
  })
  password!: string;

  @ApiProperty({ example: 'DeliveryPass@2026' })
  @IsString()
  @IsNotEmpty()
  confirmPassword!: string;

  @ApiPropertyOptional({ example: 'Android 15 / Pixel 8' })
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class DeliverySendOtpDto {
  @ApiProperty({ enum: ['MOBILE', 'EMAIL'], default: 'MOBILE' })
  @IsEnum(['MOBILE', 'EMAIL'])
  channel: DeliveryOtpChannel = 'MOBILE';

  @ApiProperty({ example: '+9779801234567' })
  @IsString()
  @IsNotEmpty()
  target!: string;

  @ApiPropertyOptional({
    enum: ['DELIVERY_MOBILE_VERIFY', 'DELIVERY_EMAIL_VERIFY', 'PASSWORD_RESET'],
    default: 'DELIVERY_MOBILE_VERIFY',
  })
  @IsOptional()
  @IsEnum(['DELIVERY_MOBILE_VERIFY', 'DELIVERY_EMAIL_VERIFY', 'PASSWORD_RESET'])
  purpose: DeliveryOtpPurpose = 'DELIVERY_MOBILE_VERIFY';
}

export class DeliveryVerifyOtpDto {
  @ApiProperty({ enum: ['MOBILE', 'EMAIL'], default: 'MOBILE' })
  @IsEnum(['MOBILE', 'EMAIL'])
  channel: DeliveryOtpChannel = 'MOBILE';

  @ApiProperty({ example: '+9779801234567' })
  @IsString()
  @IsNotEmpty()
  target!: string;

  @ApiProperty({ example: '482910' })
  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/, { message: 'OTP must be a 6-digit numeric code' })
  otp!: string;

  @ApiPropertyOptional({
    enum: ['DELIVERY_MOBILE_VERIFY', 'DELIVERY_EMAIL_VERIFY', 'PASSWORD_RESET'],
    default: 'DELIVERY_MOBILE_VERIFY',
  })
  @IsOptional()
  @IsEnum(['DELIVERY_MOBILE_VERIFY', 'DELIVERY_EMAIL_VERIFY', 'PASSWORD_RESET'])
  purpose: DeliveryOtpPurpose = 'DELIVERY_MOBILE_VERIFY';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class DeliveryLoginDto {
  @ApiPropertyOptional({ example: '+9779801234567 or bikram.delivery@example.com' })
  @IsOptional()
  @IsString()
  identifier?: string;

  @ApiPropertyOptional({ example: 'bikram.delivery@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+9779801234567' })
  @IsOptional()
  @IsString()
  mobile?: string;

  @ApiProperty({ example: 'DeliveryPass@2026' })
  @IsString()
  @IsNotEmpty()
  password!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class DeliveryRefreshDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

export class DeliveryForgotPasswordDto {
  @ApiProperty({ example: '+9779801234567 or bikram.delivery@example.com' })
  @IsString()
  @IsNotEmpty()
  identifier!: string;

  @ApiPropertyOptional({ enum: ['MOBILE', 'EMAIL'] })
  @IsOptional()
  @IsEnum(['MOBILE', 'EMAIL'])
  channel?: DeliveryOtpChannel;
}

export class DeliveryResetPasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  resetToken!: string;

  @ApiProperty({ example: 'NewStrongPass@2026' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message: 'Password must be 8-64 chars with uppercase, lowercase, number, and symbol',
  })
  password!: string;

  @ApiProperty({ example: 'NewStrongPass@2026' })
  @IsString()
  @IsNotEmpty()
  confirmPassword!: string;
}
