import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { randomUUID } from 'crypto';
import type { Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import {
  AuthPortal,
  buildPortalAccessDeniedMessage,
  Permission,
  RequestUserContext,
  ROLE_DEFAULT_PERMISSIONS,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import { normalizePhoneNumber } from '@app/validation';
import {
  DeliveryDeleteAccountDto,
  DeliveryForgotPasswordDto,
  DeliveryLoginDto,
  DeliveryOtpChannel,
  DeliveryOtpPurpose,
  DeliveryRegisterDto,
  DeliveryResetPasswordDto,
  DeliverySendOtpDto,
  DeliveryVerifyOtpDto,
} from './dto/delivery-auth.dto';
import {
  OtpVerification,
  OtpVerificationDocument,
  RolePermissionConfig,
  RolePermissionConfigDocument,
  User,
  UserDocument,
  UserSession,
  UserSessionDocument,
} from './schemas/identity.schemas';

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

@Injectable()
export class DeliveryAuthService {
  private readonly logger = new Logger(DeliveryAuthService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(OtpVerification.name) private readonly otpModel: Model<OtpVerificationDocument>,
    @InjectModel(UserSession.name) private readonly sessionModel: Model<UserSessionDocument>,
    @InjectModel(RolePermissionConfig.name)
    private readonly roleConfigModel: Model<RolePermissionConfigDocument>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly rabbitmq: RabbitmqService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async register(dto: DeliveryRegisterDto, ipAddress = '') {
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException({
        message: 'Password and confirm password do not match',
        errorCode: 'PASSWORD_MISMATCH',
      });
    }

    const email = dto.email.trim().toLowerCase();
    const phone = normalizePhoneNumber(dto.mobile);

    const existing = await this.userModel.findOne({ $or: [{ email }, { phone }] }).lean();
    if (existing) {
      if (existing.email === email) {
        throw new ConflictException({
          message:
            'An account already exists with this email address. Please sign in through its assigned portal or use a dedicated email.',
          errorCode: 'EMAIL_ALREADY_EXISTS',
        });
      }
      throw new ConflictException({
        message:
          'An account already exists with this mobile number. Please sign in through its assigned portal or use a dedicated mobile number.',
        errorCode: 'MOBILE_ALREADY_EXISTS',
      });
    }

    const passwordHash = await CryptoSecurityUtil.hashPassword(dto.password);
    const defaultPerms = ROLE_DEFAULT_PERMISSIONS[UserRole.DELIVERY_PARTNER] ?? [];

    const user = await this.userModel.create({
      email,
      passwordHash,
      fullName: dto.fullName.trim(),
      phone,
      role: UserRole.DELIVERY_PARTNER,
      permissions: defaultPerms,
      emailVerified: false,
      phoneVerified: false,
      isActive: true,
      isSuspended: false,
      accountStatus: 'ACTIVE',
    });

    await this.rabbitmq
      .publish(
        DomainEventName.DELIVERY_PARTNER_REGISTERED,
        {
          userId: user.id,
          email: user.email,
          mobile: user.phone,
          fullName: user.fullName,
        },
        { producer: 'identity-service' },
      )
      .catch(() => undefined);

    let otpDispatch: {
      channel: 'MOBILE';
      maskedTarget: string;
      expiresAt: string;
      resendAvailableAt: string;
    } | null = null;

    try {
      const issued = await this.dispatchOtpInternal(
        'MOBILE',
        phone,
        'DELIVERY_MOBILE_VERIFY',
        user.email,
        ipAddress,
      );
      otpDispatch = {
        channel: 'MOBILE',
        maskedTarget: issued.maskedTarget,
        expiresAt: issued.expiresAt,
        resendAvailableAt: issued.resendAvailableAt,
      };
    } catch (err) {
      this.logger.warn(`Initial delivery OTP dispatch deferred: ${(err as Error).message}`);
    }

    const session = await this.issueSessionTokens(user, dto.deviceInfo || 'mobile', ipAddress);
    return {
      ...session,
      requiresMobileVerification: true,
      otpDispatch,
    };
  }

  async sendOtp(dto: DeliverySendOtpDto, ipAddress = '') {
    const channel: DeliveryOtpChannel = dto.channel;
    const purpose: DeliveryOtpPurpose =
      dto.purpose || (channel === 'EMAIL' ? 'DELIVERY_EMAIL_VERIFY' : 'DELIVERY_MOBILE_VERIFY');

    const normalizedTarget = this.normalizeOtpTarget(channel, dto.target);
    const user = await this.userModel.findOne(
      channel === 'EMAIL' ? { email: normalizedTarget } : { phone: normalizedTarget },
    );

    if (!user) {
      throw new NotFoundException({
        message: 'No Delivery Partner account was found for that contact',
        errorCode: 'DELIVERY_ACCOUNT_NOT_FOUND',
      });
    }

    if (user.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException({
        message: buildPortalAccessDeniedMessage(
          user.role,
          AuthPortal.DELIVERY,
          user.supportDepartment,
        ),
        errorCode: 'ROLE_PORTAL_MISMATCH',
      });
    }
    if (user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      throw new ForbiddenException({
        message: 'This delivery partner account has been deleted and can no longer be accessed.',
        errorCode: 'ACCOUNT_DELETED',
      });
    }

    return this.dispatchOtpInternal(channel, normalizedTarget, purpose, user.email, ipAddress);
  }

  async verifyOtp(dto: DeliveryVerifyOtpDto, ipAddress = '') {
    const channel: DeliveryOtpChannel = dto.channel;
    const purpose: DeliveryOtpPurpose =
      dto.purpose || (channel === 'EMAIL' ? 'DELIVERY_EMAIL_VERIFY' : 'DELIVERY_MOBILE_VERIFY');
    const normalizedTarget = this.normalizeOtpTarget(channel, dto.target);

    await this.consumeScopedOtp({
      channel,
      target: normalizedTarget,
      purpose,
      otp: dto.otp.trim(),
    });

    const user = await this.userModel.findOne(
      channel === 'EMAIL' ? { email: normalizedTarget } : { phone: normalizedTarget },
    );

    if (!user) {
      throw new NotFoundException('Delivery Partner account not found');
    }
    if (user.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException({
        message: buildPortalAccessDeniedMessage(
          user.role,
          AuthPortal.DELIVERY,
          user.supportDepartment,
        ),
        errorCode: 'ROLE_PORTAL_MISMATCH',
      });
    }
    if (user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      throw new ForbiddenException({
        message: 'This delivery partner account has been deleted and can no longer be accessed.',
        errorCode: 'ACCOUNT_DELETED',
      });
    }

    if (purpose === 'PASSWORD_RESET') {
      const resetToken = await this.jwtService.signAsync(
        {
          sub: user.id,
          purpose: 'PASSWORD_RESET',
          portal: AuthPortal.DELIVERY,
        },
        {
          secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
          expiresIn: '10m',
        },
      );
      return {
        verified: true,
        purpose,
        resetToken,
        expiresInSeconds: 600,
      };
    }

    if (channel === 'MOBILE') {
      user.phoneVerified = true;
    } else {
      user.emailVerified = true;
    }
    await user.save();

    const session = await this.issueSessionTokens(user, dto.deviceInfo || 'mobile', ipAddress);
    return {
      verified: true,
      channel,
      purpose,
      phoneVerified: Boolean(user.phoneVerified),
      emailVerified: Boolean(user.emailVerified),
      ...session,
    };
  }

  async login(dto: DeliveryLoginDto, ipAddress = '') {
    const rawIdentifier = (dto.identifier || dto.email || dto.mobile || '').trim();
    if (!rawIdentifier) {
      throw new BadRequestException({
        message: 'Please enter your email address or mobile number.',
        errorCode: 'IDENTIFIER_REQUIRED',
      });
    }

    const isEmail = rawIdentifier.includes('@');
    const query = isEmail
      ? { email: rawIdentifier.toLowerCase() }
      : { phone: this.safeNormalizePhone(rawIdentifier) };

    const user = await this.userModel.findOne(query);
    if (user && (user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED')) {
      throw new ForbiddenException({
        message: 'This delivery partner account has been permanently deleted.',
        errorCode: 'ACCOUNT_DELETED',
      });
    }
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException({
        message: 'Incorrect credentials. Please check your details and try again.',
        errorCode: 'INVALID_CREDENTIALS',
      });
    }

    if (user.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException({
        message: buildPortalAccessDeniedMessage(
          user.role,
          AuthPortal.DELIVERY,
          user.supportDepartment,
        ),
        errorCode: 'ROLE_PORTAL_MISMATCH',
      });
    }

    if (user.isSuspended || !user.isActive || user.accountStatus === 'DEACTIVATED') {
      throw new ForbiddenException({
        message:
          user.suspensionReason ||
          'Your delivery partner account has been suspended or disabled. Please contact support.',
        errorCode: 'ACCOUNT_SUSPENDED',
      });
    }

    const validPassword = await CryptoSecurityUtil.verifyPassword(dto.password, user.passwordHash);
    if (!validPassword) {
      await this.userModel.updateOne(
        { _id: user._id },
        { $inc: { failedLoginAttempts: 1 }, $set: { lockedUntil: null } },
      );
      throw new UnauthorizedException({
        message: 'Incorrect credentials. Please check your details and try again.',
        errorCode: 'INVALID_CREDENTIALS',
      });
    }

    await this.userModel.updateOne(
      { _id: user._id },
      {
        $set: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
          lastLoginIp: ipAddress || null,
        },
      },
    );

    await this.rabbitmq
      .publish(
        DomainEventName.SECURITY_LOGIN_ALERT,
        {
          userId: user.id,
          email: user.email,
          method: 'PASSWORD',
          portal: AuthPortal.DELIVERY,
          ipAddress,
        },
        { producer: 'identity-service' },
      )
      .catch(() => undefined);

    return this.issueSessionTokens(user, dto.deviceInfo || 'mobile', ipAddress);
  }

  async refresh(refreshToken: string, ipAddress = '') {
    const refreshSecret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    let payload: { sub: string; sid: string; fam: string };
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, { secret: refreshSecret });
    } catch {
      throw new UnauthorizedException({
        message: 'Your session has expired. Please sign in again.',
        errorCode: 'INVALID_REFRESH_TOKEN',
      });
    }

    const session = await this.sessionModel.findById(payload.sid);
    if (!session || session.revoked || session.expiresAt < new Date()) {
      if (session) {
        await this.sessionModel.updateMany(
          { tokenFamily: payload.fam },
          { $set: { revoked: true } },
        );
      }
      throw new UnauthorizedException({
        message: 'Your session has expired. Please sign in again.',
        errorCode: 'SESSION_REVOKED',
      });
    }

    const validHash = CryptoSecurityUtil.verifyHmacHash(
      refreshToken,
      refreshSecret,
      session.refreshTokenHash,
    );
    if (!validHash) {
      await this.sessionModel.updateMany({ tokenFamily: session.tokenFamily }, { $set: { revoked: true } });
      throw new UnauthorizedException({
        message: 'Your session could not be verified. Please sign in again.',
        errorCode: 'INVALID_REFRESH_TOKEN',
      });
    }

    const user = await this.userModel.findById(session.userId);
    if (!user || user.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException({
        message: 'This session does not belong to a Delivery Partner account.',
        errorCode: 'ROLE_PORTAL_MISMATCH',
      });
    }
    if (user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      throw new ForbiddenException({
        message: 'This delivery partner account has been permanently deleted.',
        errorCode: 'ACCOUNT_DELETED',
      });
    }
    if (user.isSuspended || !user.isActive || user.accountStatus === 'DEACTIVATED') {
      throw new ForbiddenException({
        message: 'Your delivery partner account has been suspended or disabled. Please contact support.',
        errorCode: 'ACCOUNT_SUSPENDED',
      });
    }

    await this.sessionModel.updateOne({ _id: session._id }, { $set: { revoked: true } });
    return this.issueSessionTokens(user, session.deviceInfo, ipAddress, session.tokenFamily);
  }

  async forgotPassword(dto: DeliveryForgotPasswordDto, ipAddress = '') {
    const raw = dto.identifier.trim();
    const channel: DeliveryOtpChannel = dto.channel || (raw.includes('@') ? 'EMAIL' : 'MOBILE');
    return this.sendOtp(
      {
        channel,
        target: raw,
        purpose: 'PASSWORD_RESET',
      },
      ipAddress,
    );
  }

  async resetPassword(dto: DeliveryResetPasswordDto) {
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException({
        message: 'Password and confirmation password do not match.',
        errorCode: 'PASSWORD_MISMATCH',
      });
    }

    let payload: { sub: string; purpose: string; portal?: string; iat: number };
    try {
      payload = await this.jwtService.verifyAsync(dto.resetToken, {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new UnauthorizedException({
        message: 'Your password reset session has expired. Please request a new verification code.',
        errorCode: 'INVALID_RESET_TOKEN',
      });
    }

    if (payload.purpose !== 'PASSWORD_RESET') {
      throw new UnauthorizedException({
        message: 'Your password reset session is invalid. Please request a new verification code.',
        errorCode: 'INVALID_RESET_TOKEN',
      });
    }

    const user = await this.userModel.findById(payload.sub);
    if (!user || user.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException({
        message: 'Only Delivery Partner accounts can reset passwords on this portal',
        errorCode: 'ROLE_PORTAL_MISMATCH',
      });
    }
    if (user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      throw new ForbiddenException({
        message: 'This delivery partner account has been permanently deleted.',
        errorCode: 'ACCOUNT_DELETED',
      });
    }

    // Each reset token works once: a reset moves tokenInvalidBefore past the token's issue time
    if (user.tokenInvalidBefore && user.tokenInvalidBefore.getTime() > payload.iat * 1000) {
      throw new UnauthorizedException({
        message: 'This password reset has already been used. Please request a new verification code.',
        errorCode: 'INVALID_RESET_TOKEN',
      });
    }

    user.passwordHash = await CryptoSecurityUtil.hashPassword(dto.password);
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    user.tokenInvalidBefore = new Date();
    await user.save();

    await this.revokeAllSessions(user.id);
    return { reset: true };
  }

  async logout(userId: string, sessionId?: string) {
    if (sessionId) {
      await this.sessionModel.updateOne({ _id: sessionId, userId }, { $set: { revoked: true } });
      if (this.redis) {
        await this.redis.client
          .set(`auth:session:revoked:${sessionId}`, '1', 'EX', 1200)
          .catch(() => undefined);
      }
    }
    const payload = { userId, sessionId: sessionId || null, allSessions: false };
    const published = await this.rabbitmq
      .publish(DomainEventName.USER_LOGGED_OUT, payload, { producer: 'identity-service' })
      .catch(() => false);
    if (!published) {
      await this.dispatchViaEngagementHttp(DomainEventName.USER_LOGGED_OUT, payload).catch(() => undefined);
    }
    return { loggedOut: true };
  }

  /** Used when RabbitMQ is down. */
  private async dispatchViaEngagementHttp(
    eventName: DomainEventName,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const engagementUrl = this.configService.get<string>(
      'ENGAGEMENT_SERVICE_URL',
      'http://localhost:3010',
    );
    const internalSecret = this.configService.get<string>('INTERNAL_SERVICE_SECRET', '');
    if (!internalSecret) return;

    const systemContext: RequestUserContext = {
      userId: 'system-identity-service',
      email: 'system@shopixo.internal',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    };
    const encoded = Buffer.from(JSON.stringify(systemContext), 'utf8').toString('base64');
    const signature = CryptoSecurityUtil.hmacHash(encoded, internalSecret);
    await fetch(`${engagementUrl}/notifications/internal/dispatch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-internal-user-context': encoded,
        'x-internal-signature': signature,
        'x-internal-service-caller': 'identity-service',
      },
      body: JSON.stringify({ eventName, payload }),
    }).catch(() => undefined);
  }

  async getProfile(ctx: RequestUserContext) {
    const user = await this.userModel.findById(ctx.userId).lean();
    if (!user || user.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException('Your delivery partner account could not be found.');
    }
    if (user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      throw new ForbiddenException('This delivery partner account has been permanently deleted.');
    }
    if (user.isSuspended || !user.isActive) {
      throw new ForbiddenException(
        'Your delivery partner account has been suspended or disabled. Please contact support.',
      );
    }
    return {
      id: String(user._id),
      userId: String(user._id),
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      role: user.role,
      deliveryPartnerId: user.deliveryPartnerId ?? null,
      emailVerified: Boolean(user.emailVerified),
      phoneVerified: Boolean(user.phoneVerified),
      isActive: Boolean(user.isActive),
      isSuspended: Boolean(user.isSuspended),
      accountStatus: user.accountStatus || 'ACTIVE',
      hasPasswordConfigured: Boolean(user.passwordHash),
    };
  }

  async getPartnerDeletionEligibility(ctx: RequestUserContext) {
    if (ctx.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException('Delivery partner account checks are restricted to riders.');
    }
    const user = await this.userModel.findById(ctx.userId).lean();
    if (!user || user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      throw new NotFoundException('Delivery partner account not found.');
    }
    const eligibility = await this.checkPartnerDeletionEligibilityInternal(String(user._id));
    return {
      ...eligibility,
      hasPasswordConfigured: Boolean(user.passwordHash),
      requiresPassword: Boolean(user.passwordHash),
    };
  }

  async deletePartnerAccount(ctx: RequestUserContext, dto: DeliveryDeleteAccountDto) {
    if (ctx.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException('Delivery partner self-service deletion is restricted to riders.');
    }
    if ((dto.confirmationText || '').trim().toUpperCase() !== 'DELETE') {
      throw new BadRequestException({
        message: 'Please type DELETE to confirm permanent account deletion.',
        errorCode: 'DELETE_CONFIRMATION_REQUIRED',
      });
    }

    const user = await this.userModel.findById(ctx.userId);
    if (!user || user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      throw new NotFoundException({
        message: 'This delivery partner account has already been deleted.',
        errorCode: 'ACCOUNT_ALREADY_DELETED',
      });
    }

    if (user.passwordHash) {
      if (!dto.currentPassword || !dto.currentPassword.trim()) {
        throw new BadRequestException({
          message: 'Please enter your current password to confirm account deletion.',
          errorCode: 'PASSWORD_REQUIRED',
        });
      }
      const passwordValid = await CryptoSecurityUtil.verifyPassword(
        dto.currentPassword,
        user.passwordHash,
      );
      if (!passwordValid) {
        throw new UnauthorizedException({
          message: 'Incorrect current password. Please try again.',
          errorCode: 'INVALID_CURRENT_PASSWORD',
        });
      }
    }

    const eligibility = await this.checkPartnerDeletionEligibilityInternal(user.id);
    if (!eligibility.eligible) {
      throw new ConflictException({
        message:
          eligibility.blockers[0] ||
          'Please resolve active deliveries, COD settlements, wallet earnings, or deposit balance before deleting your account.',
        blockers: eligibility.blockers,
        errorCode: 'ACCOUNT_DELETION_BLOCKED',
      });
    }

    const originalEmail = user.email;
    const originalPhone = user.phone;
    const now = new Date();
    const deletionReason = dto.reason?.trim() || 'RIDER_SELF_DELETED';

    user.email = `deleted+${user.id}@deleted.samik.local`;
    user.fullName = 'Deleted Delivery Partner';
    user.phone = null;
    user.avatarUrl = null;
    user.passwordHash = null;
    user.permissions = [];
    user.isActive = false;
    user.isSuspended = false;
    user.emailVerified = false;
    user.phoneVerified = false;
    user.accountStatus = 'DELETED';
    user.deletedAt = now;
    user.deletionReason = deletionReason;
    user.tokenInvalidBefore = now;
    await user.save();

    if (typeof (this.otpModel as unknown as { deleteMany?: unknown }).deleteMany === 'function') {
      const targets = [originalEmail, originalPhone].filter((v): v is string => Boolean(v));
      if (targets.length > 0) {
        await this.otpModel.deleteMany({ target: { $in: targets } }).catch(() => undefined);
      }
    }

    await this.revokeAllSessions(user.id);

    const logoutPayload = { userId: user.id, allSessions: true };
    const logoutPublished = await this.rabbitmq
      .publish(DomainEventName.USER_LOGGED_OUT, logoutPayload, { producer: 'identity-service' })
      .catch(() => false);
    if (!logoutPublished) {
      await this.dispatchViaEngagementHttp(DomainEventName.USER_LOGGED_OUT, logoutPayload).catch(
        () => undefined,
      );
    }

    await this.rabbitmq
      .publish(
        DomainEventName.ACCOUNT_DELETED,
        {
          userId: user.id,
          role: UserRole.DELIVERY_PARTNER,
          deletedAt: now.toISOString(),
          reason: deletionReason,
        },
        { producer: 'identity-service' },
      )
      .catch(() => undefined);

    const headers = this.buildDeliveryInternalHeaders();
    if (headers) {
      const logisticsUrl = this.configService.get<string>(
        'LOGISTICS_SERVICE_URL',
        'http://localhost:3009',
      );
      await axios
        .post(
          `${logisticsUrl}/deliveries/internal/partner-user/${encodeURIComponent(user.id)}/deleted`,
          {},
          { headers, timeout: 5000 },
        )
        .catch((err) =>
          this.logger.warn(`Partner logistics cleanup deferred: ${(err as Error).message}`),
        );
    }

    return {
      deleted: true,
      userId: user.id,
      deletedAt: now.toISOString(),
      message: 'Your Samik Delivery Partner account has been permanently deleted.',
    };
  }

  private async checkPartnerDeletionEligibilityInternal(userId: string): Promise<{
    eligible: boolean;
    blockers: string[];
    isOnline: boolean;
    activeJobsCount: number;
    unsettledCodCount: number;
    unsettledCodAmount: number;
    pendingWithdrawalsCount: number;
    walletUnpaidAmount: number;
    heldDepositAmount: number;
    inFlightRefundsCount: number;
  }> {
    const headers = this.buildDeliveryInternalHeaders();
    if (!headers) {
      throw new BadGatewayException({
        message: 'Account deletion checks are temporarily unavailable. Please try again shortly.',
        errorCode: 'INTERNAL_SECRET_MISSING',
      });
    }
    const logisticsUrl = this.configService.get<string>(
      'LOGISTICS_SERVICE_URL',
      'http://localhost:3009',
    );
    const financeUrl = this.configService.get<string>(
      'FINANCE_SERVICE_URL',
      'http://localhost:3008',
    );

    try {
      const [logisticsRes, financeRes] = await Promise.all([
        axios.get(
          `${logisticsUrl}/deliveries/internal/partner-user/${encodeURIComponent(userId)}/deletion-eligibility`,
          { headers, timeout: 5000 },
        ),
        axios.get(
          `${financeUrl}/finance/internal/delivery-partner/${encodeURIComponent(userId)}/deletion-eligibility`,
          { headers, timeout: 5000 },
        ),
      ]);
      const l = logisticsRes.data?.data ?? logisticsRes.data ?? {};
      const f = financeRes.data?.data ?? financeRes.data ?? {};
      const blockers = [
        ...(Array.isArray(l.blockers) ? l.blockers : []),
        ...(Array.isArray(f.blockers) ? f.blockers : []),
      ];
      return {
        eligible: blockers.length === 0 && Boolean(l.eligible) && Boolean(f.eligible),
        blockers,
        isOnline: Boolean(l.isOnline),
        activeJobsCount: Number(l.activeJobsCount ?? 0),
        unsettledCodCount: Number(f.unsettledCodCount ?? 0),
        unsettledCodAmount: Number(f.unsettledCodAmount ?? 0),
        pendingWithdrawalsCount: Number(f.pendingWithdrawalsCount ?? 0),
        walletUnpaidAmount: Number(f.walletUnpaidAmount ?? 0),
        heldDepositAmount: Number(f.heldDepositAmount ?? 0),
        inFlightRefundsCount: Number(f.inFlightRefundsCount ?? 0),
      };
    } catch (err) {
      this.logger.error(`Delivery deletion eligibility check failed: ${(err as Error).message}`);
      throw new BadGatewayException({
        message: 'We could not verify your duty status, COD ledger, or security deposit right now. Please try again shortly.',
        errorCode: 'ELIGIBILITY_CHECK_FAILED',
      });
    }
  }

  private buildDeliveryInternalHeaders(): Record<string, string> | null {
    const internalSecret = this.configService.get<string>('INTERNAL_SERVICE_SECRET', '');
    if (!internalSecret) return null;
    const systemContext: RequestUserContext = {
      userId: 'system-delivery-identity',
      email: 'delivery-auth@shopixo.internal',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    };
    const encoded = Buffer.from(JSON.stringify(systemContext), 'utf8').toString('base64');
    return {
      'x-internal-user-context': encoded,
      'x-internal-signature': CryptoSecurityUtil.hmacHash(encoded, internalSecret),
      'x-internal-service-caller': 'identity-service',
    };
  }

  private normalizeOtpTarget(channel: DeliveryOtpChannel, target: string): string {
    const trimmed = target.trim();
    if (channel === 'EMAIL') {
      if (!trimmed.includes('@')) {
        throw new BadRequestException('Please provide a valid email address');
      }
      return trimmed.toLowerCase();
    }
    return normalizePhoneNumber(trimmed);
  }

  private safeNormalizePhone(raw: string): string {
    try {
      return normalizePhoneNumber(raw);
    } catch {
      return raw.trim();
    }
  }

  private async dispatchOtpInternal(
    channel: DeliveryOtpChannel,
    target: string,
    purpose: DeliveryOtpPurpose,
    emailForAudit: string,
    _ipAddress: string,
  ) {
    const now = new Date();
    const active = await this.otpModel.findOne({
      target,
      channel,
      purpose,
      consumed: false,
      expiresAt: { $gt: now },
    });

    if (active && active.resendAvailableAt > now) {
      const waitSeconds = Math.ceil((active.resendAvailableAt.getTime() - now.getTime()) / 1000);
      throw new BadRequestException({
        message: `Please wait ${waitSeconds} ${waitSeconds === 1 ? 'second' : 'seconds'} before requesting another verification code.`,
        errorCode: 'OTP_RESEND_COOLDOWN',
        retryAfterSeconds: waitSeconds,
      });
    }

    const otp = CryptoSecurityUtil.generateNumericOtp(6);
    const otpSecret = this.configService.getOrThrow<string>('OTP_HMAC_SECRET');
    const otpHash = CryptoSecurityUtil.hmacHash(
      `${channel}:${target}:${purpose}:${otp}`,
      otpSecret,
    );

    await this.otpModel.updateMany(
      { target, channel, purpose, consumed: false },
      { $set: { consumed: true } },
    );

    const expiresAt = new Date(Date.now() + OTP_TTL_MS);
    const resendAvailableAt = new Date(Date.now() + OTP_RESEND_COOLDOWN_MS);

    await this.otpModel.create({
      email: channel === 'EMAIL' ? target : emailForAudit,
      target,
      channel,
      purpose,
      otpHash,
      expiresAt,
      resendAvailableAt,
      attempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      consumed: false,
    });

    const eventName =
      channel === 'MOBILE' ? DomainEventName.SMS_OTP_REQUESTED : DomainEventName.OTP_REQUESTED;
    const payload = {
      ...(channel === 'MOBILE' ? { phone: target } : { email: target }),
      purpose,
      otp,
      expiresInMinutes: 5,
      portal: AuthPortal.DELIVERY,
    };
    const published = await this.rabbitmq.publish(eventName, payload, {
      producer: 'identity-service',
    });
    if (!published) await this.dispatchViaEngagementHttp(eventName, payload);

    return {
      sent: true,
      channel,
      purpose,
      maskedTarget: channel === 'EMAIL' ? this.maskEmail(target) : this.maskPhone(target),
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: resendAvailableAt.toISOString(),
    };
  }

  private async consumeScopedOtp(params: {
    channel: DeliveryOtpChannel;
    target: string;
    purpose: DeliveryOtpPurpose;
    otp: string;
  }) {
    const record = await this.otpModel
      .findOne({
        target: params.target,
        channel: params.channel,
        purpose: params.purpose,
        consumed: false,
      })
      .sort({ createdAt: -1 });

    if (!record) {
      throw new BadRequestException({
        message: 'No active verification code was found. Please request a new code.',
        errorCode: 'OTP_NOT_FOUND',
      });
    }

    if (record.expiresAt <= new Date()) {
      await this.otpModel.updateOne({ _id: record._id }, { $set: { consumed: true } });
      throw new BadRequestException({
        message: 'Your verification code has expired. Please request a new code.',
        errorCode: 'OTP_EXPIRED',
      });
    }

    if (record.attempts >= record.maxAttempts) {
      await this.otpModel.updateOne({ _id: record._id }, { $set: { consumed: true } });
      throw new BadRequestException({
        message: 'Too many incorrect verification attempts. Please request a new code.',
        errorCode: 'OTP_MAX_ATTEMPTS',
      });
    }

    const otpSecret = this.configService.getOrThrow<string>('OTP_HMAC_SECRET');
    const isValid = CryptoSecurityUtil.verifyHmacHash(
      `${params.channel}:${params.target}:${params.purpose}:${params.otp}`,
      otpSecret,
      record.otpHash,
    );

    if (!isValid) {
      const nextAttempts = record.attempts + 1;
      const remainingAttempts = Math.max(0, record.maxAttempts - nextAttempts);
      await this.otpModel.updateOne(
        { _id: record._id },
        {
          $inc: { attempts: 1 },
          ...(nextAttempts >= record.maxAttempts ? { $set: { consumed: true } } : {}),
        },
      );
      throw new UnauthorizedException({
        message: `Incorrect verification code (${remainingAttempts} ${remainingAttempts === 1 ? 'attempt' : 'attempts'} left).`,
        errorCode: 'INVALID_OTP',
      });
    }

    await this.otpModel.updateOne({ _id: record._id }, { $set: { consumed: true } });
  }

  private async getEffectivePermissions(user: UserDocument): Promise<string[]> {
    const customConfig = await this.roleConfigModel.findOne({ role: user.role }).lean();
    const rolePerms = customConfig?.permissions ?? ROLE_DEFAULT_PERMISSIONS[user.role] ?? [];
    return Array.from(new Set([...rolePerms, ...(user.permissions || [])]));
  }

  private async syncSecurityCache(user: UserDocument, permissions: string[]) {
    if (!this.redis) return;
    const minIatSec = user.tokenInvalidBefore
      ? Math.floor(new Date(user.tokenInvalidBefore).getTime() / 1000)
      : 0;
    await this.redis
      .setJson(
        `auth:user:security:${user.id}`,
        {
          role: user.role,
          permissions,
          isActive: user.isActive !== false,
          isSuspended: Boolean(user.isSuspended),
          minIatSec,
          deliveryPartnerId: user.deliveryPartnerId || undefined,
        },
        1800,
      )
      .catch(() => undefined);
  }

  private async revokeAllSessions(userId: string) {
    const active = await this.sessionModel.find({ userId, revoked: false }).select('_id').lean();
    await this.sessionModel.updateMany({ userId }, { $set: { revoked: true } });
    if (this.redis) {
      for (const s of active) {
        await this.redis.client
          .set(`auth:session:revoked:${String(s._id)}`, '1', 'EX', 1200)
          .catch(() => undefined);
      }
      const user = await this.userModel.findById(userId);
      if (user) {
        const perms = await this.getEffectivePermissions(user);
        await this.syncSecurityCache(user, perms);
      }
    }
  }

  private async issueSessionTokens(
    user: UserDocument,
    deviceInfo: string,
    ipAddress: string,
    existingFamily?: string,
  ) {
    const tokenFamily = existingFamily || randomUUID();
    const session = await this.sessionModel.create({
      userId: user.id,
      refreshTokenHash: 'pending',
      tokenFamily,
      deviceInfo,
      ipAddress,
      revoked: false,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    const effectivePermissions = await this.getEffectivePermissions(user);
    const accessPayload: RequestUserContext = {
      userId: user.id,
      email: user.email,
      role: user.role,
      permissions: effectivePermissions,
      deliveryPartnerId: user.deliveryPartnerId || undefined,
      sessionId: session.id,
    };

    const accessToken = await this.jwtService.signAsync(accessPayload, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.configService.get<string>('JWT_ACCESS_EXPIRY', '15m') as '15m',
    });

    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id, sid: session.id, fam: tokenFamily },
      {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn: this.configService.get<string>('JWT_REFRESH_EXPIRY', '7d') as '7d',
      },
    );

    const refreshSecret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    await this.sessionModel.updateOne(
      { _id: session._id },
      { $set: { refreshTokenHash: CryptoSecurityUtil.hmacHash(refreshToken, refreshSecret) } },
    );

    await this.syncSecurityCache(user, effectivePermissions);

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        role: user.role,
        permissions: effectivePermissions,
        emailVerified: Boolean(user.emailVerified),
        phoneVerified: Boolean(user.phoneVerified),
        deliveryPartnerId: user.deliveryPartnerId ?? null,
        accountStatus: user.accountStatus || 'ACTIVE',
        hasPasswordConfigured: Boolean(user.passwordHash),
      },
    };
  }

  private maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (!local || !domain) return '***';
    return `${local.slice(0, 2)}***@${domain}`;
  }

  private maskPhone(phone: string): string {
    if (phone.length <= 4) return '****';
    return `${phone.slice(0, 4)}****${phone.slice(-3)}`;
  }
}
