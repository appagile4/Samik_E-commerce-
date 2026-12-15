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
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @IsString()
  @IsNotEmpty()
  password!: string;

  @ApiPropertyOptional({ example: 'Chrome 131 / Windows' })
  @IsOptional()
  @IsString()
  deviceInfo?: string;

  @ApiPropertyOptional({ enum: AuthPortal })
  @IsOptional()
  @IsEnum(AuthPortal)
  portal?: AuthPortal;
}

export class RequestOtpDto {
  @ApiProperty({ example: 'customer@example.com.np' })
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({ enum: ['EMAIL_AUTH', 'PASSWORD_RESET'], default: 'EMAIL_AUTH' })
  @IsOptional()
  @IsEnum(['EMAIL_AUTH', 'PASSWORD_RESET'])
  purpose: 'EMAIL_AUTH' | 'PASSWORD_RESET' = 'EMAIL_AUTH';
}

export class VerifyOtpDto {
  @ApiProperty({ example: 'customer@example.com.np' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '482910' })
  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/, { message: 'OTP must be a 6-digit code' })
  otp!: string;

  @ApiPropertyOptional({ enum: ['EMAIL_AUTH', 'PASSWORD_RESET'], default: 'EMAIL_AUTH' })
  @IsOptional()
  @IsEnum(['EMAIL_AUTH', 'PASSWORD_RESET'])
  purpose: 'EMAIL_AUTH' | 'PASSWORD_RESET' = 'EMAIL_AUTH';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class CompleteEmailRegistrationDto {
  @ApiProperty({ description: 'Registration token issued after email OTP verification' })
  @IsString()
  @IsNotEmpty()
  registrationToken!: string;

  @ApiProperty({ example: 'Aarav Shrestha' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: '+9779801234567' })
  @IsNepalPhone()
  phone!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message: 'Password must be 8-64 chars with uppercase, lowercase, number, and symbol',
  })
  password!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @IsString()
  @IsNotEmpty()
  confirmPassword!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  avatarUrl?: string;
}

export class PartnerOrVendorSignupDto {
  @ApiProperty({ example: 'Sita Gurung' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: 'sita.store@example.com.np' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '+9779812345678' })
  @IsNepalPhone()
  phone!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message: 'Password must be 8-64 chars with uppercase, lowercase, number, and symbol',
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
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiPropertyOptional({ description: 'PKCE code verifier from expo-auth-session' })
  @IsOptional()
  @IsString()
  codeVerifier?: string;

  @ApiProperty({ description: 'Mobile redirect URI used to start Google OAuth request' })
  @IsString()
  @IsNotEmpty()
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
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deviceInfo?: string;
}

export class ExchangeGoogleAuthCodeDto {
  @ApiProperty({ description: 'Raw Google OAuth authorization code received on frontend callback' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ description: 'Signed OAuth CSRF state parameter' })
  @IsString()
  @IsNotEmpty()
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
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

export class SetupPasswordDto {
  @ApiProperty()
  @Matches(STRONG_PASSWORD_REGEX, {
    message: 'Password must be 8-64 chars with uppercase, lowercase, number, and symbol',
  })
  password!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  confirmPassword!: string;
}

export class ChangePasswordDto extends SetupPasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;
}

export class ResetPasswordDto extends SetupPasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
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
  @IsEnum(UserRole)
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
  @IsString()
  @IsNotEmpty()
  identifier?: string;

  @ApiPropertyOptional({ description: 'Email address alias' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @IsString()
  @IsNotEmpty()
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
  @IsString()
  @IsNotEmpty()
  token!: string;
}

export class CompleteActivationDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  token!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message: 'Password must be 8-64 chars with uppercase, lowercase, number, and symbol',
  })
  password!: string;

  @ApiProperty({ example: 'StrongPass@123' })
  @IsString()
  @IsNotEmpty()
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
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: 'staff.ops@shopixo.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: '+9779801234567' })
  @IsNepalPhone()
  phone!: string;

  @ApiProperty({ example: 'StaffAdmin@2026' })
  @Matches(STRONG_PASSWORD_REGEX, {
    message: 'Password must be 8-64 chars with uppercase, lowercase, number, and symbol',
  })
  password!: string;

  @ApiProperty({ enum: STAFF_ADMIN_ROLES })
  @IsIn(STAFF_ADMIN_ROLES, {
    message: 'Staff Admin role must be a valid departmental or staff admin role (never SUPER_ADMIN or non-staff)',
  })
  role!: UserRole;

  @ApiPropertyOptional({ enum: Permission, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(Permission, { each: true })
  permissions?: Permission[];
}
