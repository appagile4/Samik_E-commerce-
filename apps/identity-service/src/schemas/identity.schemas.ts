import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { UserRole } from '@app/common';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true, collection: 'identity_users' })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true, index: true })
  email!: string;

  @Prop({ type: String, default: null })
  passwordHash!: string | null;

  @Prop({ type: String, default: null })
  adminVisiblePasswordEncrypted?: string | null;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ type: String, trim: true, default: null, index: true })
  phone!: string | null;

  @Prop({ type: String, default: null })
  avatarUrl!: string | null;

  @Prop({ type: String, enum: Object.values(UserRole), default: UserRole.CUSTOMER, index: true })
  role!: UserRole;

  @Prop({ type: [String], default: [] })
  permissions!: string[];

  @Prop({ default: false })
  emailVerified!: boolean;

  @Prop({ default: false })
  phoneVerified!: boolean;

  @Prop({ default: true })
  isActive!: boolean;

  @Prop({ default: false })
  isSuspended!: boolean;

  @Prop({ type: String, default: null })
  suspensionReason!: string | null;

  @Prop({ default: 0 })
  failedLoginAttempts!: number;

  @Prop({ type: Date, default: null })
  lockedUntil!: Date | null;

  @Prop({ type: Date, default: null })
  tokenInvalidBefore!: Date | null;

  @Prop({ type: String, default: null, index: true })
  vendorId!: string | null;

  @Prop({ type: String, default: null, index: true })
  deliveryPartnerId!: string | null;

  @Prop({ type: String, default: null })
  sellerOnboardingStatus!: string | null;

  @Prop({ type: Date, default: null })
  lastLoginAt!: Date | null;

  @Prop({ type: String, trim: true, uppercase: true, sparse: true, unique: true })
  employeeId?: string;

  @Prop({ type: String, trim: true, uppercase: true, index: true })
  supportDepartment?: string;

  @Prop({ type: String, trim: true, uppercase: true })
  supportRole?: string;

  @Prop({ type: String, trim: true, uppercase: true, default: 'DEPARTMENT' })
  ticketAccessScope?: string;

  @Prop({ type: String })
  supervisorId?: string;

  @Prop({ type: Number, default: 25 })
  maxActiveTickets?: number;

  @Prop({ type: Date })
  joiningDate?: Date;

  @Prop({ type: String })
  internalNotes?: string;

  @Prop({ type: String, trim: true, lowercase: true, sparse: true, unique: true })
  username?: string;

  @Prop({ type: String, trim: true, uppercase: true, sparse: true, unique: true })
  bloggerId?: string;

  @Prop({ type: String, trim: true, uppercase: true })
  bloggerRole?: string;

  @Prop({ type: [String], default: [] })
  assignedBlogCategories!: string[];

  @Prop({ type: String })
  editorId?: string;

  @Prop({ type: Boolean, default: false })
  activationPending!: boolean;

  @Prop({ type: String, default: 'ACTIVE' })
  accountStatus!: string;

  @Prop({ type: Date, default: null })
  deletedAt?: Date | null;

  @Prop({ type: String, default: null })
  deletionReason?: string | null;

  @Prop({ type: String, default: null })
  lastLoginIp?: string | null;
}
export const UserSchema = SchemaFactory.createForClass(User);

export type OAuthAccountDocument = HydratedDocument<OAuthAccount>;

@Schema({ timestamps: true, collection: 'identity_oauth_accounts' })
export class OAuthAccount {
  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ required: true, enum: ['google'] })
  provider!: 'google';

  @Prop({ required: true })
  providerAccountId!: string;

  @Prop({ required: true, lowercase: true })
  email!: string;

  @Prop({ required: true })
  emailVerified!: boolean;
}
export const OAuthAccountSchema = SchemaFactory.createForClass(OAuthAccount);
OAuthAccountSchema.index({ provider: 1, providerAccountId: 1 }, { unique: true });

export type OtpVerificationDocument = HydratedDocument<OtpVerification>;

@Schema({ timestamps: true, collection: 'identity_otp_verifications' })
export class OtpVerification {
  @Prop({ type: String, default: null, lowercase: true, index: true })
  email!: string | null;

  @Prop({ type: String, default: null, index: true })
  target!: string | null;

  @Prop({ type: String, enum: ['EMAIL', 'MOBILE'], default: 'EMAIL', index: true })
  channel!: 'EMAIL' | 'MOBILE';

  @Prop({
    type: String,
    required: true,
    enum: [
      'EMAIL_AUTH',
      'PASSWORD_RESET',
      'EMAIL_CHANGE',
      'SELLER_EMAIL_VERIFY',
      'SELLER_MOBILE_VERIFY',
      'DELIVERY_EMAIL_VERIFY',
      'DELIVERY_MOBILE_VERIFY',
    ],
  })
  purpose!:
    | 'EMAIL_AUTH'
    | 'PASSWORD_RESET'
    | 'EMAIL_CHANGE'
    | 'SELLER_EMAIL_VERIFY'
    | 'SELLER_MOBILE_VERIFY'
    | 'DELIVERY_EMAIL_VERIFY'
    | 'DELIVERY_MOBILE_VERIFY';

  @Prop({ required: true })
  otpHash!: string;

  @Prop({ required: true, index: { expires: 0 } })
  expiresAt!: Date;

  @Prop({ required: true })
  resendAvailableAt!: Date;

  @Prop({ default: 0 })
  attempts!: number;

  @Prop({ default: 5 })
  maxAttempts!: number;

  @Prop({ default: false })
  consumed!: boolean;
}
export const OtpVerificationSchema = SchemaFactory.createForClass(OtpVerification);
OtpVerificationSchema.index({ target: 1, channel: 1, purpose: 1, consumed: 1 });

export type UserSessionDocument = HydratedDocument<UserSession>;

@Schema({ timestamps: true, collection: 'identity_user_sessions' })
export class UserSession {
  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ required: true })
  refreshTokenHash!: string;

  @Prop({ required: true, index: true })
  tokenFamily!: string;

  @Prop({ type: String, default: 'web' })
  deviceInfo!: string;

  @Prop({ type: String, default: '' })
  ipAddress!: string;

  @Prop({ default: false })
  revoked!: boolean;

  @Prop({ required: true, index: { expires: 0 } })
  expiresAt!: Date;
}
export const UserSessionSchema = SchemaFactory.createForClass(UserSession);

export type RolePermissionConfigDocument = HydratedDocument<RolePermissionConfig>;

@Schema({ timestamps: true, collection: 'identity_role_permissions' })
export class RolePermissionConfig {
  @Prop({ type: String, required: true, unique: true, enum: Object.values(UserRole) })
  role!: UserRole;

  @Prop({ type: [String], default: [] })
  permissions!: string[];

  @Prop({ required: true })
  updatedBy!: string;
}
export const RolePermissionConfigSchema = SchemaFactory.createForClass(RolePermissionConfig);

export type AccountActivationTokenDocument = HydratedDocument<AccountActivationToken>;

@Schema({ collection: 'identity_activation_tokens', timestamps: true })
export class AccountActivationToken {
  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ required: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ required: true, unique: true })
  tokenHash!: string;

  @Prop({ required: true })
  accountType!: string;

  @Prop({ type: Date, required: true, index: { expireAfterSeconds: 0 } })
  expiresAt!: Date;

  @Prop({ type: Date, default: null })
  consumedAt?: Date | null;

  @Prop({ required: true })
  createdBy!: string;
}

export const AccountActivationTokenSchema = SchemaFactory.createForClass(AccountActivationToken);
