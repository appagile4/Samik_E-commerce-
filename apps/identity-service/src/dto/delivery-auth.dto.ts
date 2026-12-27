import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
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
  @IsString({ message: 'Please enter your full name.' })
  @MinLength(2, { message: 'Full name must be at least 2 characters long.' })
  fullName!: string;

  @ApiProperty({ example: '+9779801234567' })
  @IsInternationalPhone()
  mobile!: string;

  @ApiProperty({ example: 'bikram.delivery@example.com' })
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;

  @ApiProperty({ example: 'DeliveryPass@2026' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message:
      'Password must be 8–64 characters and include uppercase, lowercase, number, and symbol.',
  })
  password!: string;

  @ApiProperty({ example: 'DeliveryPass@2026' })
  @IsString({ message: 'Please confirm your password.' })
  @IsNotEmpty({ message: 'Please confirm your password.' })
  confirmPassword!: string;

  @ApiPropertyOptional({ example: 'Android 15 / Pixel 8' })
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class DeliverySendOtpDto {
  @ApiProperty({ enum: ['MOBILE', 'EMAIL'], default: 'MOBILE' })
  @IsEnum(['MOBILE', 'EMAIL'], { message: 'Please select Mobile or Email verification.' })
  channel: DeliveryOtpChannel = 'MOBILE';

  @ApiProperty({ example: '+9779801234567' })
  @IsString({ message: 'Please enter your mobile number or email address.' })
  @IsNotEmpty({ message: 'Please enter your mobile number or email address.' })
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
  @IsEnum(['MOBILE', 'EMAIL'], { message: 'Please select Mobile or Email verification.' })
  channel: DeliveryOtpChannel = 'MOBILE';

  @ApiProperty({ example: '+9779801234567' })
  @IsString({ message: 'Please enter your mobile number or email address.' })
  @IsNotEmpty({ message: 'Please enter your mobile number or email address.' })
  target!: string;

  @ApiProperty({ example: '482910' })
  @IsString({ message: 'Please enter the 6-digit verification code.' })
  @Length(6, 6, { message: 'Verification code must be 6 digits.' })
  @Matches(/^\d{6}$/, { message: 'Verification code must contain 6 digits.' })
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
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email?: string;

  @ApiPropertyOptional({ example: '+9779801234567' })
  @IsOptional()
  @IsString()
  mobile?: string;

  @ApiProperty({ example: 'DeliveryPass@2026' })
  @IsString({ message: 'Please enter your password.' })
  @IsNotEmpty({ message: 'Please enter your password.' })
  password!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class DeliveryRefreshDto {
  @ApiProperty()
  @IsString({ message: 'Session verification is required. Please sign in again.' })
  @IsNotEmpty({ message: 'Session verification is required. Please sign in again.' })
  refreshToken!: string;
}

export class DeliveryForgotPasswordDto {
  @ApiProperty({ example: '+9779801234567 or bikram.delivery@example.com' })
  @IsString({ message: 'Please enter your registered email address or mobile number.' })
  @IsNotEmpty({ message: 'Please enter your registered email address or mobile number.' })
  identifier!: string;

  @ApiPropertyOptional({ enum: ['MOBILE', 'EMAIL'] })
  @IsOptional()
  @IsEnum(['MOBILE', 'EMAIL'], { message: 'Please select Mobile or Email verification.' })
  channel?: DeliveryOtpChannel;
}

export class DeliveryResetPasswordDto {
  @ApiProperty()
  @IsString({ message: 'Your password reset session is missing or expired. Please request a new code.' })
  @IsNotEmpty({ message: 'Your password reset session is missing or expired. Please request a new code.' })
  resetToken!: string;

  @ApiProperty({ example: 'NewStrongPass@2026' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message:
      'Password must be 8–64 characters and include uppercase, lowercase, number, and symbol.',
  })
  password!: string;

  @ApiProperty({ example: 'NewStrongPass@2026' })
  @IsString({ message: 'Please confirm your new password.' })
  @IsNotEmpty({ message: 'Please confirm your new password.' })
  confirmPassword!: string;
}

export class DeliveryDeleteAccountDto {
  @ApiProperty({ example: 'DELETE' })
  @IsString({ message: 'Please type DELETE to confirm permanent account deletion.' })
  @IsNotEmpty({ message: 'Please type DELETE to confirm permanent account deletion.' })
  confirmationText!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
