import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  AuthPortal,
  BloggerRoleType,
  Permission,
  STAFF_ADMIN_ROLES,
  SupportStaffRole,
  TicketAccessScope,
  UserRole,
} from '@app/common';
import { IsNepalPhone } from '@app/validation';

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;

export class PasswordLoginDto {
  @ApiProperty({ example: 'customer@example.com.np' })
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @IsString({ message: 'Please enter your password.' })
  @IsNotEmpty({ message: 'Please enter your password.' })
  password!: string;

  @ApiPropertyOptional({ example: 'Chrome 131 / Windows' })
  @IsOptional()
  @IsString()
  deviceInfo?: string;

  @ApiPropertyOptional({ enum: AuthPortal })
  @IsOptional()
  @IsEnum(AuthPortal, { message: 'Invalid login portal selected.' })
  portal?: AuthPortal;
}

export class RequestOtpDto {
  @ApiProperty({ example: 'customer@example.com.np' })
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;

  @ApiPropertyOptional({ enum: ['EMAIL_AUTH', 'PASSWORD_RESET'], default: 'EMAIL_AUTH' })
  @IsOptional()
  @IsEnum(['EMAIL_AUTH', 'PASSWORD_RESET'], {
    message: 'Invalid verification request type.',
  })
  purpose: 'EMAIL_AUTH' | 'PASSWORD_RESET' = 'EMAIL_AUTH';
}

export class VerifyOtpDto {
  @ApiProperty({ example: 'customer@example.com.np' })
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;

  @ApiProperty({ example: '482910' })
  @IsString({ message: 'Please enter the 6-digit verification code.' })
  @Length(6, 6, { message: 'Verification code must be 6 digits.' })
  @Matches(/^\d{6}$/, { message: 'Verification code must contain 6 digits.' })
  otp!: string;

  @ApiPropertyOptional({ enum: ['EMAIL_AUTH', 'PASSWORD_RESET'], default: 'EMAIL_AUTH' })
  @IsOptional()
  @IsEnum(['EMAIL_AUTH', 'PASSWORD_RESET'], {
    message: 'Invalid verification request type.',
  })
  purpose: 'EMAIL_AUTH' | 'PASSWORD_RESET' = 'EMAIL_AUTH';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class CompleteEmailRegistrationDto {
  @ApiProperty({ description: 'Registration token issued after email OTP verification' })
  @IsString({ message: 'Your email verification session has expired. Please verify your email again.' })
  @IsNotEmpty({ message: 'Your email verification session has expired. Please verify your email again.' })
  registrationToken!: string;

  @ApiProperty({ example: 'Aarav Shrestha' })
  @IsString({ message: 'Please enter your full name.' })
  @MinLength(2, { message: 'Full name must be at least 2 characters long.' })
  fullName!: string;

  @ApiProperty({ example: '+9779801234567' })
  @IsNepalPhone()
  phone!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message:
      'Password must be 8–64 characters and include uppercase, lowercase, number, and symbol.',
  })
  password!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @IsString({ message: 'Please confirm your password.' })
  @IsNotEmpty({ message: 'Please confirm your password.' })
  confirmPassword!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  avatarUrl?: string;
}

export class PartnerOrVendorSignupDto {
  @ApiProperty({ example: 'Sita Gurung' })
  @IsString({ message: 'Please enter your full name.' })
  @MinLength(2, { message: 'Full name must be at least 2 characters long.' })
  fullName!: string;

  @ApiProperty({ example: 'sita.store@example.com.np' })
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;

  @ApiProperty({ example: '+9779812345678' })
  @IsNepalPhone()
  phone!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message:
      'Password must be 8–64 characters and include uppercase, lowercase, number, and symbol.',
  })
  password!: string;
}

export class GoogleIdTokenDto {
  @ApiPropertyOptional({ description: 'Google OAuth ID token (JWT)' })
  @IsOptional()
  @IsString()
  idToken?: string;

