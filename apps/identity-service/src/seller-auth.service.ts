import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import type { Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import {
  Permission,
  ROLE_DEFAULT_PERMISSIONS,
  RequestUserContext,
  SellerOnboardingStatus,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import { normalizePhoneNumber } from '@app/validation';
import {
  ConfirmSellerEmailOtpDto,
  ConfirmSellerMobileOtpDto,
  LinkSellerVendorDto,
  SellerRegisterDto,
  SendSellerEmailOtpDto,
  SendSellerMobileOtpDto,
} from './dto/seller-auth.dto';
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
const OTP_RATE_LIMIT_MAX = 5;
// Per address is higher: a whole shop or mobile network can share one public IP
const OTP_RATE_LIMIT_MAX_PER_IP = 20;
const OTP_RATE_LIMIT_WINDOW_SEC = 15 * 60;

@Injectable()
export class SellerAuthService {
  private readonly logger = new Logger(SellerAuthService.name);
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
    private readonly redis: RedisService,
  ) {}

  async registerSellerAccount(dto: SellerRegisterDto, ipAddress = '') {
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException({
        message: 'Password and confirm password do not match',
        errorCode: 'PASSWORD_MISMATCH',
      });
    }

    const email = dto.email.trim().toLowerCase();
    const phone = normalizePhoneNumber(dto.mobile);

    const existingDuplicate = await this.userModel.findOne({
      $or: [{ email }, { phone }],
    });
    if (existingDuplicate) {
      if (existingDuplicate.email === email) {
        throw new ConflictException({
          message:
            'An account already exists with this email address. Please sign in through its assigned login portal or register with a dedicated Seller email.',
          errorCode: 'EMAIL_ALREADY_EXISTS',
        });
      }
      throw new ConflictException({
        message: 'An account already exists with this mobile number',
        errorCode: 'MOBILE_ALREADY_EXISTS',
      });
    }

    const passwordHash = await CryptoSecurityUtil.hashPassword(dto.password);
    const user = await this.userModel.create({
      email,
      passwordHash,
      fullName: dto.fullName.trim(),
      phone,
      role: UserRole.VENDOR,
      permissions: [],
      emailVerified: false,
      phoneVerified: false,
      sellerOnboardingStatus: SellerOnboardingStatus.PENDING_VERIFICATION,
      isActive: true,
      isSuspended: false,
      lastLoginAt: new Date(),
    });

    await this.rabbitmq.publish(
      DomainEventName.SELLER_REGISTERED,
      {
        userId: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
      },
      { producer: 'identity-service' },
    );

    const session = await this.issueSessionTokens(user, dto.deviceInfo || 'web', ipAddress);
    return {
      ...session,
      verification: {
        emailVerified: false,
        mobileVerified: false,
        bothVerified: false,
        onboardingStatus: SellerOnboardingStatus.PENDING_VERIFICATION,
      },
    };
  }

  async sendSellerEmailOtp(
    dto: SendSellerEmailOtpDto,
    ipAddress = '',
    currentUser?: RequestUserContext,
  ) {
    const email = dto.email.trim().toLowerCase();
    await this.enforceOtpRateLimit('EMAIL', email, ipAddress);

    const user = await this.userModel.findOne({ email, role: UserRole.VENDOR }).lean();
    if (!user && currentUser?.role === UserRole.VENDOR) {
      throw new BadRequestException({
        message:
          'This is not the email of your seller account. Please use the email you registered with.',
        errorCode: 'EMAIL_NOT_ON_ACCOUNT',
      });
    }
    if (!user) {
      // Anti-enumeration: identical response cadence without leaking registration existence
      return {
        channel: 'EMAIL',
        targetMasked: this.maskEmail(email),
        expiresAt: new Date(Date.now() + OTP_TTL_MS).toISOString(),
        resendAvailableAt: new Date(Date.now() + OTP_RESEND_COOLDOWN_MS).toISOString(),
        cooldownSeconds: 60,
        message: 'If this seller account exists, a 6-digit OTP has been sent to the email',
      };
    }

    const result = await this.issueScopedOtp({
      channel: 'EMAIL',
      target: email,
      email,
      purpose: 'SELLER_EMAIL_VERIFY',
    });

    const emailPublished = await this.rabbitmq.publish(
      DomainEventName.OTP_REQUESTED,
      { email, purpose: 'SELLER_EMAIL_VERIFY', otp: result.otpForDispatch, expiresInMinutes: 5 },
      { producer: 'identity-service' },
    );
    if (!emailPublished) {
      await this.dispatchViaEngagementHttp(DomainEventName.OTP_REQUESTED, {
        email,
        purpose: 'SELLER_EMAIL_VERIFY',
        otp: result.otpForDispatch,
        expiresInMinutes: 5,
      });
    }

    return {
      channel: 'EMAIL',
      targetMasked: this.maskEmail(email),
      expiresAt: result.expiresAt,
      resendAvailableAt: result.resendAvailableAt,
      cooldownSeconds: 60,
      message: 'Verification OTP sent to seller email',
    };
  }

  async confirmSellerEmailOtp(dto: ConfirmSellerEmailOtpDto, ipAddress = '') {
    const email = dto.email.trim().toLowerCase();
    await this.verifyScopedOtp({
      channel: 'EMAIL',
      target: email,
      purpose: 'SELLER_EMAIL_VERIFY',
      otp: dto.otp,
    });

    const user = await this.userModel.findOne({ email, role: UserRole.VENDOR });
    if (!user) {
      throw new BadRequestException({
        message: 'Invalid or expired OTP verification attempt',
        errorCode: 'INVALID_OTP',
      });
    }

    user.emailVerified = true;
    // Independence invariant: email verification NEVER modifies phoneVerified
    user.sellerOnboardingStatus = this.computePostOtpStatus(user.emailVerified, user.phoneVerified);
    await user.save();

    await this.rabbitmq.publish(
      DomainEventName.SELLER_EMAIL_VERIFIED,
      {
        userId: user.id,
        email: user.email,
        bothVerified: user.emailVerified && user.phoneVerified,
      },
      { producer: 'identity-service' },
    );

    const session = await this.issueSessionTokens(user, 'web', ipAddress);
    return {
      ...session,
      emailVerified: user.emailVerified,
      mobileVerified: user.phoneVerified,
      bothVerified: user.emailVerified && user.phoneVerified,
      onboardingStatus: user.sellerOnboardingStatus,
    };
  }

  /**
   * A signed-in seller may correct their mobile number while it is still unverified. Returns their
   * account when `phone` can become its number; undefined when nobody is signed in as a seller.
   */
  private async findSellerChangingMobile(
    phone: string,
    currentUser?: RequestUserContext,
  ): Promise<UserDocument | undefined> {
    if (currentUser?.role !== UserRole.VENDOR) return undefined;
    const account = await this.userModel.findById(currentUser.userId);
    if (!account || !account.isActive || account.isSuspended) return undefined;
    if (account.phone === phone) return account;
    if (account.phoneVerified) {
      throw new BadRequestException({
        message: 'Your mobile number is already verified and cannot be changed here.',
        errorCode: 'MOBILE_ALREADY_VERIFIED',
      });
    }
    if (await this.userModel.exists({ phone, _id: { $ne: account._id } })) {
      throw new ConflictException({
        message: 'An account already exists with this mobile number',
        errorCode: 'MOBILE_ALREADY_EXISTS',
      });
    }
    return account;
  }

  async sendSellerMobileOtp(
    dto: SendSellerMobileOtpDto,
    ipAddress = '',
    currentUser?: RequestUserContext,
  ) {
    const phone = normalizePhoneNumber(dto.mobile);
    await this.enforceOtpRateLimit('MOBILE', phone, ipAddress);

    const user =
      (await this.findSellerChangingMobile(phone, currentUser)) ??
      (await this.userModel.findOne({ phone, role: UserRole.VENDOR }).lean());
    if (!user) {
      return {
        channel: 'MOBILE',
        targetMasked: this.maskPhone(phone),
        expiresAt: new Date(Date.now() + OTP_TTL_MS).toISOString(),
        resendAvailableAt: new Date(Date.now() + OTP_RESEND_COOLDOWN_MS).toISOString(),
        cooldownSeconds: 60,
        message: 'If this seller account exists, a 6-digit OTP has been sent via SMS',
      };
    }

    const result = await this.issueScopedOtp({
      channel: 'MOBILE',
      target: phone,
      email: null,
      purpose: 'SELLER_MOBILE_VERIFY',
    });

    const smsPublished = await this.rabbitmq.publish(
      DomainEventName.SMS_OTP_REQUESTED,
      {
        phone,
        userId: String(user._id),
        purpose: 'SELLER_MOBILE_VERIFY',
        otp: result.otpForDispatch,
        expiresInMinutes: 5,
      },
      { producer: 'identity-service' },
    );
    if (!smsPublished) {
      await this.dispatchViaEngagementHttp(DomainEventName.SMS_OTP_REQUESTED, {
        phone,
        userId: String(user._id),
        purpose: 'SELLER_MOBILE_VERIFY',
        otp: result.otpForDispatch,
        expiresInMinutes: 5,
      });
    }

    return {
      channel: 'MOBILE',
      targetMasked: this.maskPhone(phone),
      expiresAt: result.expiresAt,
      resendAvailableAt: result.resendAvailableAt,
      cooldownSeconds: 60,
      message: 'Verification OTP sent to seller mobile number',
    };
  }

  async confirmSellerMobileOtp(
    dto: ConfirmSellerMobileOtpDto,
    ipAddress = '',
    currentUser?: RequestUserContext,
  ) {
    const phone = normalizePhoneNumber(dto.mobile);
    await this.verifyScopedOtp({
      channel: 'MOBILE',
      target: phone,
      purpose: 'SELLER_MOBILE_VERIFY',
      otp: dto.otp,
    });

    const user =
      (await this.findSellerChangingMobile(phone, currentUser)) ??
      (await this.userModel.findOne({ phone, role: UserRole.VENDOR }));
    if (!user) {
      throw new BadRequestException({
        message: 'Invalid or expired OTP verification attempt',
        errorCode: 'INVALID_OTP',
      });
    }

    user.phone = phone;
    user.phoneVerified = true;
    // Independence invariant: mobile verification NEVER modifies emailVerified
    user.sellerOnboardingStatus = this.computePostOtpStatus(user.emailVerified, user.phoneVerified);
    await user.save();

    await this.rabbitmq.publish(
      DomainEventName.SELLER_MOBILE_VERIFIED,
      {
        userId: user.id,
        phone: user.phone,
        bothVerified: user.emailVerified && user.phoneVerified,
      },
      { producer: 'identity-service' },
    );

    const session = await this.issueSessionTokens(user, 'web', ipAddress);
    return {
      ...session,
      emailVerified: user.emailVerified,
      mobileVerified: user.phoneVerified,
      bothVerified: user.emailVerified && user.phoneVerified,
      onboardingStatus: user.sellerOnboardingStatus,
    };
  }

  async getSellerVerificationState(userId: string) {
    const user = await this.userModel
      .findById(userId)
      .select(
        'email fullName phone role emailVerified phoneVerified vendorId sellerOnboardingStatus isSuspended isActive',
      )
      .lean();
    if (!user) throw new NotFoundException('Seller account not found.');
    return {
      userId: String(user._id),
      email: user.email,
      fullName: user.fullName,
      mobile: user.phone,
      role: user.role,
      emailVerified: Boolean(user.emailVerified),
      mobileVerified: Boolean(user.phoneVerified),
      bothVerified: Boolean(user.emailVerified && user.phoneVerified),
      vendorId: user.vendorId ?? null,
      sellerOnboardingStatus:
        user.sellerOnboardingStatus ?? SellerOnboardingStatus.PENDING_VERIFICATION,
      isSuspended: Boolean(user.isSuspended),
      isActive: Boolean(user.isActive),
    };
  }

  async linkSellerVendorContext(dto: LinkSellerVendorDto) {
    const updates: Record<string, unknown> = {};
    if (dto.vendorId !== undefined) updates.vendorId = dto.vendorId;
    if (dto.onboardingStatus) updates.sellerOnboardingStatus = dto.onboardingStatus;

    const updated = await this.userModel
      .findByIdAndUpdate(dto.userId, { $set: updates }, { new: true })
      .select('-passwordHash');
    if (!updated) throw new NotFoundException('Seller account not found');
    return updated;
  }

  private computePostOtpStatus(emailVerified: boolean, phoneVerified: boolean): string {
    if (emailVerified && phoneVerified) return SellerOnboardingStatus.PENDING_BUSINESS_DETAILS;
    if (!emailVerified && !phoneVerified) return SellerOnboardingStatus.PENDING_VERIFICATION;
    if (!emailVerified) return SellerOnboardingStatus.PENDING_EMAIL_VERIFICATION;
    return SellerOnboardingStatus.PENDING_MOBILE_VERIFICATION;
  }

  private async issueScopedOtp(params: {
    channel: 'EMAIL' | 'MOBILE';
    target: string;
    email: string | null;
    purpose: 'SELLER_EMAIL_VERIFY' | 'SELLER_MOBILE_VERIFY';
  }) {
    const now = new Date();
    const active = await this.otpModel.findOne({
      target: params.target,
      channel: params.channel,
      purpose: params.purpose,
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
      `${params.channel}:${params.target}:${params.purpose}:${otp}`,
      otpSecret,
    );

    // Invalidate all prior unconsumed OTPs for the same channel/target/purpose
    await this.otpModel.updateMany(
      { target: params.target, channel: params.channel, purpose: params.purpose, consumed: false },
      { $set: { consumed: true } },
    );

    const expiresAt = new Date(Date.now() + OTP_TTL_MS);
    const resendAvailableAt = new Date(Date.now() + OTP_RESEND_COOLDOWN_MS);

    await this.otpModel.create({
      email: params.email,
      target: params.target,
      channel: params.channel,
      purpose: params.purpose,
      otpHash,
      expiresAt,
      resendAvailableAt,
      attempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      consumed: false,
    });

    return {
      otpForDispatch: otp,
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: resendAvailableAt.toISOString(),
    };
  }

  private async verifyScopedOtp(params: {
    channel: 'EMAIL' | 'MOBILE';
    target: string;
    purpose: 'SELLER_EMAIL_VERIFY' | 'SELLER_MOBILE_VERIFY';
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

  private async enforceOtpRateLimit(
    channel: 'EMAIL' | 'MOBILE',
    target: string,
    ipAddress: string,
  ): Promise<void> {
    const limits: Array<[key: string, max: number]> = [
      [`ratelimit:seller-otp:${channel}:${target}`, OTP_RATE_LIMIT_MAX],
    ];
    // Without an address everybody would share one counter and lock each other out
    if (ipAddress) {
      limits.push([`ratelimit:seller-otp:ip:${ipAddress}`, OTP_RATE_LIMIT_MAX_PER_IP]);
    }

    for (const [key, max] of limits) {
      let count = 0;
      try {
        const client = this.redis.client;
        count = await client.incr(key);
        if (count === 1) {
          await client.expire(key, OTP_RATE_LIMIT_WINDOW_SEC);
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

      if (count > max) {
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

  private maskTarget(channel: 'EMAIL' | 'MOBILE', value: string): string {
    return channel === 'EMAIL' ? this.maskEmail(value) : this.maskPhone(value);
  }

  private maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (!local || !domain) return '***';
    const prefix = local.slice(0, 2);
    return `${prefix}***@${domain}`;
  }

  private maskPhone(phone: string): string {
    if (phone.length <= 4) return '****';
    return `${phone.slice(0, 4)}****${phone.slice(-3)}`;
  }

  private async issueSessionTokens(user: UserDocument, deviceInfo: string, ipAddress: string) {
    const tokenFamily = randomUUID();
    const session = await this.sessionModel.create({
      userId: user.id,
      refreshTokenHash: 'pending',
      tokenFamily,
      deviceInfo,
      ipAddress,
      revoked: false,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    const customConfig = await this.roleConfigModel.findOne({ role: user.role }).lean();
    const rolePerms = customConfig?.permissions ?? ROLE_DEFAULT_PERMISSIONS[user.role] ?? [];
    const effectivePermissions = Array.from(new Set([...rolePerms, ...(user.permissions || [])]));

    const accessPayload: RequestUserContext = {
      userId: user.id,
      email: user.email,
      role: user.role,
      permissions: effectivePermissions,
      vendorId: user.vendorId || undefined,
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

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        role: user.role,
        permissions: effectivePermissions,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        vendorId: user.vendorId,
        deliveryPartnerId: user.deliveryPartnerId,
        sellerOnboardingStatus: user.sellerOnboardingStatus,
      },
    };
  }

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
    let response: Response;
    try {
      response = await fetch(`${engagementUrl}/notifications/internal/dispatch`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-user-context': encoded,
          'x-internal-signature': signature,
          'x-internal-service-caller': 'identity-service',
        },
        body: JSON.stringify({ eventName, payload }),
      });
    } catch (err) {
      this.logger.warn(`Engagement HTTP OTP fallback skipped: ${(err as Error).message}`);
      if (eventName === DomainEventName.OTP_REQUESTED) {
        throw new BadGatewayException(
          'Email notification service is unreachable right now. Please try again shortly.',
        );
      }
      return;
    }

    if (!response.ok && eventName === DomainEventName.OTP_REQUESTED) {
      let detail =
        'Unable to send the verification email right now. Please try again in a few minutes.';
      try {
        const errJson = (await response.json()) as { message?: string | string[] };
        if (Array.isArray(errJson.message)) detail = errJson.message.join(', ');
        else if (typeof errJson.message === 'string') detail = errJson.message;
      } catch {
        // ignore JSON parse errors
      }
      throw new BadGatewayException(detail);
    }
  }
}
