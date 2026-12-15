import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import type { Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import {
  AuthPortal,
  buildPortalAccessDeniedMessage,
  RequestUserContext,
  ROLE_DEFAULT_PERMISSIONS,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import { normalizePhoneNumber } from '@app/validation';
import {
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
const OTP_RATE_LIMIT_MAX = 6;
const OTP_RATE_LIMIT_WINDOW_SEC = 15 * 60;
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

@Injectable()
export class DeliveryAuthService {
  private readonly logger = new Logger(DeliveryAuthService.name);
  private readonly fallbackRateCounter = new Map<string, { count: number; expiresAt: number }>();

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
        message: 'Email or mobile number is required',
        errorCode: 'IDENTIFIER_REQUIRED',
      });
    }

    const isEmail = rawIdentifier.includes('@');
    const query = isEmail
      ? { email: rawIdentifier.toLowerCase() }
      : { phone: this.safeNormalizePhone(rawIdentifier) };

    const user = await this.userModel.findOne(query);
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException({
        message: 'Invalid delivery partner credentials',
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
        message: user.suspensionReason || 'Your delivery partner account is suspended or inactive',
        errorCode: 'ACCOUNT_SUSPENDED',
      });
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minutesLeft = Math.max(
        1,
        Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000),
      );
      throw new ForbiddenException({
        message: `Too many failed sign-in attempts. Try again in ${minutesLeft} minute(s).`,
        errorCode: 'ACCOUNT_LOCKED',
      });
    }

    const validPassword = await CryptoSecurityUtil.verifyPassword(dto.password, user.passwordHash);
    if (!validPassword) {
      const nextAttempts = (user.failedLoginAttempts || 0) + 1;
      const lockedUntil =
        nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS ? new Date(Date.now() + LOCKOUT_DURATION_MS) : null;
      await this.userModel.updateOne(
        { _id: user._id },
        { $set: { failedLoginAttempts: nextAttempts, lockedUntil } },
      );
      throw new UnauthorizedException({
        message: 'Invalid delivery partner credentials',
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
        message: 'Invalid or expired refresh token',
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
        message: 'Session has expired or been revoked',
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
        message: 'Invalid refresh token signature',
        errorCode: 'INVALID_REFRESH_TOKEN',
      });
    }

    const user = await this.userModel.findById(session.userId);
    if (!user || user.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException({
        message: 'This session does not belong to an authorized Delivery Partner account',
        errorCode: 'ROLE_PORTAL_MISMATCH',
      });
    }
    if (user.isSuspended || !user.isActive || user.accountStatus === 'DEACTIVATED') {
      throw new ForbiddenException({
        message: 'Delivery partner account is suspended or inactive',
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
        message: 'Passwords do not match',
        errorCode: 'PASSWORD_MISMATCH',
      });
    }

    let payload: { sub: string; purpose: string; portal?: string };
    try {
      payload = await this.jwtService.verifyAsync(dto.resetToken, {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new UnauthorizedException({
        message: 'Invalid or expired password reset token',
        errorCode: 'INVALID_RESET_TOKEN',
      });
    }

    if (payload.purpose !== 'PASSWORD_RESET') {
      throw new UnauthorizedException('Invalid reset token purpose');
    }

    const user = await this.userModel.findById(payload.sub);
    if (!user || user.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException({
        message: 'Only Delivery Partner accounts can reset passwords on this portal',
        errorCode: 'ROLE_PORTAL_MISMATCH',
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
    return { loggedOut: true };
  }

  async getProfile(ctx: RequestUserContext) {
    const user = await this.userModel.findById(ctx.userId).lean();
    if (!user || user.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException('Delivery partner account not found');
    }
    if (user.isSuspended || !user.isActive) {
      throw new ForbiddenException('Delivery partner account is suspended or inactive');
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
    ipAddress: string,
  ) {
    await this.enforceOtpRateLimit(channel, target, ipAddress);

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
        message: `Please wait ${waitSeconds}s before requesting another OTP`,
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

    if (channel === 'MOBILE') {
      await this.rabbitmq.publish(
        DomainEventName.SMS_OTP_REQUESTED,
        {
          phone: target,
          purpose,
          otp,
          expiresInMinutes: 5,
          portal: AuthPortal.DELIVERY,
          message: `Your Shopixo Delivery Partner verification code is ${otp}. Valid for 5 minutes.`,
        },
        { producer: 'identity-service' },
      );
    } else {
      await this.rabbitmq.publish(
        DomainEventName.OTP_REQUESTED,
        {
          email: target,
          purpose,
          otp,
          expiresInMinutes: 5,
          portal: AuthPortal.DELIVERY,
        },
        { producer: 'identity-service' },
      );
    }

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
        message: 'No active OTP found; request a new verification code',
        errorCode: 'OTP_NOT_FOUND',
      });
    }

    if (record.expiresAt <= new Date()) {
      await this.otpModel.updateOne({ _id: record._id }, { $set: { consumed: true } });
      throw new BadRequestException({
        message: 'OTP has expired',
        errorCode: 'OTP_EXPIRED',
      });
    }

    if (record.attempts >= record.maxAttempts) {
      await this.otpModel.updateOne({ _id: record._id }, { $set: { consumed: true } });
      throw new BadRequestException({
        message: 'Maximum OTP attempts exceeded; request a new verification code',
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
      await this.otpModel.updateOne(
        { _id: record._id },
        {
          $inc: { attempts: 1 },
          ...(nextAttempts >= record.maxAttempts ? { $set: { consumed: true } } : {}),
        },
      );
      throw new UnauthorizedException({
        message: `Invalid OTP code (${Math.max(0, record.maxAttempts - nextAttempts)} attempts left)`,
        errorCode: 'INVALID_OTP',
      });
    }

    await this.otpModel.updateOne({ _id: record._id }, { $set: { consumed: true } });
  }

  private async enforceOtpRateLimit(
    channel: DeliveryOtpChannel,
    target: string,
    ipAddress: string,
  ): Promise<void> {
    const keys = [
      `ratelimit:delivery-otp:${channel}:${target}`,
      `ratelimit:delivery-otp:ip:${ipAddress || 'unknown'}`,
    ];

    for (const key of keys) {
      let count = 0;
      try {
        if (this.redis) {
          count = await this.redis.client.incr(key);
          if (count === 1) {
            await this.redis.client.expire(key, OTP_RATE_LIMIT_WINDOW_SEC);
          }
        } else {
          throw new Error('Redis disabled');
        }
      } catch {
        const now = Date.now();
        const existing = this.fallbackRateCounter.get(key);
        if (!existing || existing.expiresAt <= now) {
          this.fallbackRateCounter.set(key, {
            count: 1,
            expiresAt: now + OTP_RATE_LIMIT_WINDOW_SEC * 1000,
          });
          count = 1;
        } else {
          existing.count += 1;
          count = existing.count;
        }
      }

      if (count > OTP_RATE_LIMIT_MAX) {
        throw new HttpException(
          {
            message: 'Too many OTP requests; please try again after 15 minutes',
            errorCode: 'OTP_RATE_LIMITED',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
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