  @ApiPropertyOptional({ description: 'Google OAuth access token (when OpenID idToken is omitted)' })
  @IsOptional()
  @IsString()
  accessToken?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class ExchangeMobileGoogleCodeDto {
  @ApiProperty({ description: 'Google PKCE authorization code returned to mobile redirect URI' })
  @IsString({ message: 'Google sign-in details could not be verified. Please try again.' })
  @IsNotEmpty({ message: 'Google sign-in details could not be verified. Please try again.' })
  code!: string;

  @ApiPropertyOptional({ description: 'PKCE code verifier from expo-auth-session' })
  @IsOptional()
  @IsString()
  codeVerifier?: string;

  @ApiProperty({ description: 'Mobile redirect URI used to start Google OAuth request' })
  @IsString({ message: 'Google sign-in details could not be verified. Please try again.' })
  @IsNotEmpty({ message: 'Google sign-in details could not be verified. Please try again.' })
  redirectUri!: string;

  @ApiPropertyOptional({ description: 'Google OAuth Client ID (Android / iOS / Web)' })
  @IsOptional()
  @IsString()
  clientId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class ExchangeGoogleCodeDto {
  @ApiProperty({ description: 'Single-use OAuth exchange code returned from Google callback' })
  @IsString({ message: 'Google sign-in details could not be verified. Please try again.' })
  @IsNotEmpty({ message: 'Google sign-in details could not be verified. Please try again.' })
  code!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class ExchangeGoogleAuthCodeDto {
  @ApiProperty({ description: 'Raw Google OAuth authorization code received on frontend callback' })
  @IsString({ message: 'Google sign-in details could not be verified. Please try again.' })
  @IsNotEmpty({ message: 'Google sign-in details could not be verified. Please try again.' })
  code!: string;

  @ApiProperty({ description: 'Signed OAuth CSRF state parameter' })
  @IsString({ message: 'Your Google sign-in session could not be verified. Please try again.' })
  @IsNotEmpty({ message: 'Your Google sign-in session could not be verified. Please try again.' })
  state!: string;

  @ApiPropertyOptional({ description: 'Optional frontend callback URI override' })
  @IsOptional()
  @IsString()
  redirectUri?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString({ message: 'Your session verification failed. Please sign in again.' })
  @IsNotEmpty({ message: 'Your session verification failed. Please sign in again.' })
  refreshToken!: string;
}

export class SetupPasswordDto {
  @ApiProperty()
  @Matches(STRONG_PASSWORD_REGEX, {
    message:
      'Password must be 8–64 characters and include uppercase, lowercase, number, and symbol.',
  })
  password!: string;

  @ApiProperty()
  @IsString({ message: 'Please confirm your password.' })
  @IsNotEmpty({ message: 'Please confirm your password.' })
  confirmPassword!: string;
}

export class ChangePasswordDto extends SetupPasswordDto {
  @ApiProperty()
  @IsString({ message: 'Please enter your current password.' })
  @IsNotEmpty({ message: 'Please enter your current password.' })
  currentPassword!: string;
}

export class ResetPasswordDto extends SetupPasswordDto {
  @ApiProperty()
  @IsString({ message: 'Your password reset session is missing or expired. Please request a new code.' })
  @IsNotEmpty({ message: 'Your password reset session is missing or expired. Please request a new code.' })
  resetToken!: string;
}

export class UpdateRolePermissionsDto {
  @ApiProperty({ enum: Permission, isArray: true })
  @IsArray()
  @IsEnum(Permission, { each: true })
  permissions!: Permission[];
}

export class AssignUserRoleDto {
  @ApiProperty({ enum: UserRole })
  @IsEnum(UserRole, { message: 'Please select a valid role.' })
  role!: UserRole;

  @ApiPropertyOptional({ enum: Permission, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(Permission, { each: true })
  permissions?: Permission[];
}

export class PortalIdentifierLoginDto {
  @ApiPropertyOptional({ description: 'Email address, Employee ID, Username, or Blogger ID' })
  @IsOptional()
  @IsString({ message: 'Please enter your email address, Employee ID, or username.' })
  @IsNotEmpty({ message: 'Please enter your email address, Employee ID, or username.' })
  identifier?: string;

  @ApiPropertyOptional({ description: 'Email address alias' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @IsString({ message: 'Please enter your password.' })
  @IsNotEmpty({ message: 'Please enter your password.' })
  password!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  departmentCode?: string;
}

export class VerifyActivationDto {
  @ApiProperty()
  @IsString({ message: 'Your activation link is invalid or incomplete.' })
  @IsNotEmpty({ message: 'Your activation link is invalid or incomplete.' })
  token!: string;
}

export class CompleteActivationDto {
  @ApiProperty()
  @IsString({ message: 'Your activation link is invalid or incomplete.' })
  @IsNotEmpty({ message: 'Your activation link is invalid or incomplete.' })
  token!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message:
      'Password must be 8–64 characters and include uppercase, lowercase, number, and symbol.',
  })
  password!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @IsString({ message: 'Please confirm your password.' })
  @IsNotEmpty({ message: 'Please confirm your password.' })
  confirmPassword!: string;
}

export class InternalProvisionManagedUserDto {
  @ApiProperty()
  @IsEmail()
  email!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  avatarUrl?: string;

  @ApiProperty({ enum: UserRole })
  @IsEnum(UserRole)
  role!: UserRole;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  permissions?: string[];

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  accountType!: 'SUPPORT' | 'BLOGGER';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  employeeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supportDepartment?: string;

  @ApiPropertyOptional({ enum: SupportStaffRole })
  @IsOptional()
  @IsString()
  supportRole?: string;

  @ApiPropertyOptional({ enum: TicketAccessScope })
  @IsOptional()
  @IsString()
  ticketAccessScope?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supervisorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  maxActiveTickets?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  joiningDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  internalNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  username?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bloggerId?: string;

  @ApiPropertyOptional({ enum: BloggerRoleType })
  @IsOptional()
  @IsString()
  bloggerRole?: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  assignedBlogCategories?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  editorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  accountStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  password?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  createdBy!: string;
}

export class InternalSetManagedPasswordDto {
  @ApiProperty({ example: 'Support@2026' })
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  password!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  revokeSessions?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  actorId?: string;
}

export class InternalUpdateManagedUserSecurityDto {
  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  permissions?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supportDepartment?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supportRole?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ticketAccessScope?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supervisorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  maxActiveTickets?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bloggerRole?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  assignedBlogCategories?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  editorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  accountStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  isSuspended?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  suspensionReason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  avatarUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  revokeSessions?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  actorId?: string;
}

export class CreateStaffAdminDto {
  @ApiProperty({ example: 'Nisha Karki' })
  @IsString({ message: 'Please enter the staff member’s full name.' })
  @MinLength(2, { message: 'Full name must be at least 2 characters long.' })
  fullName!: string;

  @ApiProperty({ example: 'staff.ops@shopixo.com' })
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  email!: string;

  @ApiProperty({ example: '+9779801234567' })
  @IsNepalPhone()
  phone!: string;

  @ApiProperty({ example: 'StaffAdmin@2026' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message:
      'Password must be 8–64 characters and include uppercase, lowercase, number, and symbol.',
  })
  password!: string;

  @ApiProperty({ enum: STAFF_ADMIN_ROLES })
  @IsIn(STAFF_ADMIN_ROLES, {
    message: 'Please select a valid Staff Admin role.',
  })
  role!: UserRole;

  @ApiPropertyOptional({ enum: Permission, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(Permission, { each: true })
  permissions?: Permission[];
}

export class DeleteAccountDto {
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
