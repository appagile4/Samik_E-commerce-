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
import { randomBytes, randomUUID } from 'crypto';
import type { Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import {
  AuthPortal,
  buildPortalAccessDeniedMessage,
  isRoleAllowedForPortal,
  isStaffAdminRole,
  isSupportPortalRole,
  normalizeSupportDepartmentCode,
  Permission,
  RequestUserContext,
  resolveDefaultDepartmentForSupportRole,
  ROLE_DEFAULT_PERMISSIONS,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import { normalizePhoneNumber } from '@app/validation';
import {
  AssignUserRoleDto,
  ChangePasswordDto,
  CompleteActivationDto,
  CompleteEmailRegistrationDto,
  CreateStaffAdminDto,
  DeleteAccountDto,
  InternalProvisionManagedUserDto,
  InternalSetManagedPasswordDto,
  InternalUpdateManagedUserSecurityDto,
  PartnerOrVendorSignupDto,
  PasswordLoginDto,
  PortalIdentifierLoginDto,
  RequestOtpDto,
  ResetPasswordDto,
  SetupPasswordDto,
  VerifyOtpDto,
} from './dto/auth.dto';
import {
  AccountActivationToken,
  AccountActivationTokenDocument,
} from './schemas/identity.schemas';
import {
  OAuthAccount,
  OAuthAccountDocument,
  OtpVerification,
  OtpVerificationDocument,
  RolePermissionConfig,
  RolePermissionConfigDocument,
  User,
  UserDocument,
  UserSession,
  UserSessionDocument,
} from './schemas/identity.schemas';

interface GoogleTokenInfo {
  sub: string;
  email: string;
  email_verified: string | boolean;
  name?: string;
  picture?: string;
  aud?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly oauthExchangeFallback = new Map<
    string,
    { session: Record<string, unknown>; expiresAt: number }
  >();

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(OAuthAccount.name) private readonly oauthModel: Model<OAuthAccountDocument>,
    @InjectModel(OtpVerification.name) private readonly otpModel: Model<OtpVerificationDocument>,
    @InjectModel(UserSession.name) private readonly sessionModel: Model<UserSessionDocument>,
    @InjectModel(RolePermissionConfig.name)
    private readonly roleConfigModel: Model<RolePermissionConfigDocument>,
    @InjectModel(AccountActivationToken.name)
    private readonly activationTokenModel: Model<AccountActivationTokenDocument>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly rabbitmq: RabbitmqService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async loginWithPassword(
    dto: PasswordLoginDto,
    ipAddress = '',
    forcedPortal?: AuthPortal,
  ) {
    const portal = forcedPortal ?? dto.portal ?? AuthPortal.CUSTOMER;
    const email = dto.email.trim().toLowerCase();
    const user = await this.userModel.findOne({ email });
    if (user && (user.deletedAt || user.accountStatus === 'DELETED')) {
      throw new ForbiddenException({
        message: 'This account has been permanently deleted and can no longer be accessed.',
        errorCode: 'ACCOUNT_DELETED',
      });
    }
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException({
        message: 'Incorrect email or password. Please check your credentials and try again.',
        errorCode: 'INVALID_CREDENTIALS',
      });
    }

    if (user.isSuspended || !user.isActive || user.accountStatus === 'DEACTIVATED' || user.accountStatus === 'ARCHIVED') {
      throw new ForbiddenException({
        message: user.activationPending
          ? 'Your account is pending activation. Please open your activation link to set your password first.'
          : user.suspensionReason || 'Your account has been suspended or disabled. Please contact support.',
        errorCode: 'ACCOUNT_SUSPENDED',
      });
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenException({
        message: 'Your account is temporarily locked due to repeated failed sign-in attempts. Please try again shortly.',
        errorCode: 'ACCOUNT_LOCKED',
      });
    }

    const valid = await CryptoSecurityUtil.verifyPassword(dto.password, user.passwordHash);
    if (!valid) {
      const failed = user.failedLoginAttempts + 1;
      const updates: Partial<User> = { failedLoginAttempts: failed };
      if (failed >= 5) {
        updates.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      }
      await this.userModel.updateOne({ _id: user._id }, { $set: updates });
      throw new UnauthorizedException({
        message: 'Incorrect email or password. Please check your credentials and try again.',
        errorCode: 'INVALID_CREDENTIALS',
      });
    }

    if (!isRoleAllowedForPortal(user.role, portal, user.supportDepartment)) {
      this.logger.warn(
        `Blocked cross-portal login attempt: user=${user.email} role=${user.role} dept=${user.supportDepartment || 'NONE'} portal=${portal}`,
      );
      throw new ForbiddenException({
        message: buildPortalAccessDeniedMessage(user.role, portal, user.supportDepartment),
        errorCode: 'ROLE_PORTAL_MISMATCH',
        expectedRole: user.role,
        attemptedPortal: portal,
      });
    }

    await this.userModel.updateOne(
      { _id: user._id },
      { $set: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() } },
    );

    await this.rabbitmq.publish(
      DomainEventName.SECURITY_LOGIN_ALERT,
      { userId: user.id, email: user.email, method: 'PASSWORD', portal, ipAddress },
      { producer: 'identity-service' },
    );

    return this.issueSessionTokens(user, dto.deviceInfo || 'web', ipAddress);
  }

  async requestEmailOtp(dto: RequestOtpDto) {
    const email = dto.email.trim().toLowerCase();
    const now = new Date();

    const active = await this.otpModel.findOne({
      email,
      purpose: dto.purpose,
      consumed: false,
      expiresAt: { $gt: now },
    });

    if (active && active.resendAvailableAt > now) {
      const waitSeconds = Math.ceil((active.resendAvailableAt.getTime() - now.getTime()) / 1000);
      throw new BadRequestException({
        message: `Please wait ${waitSeconds} ${waitSeconds === 1 ? 'second' : 'seconds'} before requesting another verification code.`,
        errorCode: 'OTP_RESEND_COOLDOWN',
      });
    }

    const otp = CryptoSecurityUtil.generateNumericOtp(6);
    const otpSecret = this.configService.getOrThrow<string>('OTP_HMAC_SECRET');
    const otpHash = CryptoSecurityUtil.hmacHash(`${email}:${dto.purpose}:${otp}`, otpSecret);

    await this.otpModel.updateMany(
      { email, purpose: dto.purpose, consumed: false },
      { $set: { consumed: true } },
    );

    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    const resendAvailableAt = new Date(Date.now() + 60 * 1000);

    const createdOtp = await this.otpModel.create({
      email,
      target: email,
      channel: 'EMAIL',
      purpose: dto.purpose,
      otpHash,
      expiresAt,
      resendAvailableAt,
      attempts: 0,
      maxAttempts: 5,
      consumed: false,
    });

    // Deliver via RabbitMQ, falling back to direct internal Engagement HTTP if RabbitMQ is offline
    try {
      const published = await this.rabbitmq.publish(
        DomainEventName.OTP_REQUESTED,
        { email, purpose: dto.purpose, otp, expiresInMinutes: 5 },
        { producer: 'identity-service' },
      );

      if (!published) {
        await this.dispatchViaEngagementHttp(DomainEventName.OTP_REQUESTED, {
          email,
          purpose: dto.purpose,
          otp,
          expiresInMinutes: 5,
        });
      }
    } catch (err) {
      // Do not consume cooldown window if outbound mail delivery failed
      await this.otpModel.deleteOne({ _id: createdOtp._id }).catch(() => undefined);
      throw err;
    }

    return {
      email,
      purpose: dto.purpose,
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: resendAvailableAt.toISOString(),
      message: 'Verification OTP sent to email',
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
      throw new BadGatewayException(
        'Email notification service is unreachable right now. Please try again shortly.',
      );
    }

    if (!response.ok) {
      let detail = 'Unable to send the verification email right now. Please try again in a few minutes.';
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

  async verifyEmailOtp(dto: VerifyOtpDto, ipAddress = '') {
    const email = dto.email.trim().toLowerCase();
    const record = await this.otpModel
      .findOne({ email, purpose: dto.purpose, consumed: false })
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
      `${email}:${dto.purpose}:${dto.otp}`,
      otpSecret,
      record.otpHash,
    );

    if (!isValid) {
      await this.otpModel.updateOne({ _id: record._id }, { $inc: { attempts: 1 } });
      throw new UnauthorizedException({
        message: 'The verification code you entered is incorrect. Please try again.',
        errorCode: 'INVALID_OTP',
      });
    }

    await this.otpModel.updateOne({ _id: record._id }, { $set: { consumed: true } });

    if (dto.purpose === 'PASSWORD_RESET') {
      const user = await this.userModel.findOne({ email });
      if (!user) {
        throw new NotFoundException({
          message: 'No account was found with that email address.',
          errorCode: 'USER_NOT_FOUND',
        });
      }
      if (user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
        throw new ForbiddenException({
          message: 'This account has been deleted and cannot reset its password.',
          errorCode: 'ACCOUNT_DELETED',
        });
      }
      const resetToken = await this.jwtService.signAsync(
        { sub: user.id, email, purpose: 'PASSWORD_RESET' },
        { secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '10m' },
      );
      return { verified: true, purpose: 'PASSWORD_RESET', resetToken };
    }

    const existingUser = await this.userModel.findOne({ email });
    if (existingUser) {
      if (
        existingUser.deletedAt ||
        existingUser.accountStatus === 'DELETED' ||
        existingUser.accountStatus === 'ARCHIVED'
      ) {
        throw new ForbiddenException({
          message: 'This account has been deleted and can no longer be accessed.',
          errorCode: 'ACCOUNT_DELETED',
        });
      }
      if (existingUser.isSuspended || !existingUser.isActive) {
        throw new ForbiddenException({
          message: 'Your account has been suspended or disabled. Please contact support.',
          errorCode: 'ACCOUNT_SUSPENDED',
        });
      }
      if (!isRoleAllowedForPortal(existingUser.role, AuthPortal.CUSTOMER)) {
        throw new ForbiddenException({
          message: buildPortalAccessDeniedMessage(existingUser.role, AuthPortal.CUSTOMER),
          errorCode: 'ROLE_PORTAL_MISMATCH',
        });
      }
      if (!existingUser.emailVerified) {
        await this.userModel.updateOne(
          { _id: existingUser._id },
          { $set: { emailVerified: true } },
        );
        existingUser.emailVerified = true;
      }
      const tokens = await this.issueSessionTokens(
        existingUser,
        dto.deviceInfo || 'web',
        ipAddress,
      );
      return { status: 'AUTHENTICATED', isNewUser: false, ...tokens };
    }

    const registrationToken = await this.jwtService.signAsync(
      { email, emailVerified: true, purpose: 'EMAIL_REGISTRATION' },
      { secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '15m' },
    );
    return {
      status: 'REGISTRATION_REQUIRED',
      isNewUser: true,
      email,
      registrationToken,
    };
  }

  async completeEmailRegistration(dto: CompleteEmailRegistrationDto, ipAddress = '') {
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException({
        message: 'Password and confirmation password do not match.',
        errorCode: 'PASSWORD_MISMATCH',
      });
    }

    let payload: { email: string; emailVerified: boolean; purpose: string };
    try {
      payload = await this.jwtService.verifyAsync(dto.registrationToken, {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new UnauthorizedException({
        message: 'Your registration session has expired. Please verify your email again.',
        errorCode: 'INVALID_REGISTRATION_TOKEN',
      });
    }

    if (payload.purpose !== 'EMAIL_REGISTRATION' || !payload.emailVerified) {
      throw new UnauthorizedException({
        message: 'Please verify your email address before completing registration.',
        errorCode: 'EMAIL_NOT_VERIFIED',
      });
    }

    const existing = await this.userModel.findOne({ email: payload.email.toLowerCase() });
    if (existing) {
      throw new ConflictException({
        message: 'An account already exists with this email address.',
        errorCode: 'EMAIL_ALREADY_EXISTS',
      });
    }

    const passwordHash = await CryptoSecurityUtil.hashPassword(dto.password);
    const user = await this.userModel.create({
      email: payload.email.toLowerCase(),
      passwordHash,
      fullName: dto.fullName.trim(),
      phone: dto.phone.trim(),
      avatarUrl: dto.avatarUrl ?? null,
      role: UserRole.CUSTOMER,
      permissions: [],
      emailVerified: true,
      phoneVerified: false,
      isActive: true,
      lastLoginAt: new Date(),
    });

    await this.rabbitmq.publish(
      DomainEventName.CUSTOMER_REGISTERED,
      { userId: user.id, email: user.email, fullName: user.fullName, authMethod: 'EMAIL_OTP' },
      { producer: 'identity-service' },
    );

    return this.issueSessionTokens(user, 'web', ipAddress);
  }

  async registerPartnerOrVendorAccount(
    dto: PartnerOrVendorSignupDto,
    role: UserRole.VENDOR | UserRole.DELIVERY_PARTNER,
  ) {
    const email = dto.email.trim().toLowerCase();
    const phone = normalizePhoneNumber(dto.phone);
    const existing = await this.userModel.findOne({ $or: [{ email }, { phone }] });
    if (existing) {
      throw new ConflictException({
        message:
          existing.email === email
            ? 'This email is already registered under an existing account. Please sign in through its assigned portal or use a dedicated email address.'
            : 'This mobile number is already registered under an existing account. Please sign in through its assigned portal or use a dedicated mobile number.',
        errorCode: existing.email === email ? 'EMAIL_ALREADY_EXISTS' : 'MOBILE_ALREADY_EXISTS',
      });
    }
    const passwordHash = await CryptoSecurityUtil.hashPassword(dto.password);
    const user = await this.userModel.create({
      email,
      passwordHash,
      fullName: dto.fullName.trim(),
      phone,
      role,
      permissions: ROLE_DEFAULT_PERMISSIONS[role] ?? [],
      emailVerified: false,
      phoneVerified: false,
      isActive: true,
    });

    return this.issueSessionTokens(user, 'mobile', '');
  }

  private getAllowedGoogleClientIds(): string[] {
    const rawIds = [
      this.configService.get<string>('GOOGLE_CLIENT_ID', ''),
      this.configService.get<string>('GOOGLE_ANDROID_CLIENT_ID', ''),
      this.configService.get<string>('GOOGLE_IOS_CLIENT_ID', ''),
    ];
    return Array.from(
      new Set(rawIds.map((v) => v.trim()).filter((v) => Boolean(v) && !v.startsWith('your-google'))),
    );
  }

  private isAllowedGoogleAudience(aud: string | undefined, azp?: string): boolean {
    const allowed = this.getAllowedGoogleClientIds();
    if (allowed.length === 0) return false;
    if (aud && allowed.includes(aud)) return true;
    if (azp && allowed.includes(azp)) return true;
    return !aud && !azp;
  }

  private async fetchGoogleProfileFromAccessToken(
    accessToken: string,
    allowedClientIds: string[],
  ): Promise<GoogleTokenInfo> {
    const tokenInfoRes = await axios.get<GoogleTokenInfo & { azp?: string }>(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
      { timeout: 5000 },
    );
    const aud = tokenInfoRes.data?.aud;
    const azp = tokenInfoRes.data?.azp;
    if ((aud || azp) && !allowedClientIds.some((id) => id === aud || id === azp)) {
      throw new UnauthorizedException({
        message: 'Unable to verify Google Sign-In for this application. Please try again.',
        errorCode: 'GOOGLE_AUDIENCE_MISMATCH',
      });
    }
    const userInfoRes = await axios.get<GoogleTokenInfo>(
      'https://openidconnect.googleapis.com/v1/userinfo',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        timeout: 5000,
      },
    );
    return userInfoRes.data;
  }

  async authenticateWithGoogleToken(
    tokenOrPayload: string | { idToken?: string; accessToken?: string },
    deviceInfo = 'web',
    ipAddress = '',
  ) {
    const allowedClientIds = this.getAllowedGoogleClientIds();
    if (allowedClientIds.length === 0) {
      throw new BadRequestException({
        message: 'Google Sign-In is currently unavailable. Please sign in using email.',
        errorCode: 'GOOGLE_OAUTH_NOT_CONFIGURED',
      });
    }

    const idToken =
      typeof tokenOrPayload === 'string' ? tokenOrPayload.trim() : tokenOrPayload.idToken?.trim();
    const accessToken =
      typeof tokenOrPayload === 'string' ? undefined : tokenOrPayload.accessToken?.trim();

    if (!idToken && !accessToken) {
      throw new BadRequestException({
        message: 'Google sign-in details could not be read. Please try again.',
        errorCode: 'MISSING_GOOGLE_TOKEN',
      });
    }

    let googleProfile: GoogleTokenInfo & { azp?: string };
    try {
      if (idToken) {
        const res = await axios.get<GoogleTokenInfo & { azp?: string }>(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
          { timeout: 5000 },
        );
        googleProfile = res.data;
        if (!this.isAllowedGoogleAudience(googleProfile.aud, googleProfile.azp)) {
          throw new UnauthorizedException({
            message: 'Unable to verify Google Sign-In for this application. Please try again.',
            errorCode: 'GOOGLE_AUDIENCE_MISMATCH',
          });
        }
      } else {
        googleProfile = await this.fetchGoogleProfileFromAccessToken(
          accessToken!,
          allowedClientIds,
        );
      }
    } catch (err) {
      if (err instanceof UnauthorizedException || err instanceof BadRequestException) {
        throw err;
      }
      throw new UnauthorizedException({
        message: 'Unable to verify your Google account right now. Please try again.',
        errorCode: 'INVALID_GOOGLE_TOKEN',
      });
    }

    const googleEmailVerified =
      googleProfile.email_verified === true || googleProfile.email_verified === 'true';

    return this.handleVerifiedGoogleProfile(
      {
        providerAccountId: googleProfile.sub,
        email: googleProfile.email,
        emailVerified: googleEmailVerified,
        fullName: googleProfile.name || googleProfile.email.split('@')[0],
        avatarUrl: googleProfile.picture || null,
      },
      deviceInfo,
      ipAddress,
    );
  }

  async exchangeMobileGoogleCode(
    dto: {
      code: string;
      codeVerifier?: string;
      redirectUri: string;
      clientId?: string;
      deviceInfo?: string;
    },
    ipAddress = '',
  ) {
    const allowedClientIds = this.getAllowedGoogleClientIds();
    const targetClientId =
      dto.clientId?.trim() || this.configService.get<string>('GOOGLE_CLIENT_ID', '');
    if (!targetClientId || !allowedClientIds.includes(targetClientId)) {
      throw new UnauthorizedException({
        message: 'Unable to verify Google Sign-In for this app. Please try again or sign in with email.',
        errorCode: 'GOOGLE_AUDIENCE_MISMATCH',
      });
    }

    const uriLower = dto.redirectUri.trim().toLowerCase();
    const allowedUriPrefix =
      uriLower.startsWith('com.googleusercontent.apps.') ||
      uriLower.startsWith('com.samik.app:/') ||
      uriLower.startsWith('samik://') ||
      uriLower.startsWith('exp://') ||
      uriLower.startsWith('http://localhost') ||
      uriLower.startsWith('https://auth.expo.io/');
    if (!allowedUriPrefix) {
      throw new BadRequestException({
        message: 'Google Sign-In could not be completed. Please try again.',
        errorCode: 'INVALID_REDIRECT_URI',
      });
    }

    const webClientId = this.configService.get<string>('GOOGLE_CLIENT_ID', '').trim();
    const webClientSecret = this.configService.get<string>('GOOGLE_CLIENT_SECRET', '').trim();
    const formParams = new URLSearchParams({
      code: dto.code,
      client_id: targetClientId,
      redirect_uri: dto.redirectUri.trim(),
      grant_type: 'authorization_code',
    });
    if (dto.codeVerifier) formParams.set('code_verifier', dto.codeVerifier);
    if (targetClientId === webClientId && webClientSecret) {
      formParams.set('client_secret', webClientSecret);
    }

    let tokenData: { access_token?: string; id_token?: string };
    try {
      const tokenRes = await axios.post<{ access_token?: string; id_token?: string }>(
        'https://oauth2.googleapis.com/token',
        formParams.toString(),
        {
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 8000,
        },
      );
      tokenData = tokenRes.data;
    } catch {
      throw new UnauthorizedException({
        message: 'Unable to complete Google Sign-In right now. Please try again.',
        errorCode: 'GOOGLE_CODE_EXCHANGE_FAILED',
      });
    }

    return this.authenticateWithGoogleToken(
      { idToken: tokenData.id_token, accessToken: tokenData.access_token },
      dto.deviceInfo || 'Samik_App Mobile',
      ipAddress,
    );
  }

  private isLocalhostUrl(urlValue: string): boolean {
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(urlValue.trim());
  }

  private getAllowedGoogleWebCallbacks(): Set<string> {
    const publicAppUrl = this.configService
      .get<string>('PUBLIC_APP_URL', 'http://localhost:3100')
      .trim()
      .replace(/\/$/, '');
    const configuredCallback = this.configService
      .get<string>('GOOGLE_CALLBACK_URL', '')
      .trim()
      .replace(/\/$/, '');
    const corsOrigins = this.configService
      .get<string>('CORS_ALLOWED_ORIGINS', '')
      .split(',')
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean);

    const allowed = new Set<string>([
      'https://www.samikshopping.com',
      'https://samikshopping.com',
      'http://localhost:3100',
      'http://localhost:3000/api/v1/auth/google/callback',
    ]);

    for (const candidate of [publicAppUrl, configuredCallback, ...corsOrigins]) {
      if (!candidate) continue;
      allowed.add(candidate);
      if (!candidate.includes('/api/v1/auth/google/callback')) {
        allowed.add(`${candidate}/auth`);
      }
    }
    return allowed;
  }

  private resolveGoogleWebCallbackUrl(
    explicitRedirectUri?: string,
    requestHeaders?: { origin?: string; referer?: string },
  ): string {
    const allowedCallbacks = this.getAllowedGoogleWebCallbacks();
    const normalizeCandidate = (raw?: string): string | null => {
      const cleaned = (raw || '').trim().replace(/\/$/, '');
      if (!cleaned) return null;
      return allowedCallbacks.has(cleaned) ? cleaned : null;
    };

    const explicitMatch = normalizeCandidate(explicitRedirectUri);
    if (explicitMatch) {
      return explicitMatch;
    }

    const originMatch = normalizeCandidate(requestHeaders?.origin);
    if (originMatch) {
      return originMatch;
    }

    if (requestHeaders?.referer) {
      try {
        const refererOrigin = new URL(requestHeaders.referer).origin;
        const refererMatch = normalizeCandidate(refererOrigin);
        if (refererMatch) {
          return refererMatch;
        }
      } catch {
        // ignore invalid referer
      }
    }

    const publicAppUrl = this.configService
      .get<string>('PUBLIC_APP_URL', '')
      .trim()
      .replace(/\/$/, '');
    const configuredCallback = this.configService
      .get<string>('GOOGLE_CALLBACK_URL', '')
      .trim()
      .replace(/\/$/, '');

    if (configuredCallback && !this.isLocalhostUrl(configuredCallback)) {
      return configuredCallback;
    }
    if (publicAppUrl && !this.isLocalhostUrl(publicAppUrl)) {
      return publicAppUrl;
    }
    return configuredCallback || publicAppUrl || 'http://localhost:3000/api/v1/auth/google/callback';
  }

  async buildGoogleOAuthAuthorizeUrl(
    explicitRedirectUri?: string,
    requestHeaders?: { origin?: string; referer?: string },
  ): Promise<string> {
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID', '').trim();
    const callbackUrl = this.resolveGoogleWebCallbackUrl(explicitRedirectUri, requestHeaders);
    if (!clientId || /^your-google/i.test(clientId)) {
      throw new BadRequestException({
        message: 'Google Sign-In is temporarily unavailable. Please sign in using email.',
        errorCode: 'GOOGLE_OAUTH_NOT_CONFIGURED',
      });
    }

    const state = await this.jwtService.signAsync(
      { nonce: randomUUID(), purpose: 'GOOGLE_OAUTH_STATE', redirectUri: callbackUrl },
      { secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '10m' },
    );

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'offline',
      prompt: 'select_account',
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async handleGoogleOAuthCallback(
    query: { code?: string; state?: string; error?: string },
    ipAddress = '',
  ): Promise<string> {
    const frontendBase = this.configService
      .get<string>('PUBLIC_APP_URL', 'http://localhost:3100')
      .replace(/\/$/, '');

    try {
      if (query.error) {
        throw new UnauthorizedException(
          query.error === 'access_denied'
            ? 'Google sign-in was cancelled.'
            : 'Google sign-in was declined. Please try again.',
        );
      }
      if (!query.code || !query.state) {
        throw new BadRequestException('Google sign-in could not be verified. Please try again.');
      }

      const session = await this.exchangeGoogleAuthorizationCode(
        query.code,
        query.state,
        'google-oauth-web',
        ipAddress,
      );

      const exchangeCode = randomUUID();
      if (this.redis) {
        await this.redis.setJson(`oauth:exchange:${exchangeCode}`, session, 60).catch(() => {
          this.oauthExchangeFallback.set(exchangeCode, {
            session,
            expiresAt: Date.now() + 60_000,
          });
        });
      }
      this.oauthExchangeFallback.set(exchangeCode, {
        session,
        expiresAt: Date.now() + 60_000,
      });

      return `${frontendBase}/auth?google_code=${encodeURIComponent(exchangeCode)}`;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete Google Sign-In.';
      this.logger.warn(`Google OAuth callback error: ${msg}`);
      return `${frontendBase}/auth?google_error=${encodeURIComponent(msg)}`;
    }
  }

  async exchangeGoogleAuthCodeDirect(
    code: string,
    state: string,
    deviceInfo = 'google-oauth-web',
    ipAddress = '',
    redirectUriOverride?: string,
  ) {
    return this.exchangeGoogleAuthorizationCode(
      code,
      state,
      deviceInfo,
      ipAddress,
      redirectUriOverride,
    );
  }

  private async exchangeGoogleAuthorizationCode(
    code: string,
    state: string,
    deviceInfo: string,
    ipAddress: string,
    redirectUriOverride?: string,
  ) {
    let decodedState: { purpose?: string; redirectUri?: string };
    try {
      decodedState = await this.jwtService.verifyAsync<{ purpose?: string; redirectUri?: string }>(
        state,
        {
          secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
        },
      );
    } catch {
      throw new UnauthorizedException({
        message: 'Your Google sign-in session has expired. Please try again.',
        errorCode: 'INVALID_OAUTH_STATE',
      });
    }

    if (decodedState.purpose !== 'GOOGLE_OAUTH_STATE') {
      throw new UnauthorizedException({
        message: 'Your Google sign-in session could not be verified. Please try again.',
        errorCode: 'INVALID_OAUTH_STATE',
      });
    }

    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID', '').trim();
    const clientSecret = this.configService.get<string>('GOOGLE_CLIENT_SECRET', '').trim();
    const allowedCallbacks = this.getAllowedGoogleWebCallbacks();
    const cleanedOverride = (redirectUriOverride || '').trim().replace(/\/$/, '');
    const cleanedStateUri = (decodedState.redirectUri || '').trim().replace(/\/$/, '');
    const callbackUrl =
      (cleanedStateUri && allowedCallbacks.has(cleanedStateUri) ? cleanedStateUri : null) ||
      (cleanedOverride && allowedCallbacks.has(cleanedOverride) ? cleanedOverride : null) ||
      this.resolveGoogleWebCallbackUrl();
    if (!clientId || /^your-google/i.test(clientId) || !clientSecret || /^your-google/i.test(clientSecret)) {
      throw new BadRequestException({
        message: 'Google Sign-In is temporarily unavailable. Please sign in using email.',
        errorCode: 'GOOGLE_OAUTH_NOT_CONFIGURED',
      });
    }

    let tokenData: { access_token?: string; id_token?: string };
    try {
      const tokenRes = await axios.post<{ access_token?: string; id_token?: string }>(
        'https://oauth2.googleapis.com/token',
        new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: callbackUrl,
          grant_type: 'authorization_code',
        }).toString(),
        {
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: 8000,
        },
      );
      tokenData = tokenRes.data;
    } catch {
      throw new UnauthorizedException({
        message: 'Unable to complete Google Sign-In right now. Please try again.',
        errorCode: 'GOOGLE_CODE_EXCHANGE_FAILED',
      });
    }

    let profilePayload: GoogleTokenInfo | null = null;
    if (tokenData.id_token) {
      const infoRes = await axios.get<GoogleTokenInfo>(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenData.id_token)}`,
        { timeout: 5000 },
      );
      profilePayload = infoRes.data;
    } else if (tokenData.access_token) {
      const userInfoRes = await axios.get<GoogleTokenInfo>(
        'https://openidconnect.googleapis.com/v1/userinfo',
        {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
          timeout: 5000,
        },
      );
      profilePayload = userInfoRes.data;
    }

    if (!profilePayload?.email) {
      throw new UnauthorizedException({
        message: 'Unable to read Google profile information.',
        errorCode: 'INVALID_GOOGLE_PROFILE',
      });
    }
    if (profilePayload.aud && profilePayload.aud !== clientId) {
      throw new UnauthorizedException({
        message: 'Unable to verify Google Sign-In for this application. Please try again.',
        errorCode: 'GOOGLE_AUDIENCE_MISMATCH',
      });
    }

    const emailVerified =
      profilePayload.email_verified === true || profilePayload.email_verified === 'true';

    return this.handleVerifiedGoogleProfile(
      {
        providerAccountId: profilePayload.sub,
        email: profilePayload.email,
        emailVerified,
        fullName: profilePayload.name || profilePayload.email.split('@')[0],
        avatarUrl: profilePayload.picture || null,
      },
      deviceInfo,
      ipAddress,
    );
  }

  async exchangeGoogleOAuthCode(code: string) {
    const key = `oauth:exchange:${code}`;
    let session: Record<string, unknown> | null = null;

    if (this.redis) {
      try {
        session = await this.redis.getJson<Record<string, unknown>>(key);
        if (session) {
          await this.redis.client.del(key).catch(() => undefined);
        }
      } catch {
        session = null;
      }
    }

    if (!session) {
      const cached = this.oauthExchangeFallback.get(code);
      this.oauthExchangeFallback.delete(code);
      if (cached && cached.expiresAt > Date.now()) {
        session = cached.session;
      }
    } else {
      this.oauthExchangeFallback.delete(code);
    }

    if (!session) {
      throw new UnauthorizedException({
        message: 'Your Google sign-in session expired or has already been used. Please try again.',
        errorCode: 'GOOGLE_EXCHANGE_EXPIRED',
      });
    }

    return session;
  }

  async handleVerifiedGoogleProfile(
    profile: {
      providerAccountId: string;
      email: string;
      emailVerified: boolean;
      fullName: string;
      avatarUrl: string | null;
    },
    deviceInfo = 'web',
    ipAddress = '',
  ) {
    if (!profile.emailVerified) {
      throw new ForbiddenException({
        message: 'Please verify your Google account email before signing in.',
        errorCode: 'GOOGLE_EMAIL_NOT_VERIFIED',
      });
    }

    const normalizedEmail = profile.email.trim().toLowerCase();
    const linkedOAuth = await this.oauthModel.findOne({
      provider: 'google',
      providerAccountId: profile.providerAccountId,
    });

    let user: UserDocument | null = null;
    let isNewUser = false;

    if (linkedOAuth) {
      user = await this.userModel.findById(linkedOAuth.userId);
      if (user && !isRoleAllowedForPortal(user.role, AuthPortal.CUSTOMER)) {
        throw new ForbiddenException({
          message: buildPortalAccessDeniedMessage(user.role, AuthPortal.CUSTOMER),
          errorCode: 'ROLE_PORTAL_MISMATCH',
        });
      }
    } else {
      const existingByEmail = await this.userModel.findOne({ email: normalizedEmail });
      if (existingByEmail) {
        if (!isRoleAllowedForPortal(existingByEmail.role, AuthPortal.CUSTOMER)) {
          throw new ForbiddenException({
            message: buildPortalAccessDeniedMessage(existingByEmail.role, AuthPortal.CUSTOMER),
            errorCode: 'ROLE_PORTAL_MISMATCH',
          });
        }
        // Security invariant: NEVER auto-link against an unverified email account
        if (!existingByEmail.emailVerified) {
          throw new ConflictException({
            message:
              'An unverified account already exists with this email. Please verify your email before connecting Google Sign-In.',
            errorCode: 'EMAIL_UNVERIFIED_MERGE_BLOCKED',
          });
        }
        await this.oauthModel.create({
          userId: existingByEmail.id,
          provider: 'google',
          providerAccountId: profile.providerAccountId,
          email: normalizedEmail,
          emailVerified: true,
        });
        user = existingByEmail;
      } else {
        user = await this.userModel.create({
          email: normalizedEmail,
          passwordHash: null,
          fullName: profile.fullName,
          avatarUrl: profile.avatarUrl,
          role: UserRole.CUSTOMER,
          permissions: [],
          emailVerified: true,
          isActive: true,
          lastLoginAt: new Date(),
        });
        await this.oauthModel.create({
          userId: user.id,
          provider: 'google',
          providerAccountId: profile.providerAccountId,
          email: normalizedEmail,
          emailVerified: true,
        });
        isNewUser = true;
        await this.rabbitmq.publish(
          DomainEventName.CUSTOMER_REGISTERED,
          { userId: user.id, email: user.email, fullName: user.fullName, authMethod: 'GOOGLE' },
          { producer: 'identity-service' },
        );
      }
    }

    if (!user) {
      throw new UnauthorizedException({
        message: 'We could not find an account linked to this Google sign-in.',
        errorCode: 'USER_NOT_FOUND',
      });
    }
    if (user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      throw new ForbiddenException({
        message: 'This account has been deleted and can no longer be accessed.',
        errorCode: 'ACCOUNT_DELETED',
      });
    }
    if (user.isSuspended || !user.isActive) {
      throw new ForbiddenException({
        message: 'Your account has been suspended or disabled. Please contact support.',
        errorCode: 'ACCOUNT_SUSPENDED',
      });
    }

    const tokens = await this.issueSessionTokens(user, deviceInfo, ipAddress);
    return {
      isNewUser,
      hasPasswordConfigured: Boolean(user.passwordHash),
      ...tokens,
    };
  }

  async refreshTokens(refreshToken: string, ipAddress = '') {
    let decoded: { sub: string; sid: string; fam: string };
    try {
      decoded = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException({
        message: 'Your session has expired. Please sign in again.',
        errorCode: 'INVALID_REFRESH_TOKEN',
      });
    }

    const session = await this.sessionModel.findById(decoded.sid);
    if (!session) {
      throw new UnauthorizedException({
        message: 'Your session has ended. Please sign in again.',
        errorCode: 'SESSION_NOT_FOUND',
      });
    }

    if (session.revoked) {
      // Reuse detection: revoke entire token family immediately
      await this.sessionModel.updateMany(
        { tokenFamily: session.tokenFamily },
        { $set: { revoked: true } },
      );
      this.logger.warn(`Refresh token reuse detected for user ${session.userId}`);
      throw new UnauthorizedException({
        message: 'Your session ended for security reasons. Please sign in again.',
        errorCode: 'REFRESH_TOKEN_REUSE_DETECTED',
      });
    }

    const refreshSecret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    const hashValid = CryptoSecurityUtil.verifyHmacHash(
      refreshToken,
      refreshSecret,
      session.refreshTokenHash,
    );
    if (!hashValid) {
      await this.sessionModel.updateMany(
        { tokenFamily: session.tokenFamily },
        { $set: { revoked: true } },
      );
      throw new UnauthorizedException({
        message: 'Your session could not be verified. Please sign in again.',
        errorCode: 'INVALID_REFRESH_TOKEN',
      });
    }

    await this.sessionModel.updateOne({ _id: session._id }, { $set: { revoked: true } });

    const user = await this.userModel.findById(session.userId);
    if (!user || user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      throw new ForbiddenException({
        message: 'This account has been deleted and can no longer be accessed.',
        errorCode: 'ACCOUNT_DELETED',
      });
    }
    if (user.isSuspended || !user.isActive) {
      throw new ForbiddenException({
        message: 'Your account is currently unavailable. Please contact support.',
        errorCode: 'ACCOUNT_UNAVAILABLE',
      });
    }

    return this.issueSessionTokens(user, session.deviceInfo, ipAddress, session.tokenFamily);
  }

  async setupOptionalPassword(userId: string, dto: SetupPasswordDto) {
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException({
        message: 'Password and confirmation password do not match.',
        errorCode: 'PASSWORD_MISMATCH',
      });
    }
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('Account not found.');
    if (user.passwordHash) {
      throw new ConflictException({
        message: 'A password is already set on this account. Please use Change Password instead.',
        errorCode: 'PASSWORD_ALREADY_SET',
      });
    }
    user.passwordHash = await CryptoSecurityUtil.hashPassword(dto.password);
    await user.save();
    return { updated: true };
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    deviceInfo = 'web',
    ipAddress = '',
  ) {
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException({
        message: 'New password and confirmation password do not match.',
        errorCode: 'PASSWORD_MISMATCH',
      });
    }
    const user = await this.userModel.findById(userId);
    if (!user || !user.passwordHash) {
      throw new BadRequestException({
        message: 'No existing password is set on this account.',
        errorCode: 'PASSWORD_NOT_SET',
      });
    }
    const valid = await CryptoSecurityUtil.verifyPassword(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException({
        message: 'Your current password is incorrect. Please check and try again.',
        errorCode: 'INVALID_CURRENT_PASSWORD',
      });
    }
    if (dto.password === dto.currentPassword) {
      throw new BadRequestException({
        message: 'Your new password must be different from your current password.',
        errorCode: 'PASSWORD_SAME_AS_CURRENT',
      });
    }
    user.passwordHash = await CryptoSecurityUtil.hashPassword(dto.password);
    if (isSupportPortalRole(user.role)) {
      user.adminVisiblePasswordEncrypted = this.encryptAdminVisiblePassword(dto.password);
    }
    await user.save();
    await this.revokeAllUserSessionsAndSyncCache(userId);
    const updatedUser = await this.userModel.findById(userId);
    const rotatedSession = updatedUser
      ? await this.issueSessionTokens(updatedUser, deviceInfo, ipAddress)
      : undefined;
    return {
      changed: true,
      sessionsRevoked: true,
      ...(rotatedSession ? rotatedSession : {}),
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException({
        message: 'Password and confirmation password do not match.',
        errorCode: 'PASSWORD_MISMATCH',
      });
    }
    let payload: { sub: string; purpose: string };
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
      throw new UnauthorizedException(
        'Your password reset session could not be verified. Please request a new code.',
      );
    }
    const existingUser = await this.userModel.findById(payload.sub).select('role').lean();
    const passwordHash = await CryptoSecurityUtil.hashPassword(dto.password);
    const updateSet: Record<string, unknown> = {
      passwordHash,
      failedLoginAttempts: 0,
      lockedUntil: null,
      tokenInvalidBefore: new Date(),
    };
    if (existingUser && isSupportPortalRole(existingUser.role)) {
      updateSet.adminVisiblePasswordEncrypted = this.encryptAdminVisiblePassword(dto.password);
    }
    await this.userModel.updateOne(
      { _id: payload.sub },
      {
        $set: updateSet,
      },
    );
    await this.revokeAllUserSessionsAndSyncCache(payload.sub);
    return { reset: true };
  }

  async listSessions(userId: string) {
    return this.sessionModel
      .find({ userId, revoked: false, expiresAt: { $gt: new Date() } })
      .select('deviceInfo ipAddress createdAt expiresAt')
      .lean();
  }

  async logoutCurrent(userId: string, sessionId?: string) {
    if (sessionId) {
      await this.sessionModel.updateOne({ _id: sessionId, userId }, { $set: { revoked: true } });
      await this.markSessionRevokedInCache(sessionId);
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

  async logoutAll(userId: string) {
    await this.revokeAllUserSessionsAndSyncCache(userId);
    const payload = { userId, allSessions: true };
    const published = await this.rabbitmq
      .publish(DomainEventName.USER_LOGGED_OUT, payload, { producer: 'identity-service' })
      .catch(() => false);
    if (!published) {
      await this.dispatchViaEngagementHttp(DomainEventName.USER_LOGGED_OUT, payload).catch(() => undefined);
    }
    return { loggedOutAll: true };
  }

  async getAuthenticatedProfile(ctx: RequestUserContext) {
    const user = await this.userModel.findById(ctx.userId).lean();
    if (!user) {
      throw new UnauthorizedException({
        message: 'Your account could not be found. Please sign in again.',
        errorCode: 'USER_NOT_FOUND',
      });
    }
    if (user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      throw new UnauthorizedException({
        message: 'This account has been deleted. Please sign in with a different account.',
        errorCode: 'ACCOUNT_DELETED',
      });
    }
    if (user.isSuspended || !user.isActive) {
      throw new ForbiddenException({
        message:
          user.suspensionReason || 'Your account has been suspended or disabled. Please contact support.',
        errorCode: 'ACCOUNT_SUSPENDED',
      });
    }
    if (user.role !== ctx.role) {
      throw new UnauthorizedException({
        message: 'Your account permissions have changed. Please sign in again.',
        errorCode: 'SESSION_ROLE_CHANGED',
      });
    }
    if (user.tokenInvalidBefore && ctx.iat) {
      const minIatSec = Math.floor(new Date(user.tokenInvalidBefore).getTime() / 1000);
      if (ctx.iat < minIatSec) {
        throw new UnauthorizedException({
          message: 'Your session ended for security reasons. Please sign in again.',
          errorCode: 'SESSION_INVALIDATED',
        });
      }
    }
    if (ctx.sessionId) {
      const session = await this.sessionModel.findById(ctx.sessionId).lean();
      if (!session || session.revoked || new Date(session.expiresAt) <= new Date()) {
        throw new UnauthorizedException({
          message: 'Your session has expired. Please sign in again.',
          errorCode: 'SESSION_REVOKED',
        });
      }
    }

    const effectivePermissions = await this.getEffectivePermissions(
      user.role,
      user.permissions || [],
      Boolean(user.supportRole || user.bloggerRole),
    );

    return {
      userId: String(user._id),
      id: String(user._id),
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      role: user.role,
      permissions: effectivePermissions,
      emailVerified: user.emailVerified,
      phoneVerified: user.phoneVerified,
      vendorId: user.vendorId,
      deliveryPartnerId: user.deliveryPartnerId,
      sellerOnboardingStatus: user.sellerOnboardingStatus,
      employeeId: user.employeeId,
      supportDepartment:
        normalizeSupportDepartmentCode(user.supportDepartment) ??
        resolveDefaultDepartmentForSupportRole(user.role),
      supportRole: user.supportRole,
      ticketAccessScope: user.ticketAccessScope,
      bloggerId: user.bloggerId,
      bloggerRole: user.bloggerRole,
      username: user.username,
      assignedBlogCategories: Array.isArray(user.assignedBlogCategories)
        ? user.assignedBlogCategories
        : [],
      accountStatus: user.accountStatus || 'ACTIVE',
      activationPending: Boolean(user.activationPending),
      hasPasswordConfigured: Boolean(user.passwordHash),
      sessionId: ctx.sessionId,
    };
  }

  async verifyActiveSessionInternal(body: {
    userId: string;
    sessionId?: string;
    role: string;
    iat?: number;
  }) {
    if (!body.userId) {
      return {
        valid: false,
        statusCode: 401,
        errorCode: 'UNAUTHORIZED',
        reason: 'Your session could not be verified. Please sign in again.',
      };
    }
    const user = await this.userModel.findById(body.userId).lean();
    if (!user) {
      return {
        valid: false,
        statusCode: 401,
        errorCode: 'USER_NOT_FOUND',
        reason: 'Your account could not be found. Please sign in again.',
      };
    }
    if (user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      return {
        valid: false,
        statusCode: 401,
        errorCode: 'ACCOUNT_DELETED',
        reason: 'This account has been permanently deleted.',
      };
    }
    if (user.isSuspended || !user.isActive) {
      return {
        valid: false,
        statusCode: 403,
        errorCode: 'ACCOUNT_SUSPENDED',
        reason:
          user.suspensionReason || 'Your account has been suspended or disabled. Please contact support.',
      };
    }
    if (user.role !== body.role) {
      return {
        valid: false,
        statusCode: 401,
        errorCode: 'SESSION_ROLE_CHANGED',
        reason: 'Your account role changed. Please sign in again.',
      };
    }
    if (user.tokenInvalidBefore && typeof body.iat === 'number') {
      const minIatSec = Math.floor(new Date(user.tokenInvalidBefore).getTime() / 1000);
      if (body.iat < minIatSec) {
        return {
          valid: false,
          statusCode: 401,
          errorCode: 'SESSION_INVALIDATED',
          reason: 'Your session ended after a security update. Please sign in again.',
        };
      }
    }
    if (body.sessionId) {
      const session = await this.sessionModel.findById(body.sessionId).lean();
      if (!session || session.revoked || new Date(session.expiresAt) <= new Date()) {
        await this.markSessionRevokedInCache(body.sessionId);
        return {
          valid: false,
          statusCode: 401,
          errorCode: 'SESSION_REVOKED',
          reason: 'Your session has expired. Please sign in again.',
        };
      }
    }

    const effectivePermissions = await this.getEffectivePermissions(
      user.role,
      user.permissions || [],
      Boolean(user.supportRole || user.bloggerRole),
    );
    await this.syncUserSecurityCache(user as unknown as UserDocument, effectivePermissions);
    return {
      valid: true,
      role: user.role,
      permissions: effectivePermissions,
      isActive: user.isActive,
      isSuspended: user.isSuspended,
      vendorId: user.vendorId || undefined,
      deliveryPartnerId: user.deliveryPartnerId || undefined,
      employeeId: user.employeeId || undefined,
      supportDepartment:
        normalizeSupportDepartmentCode(user.supportDepartment) ??
        resolveDefaultDepartmentForSupportRole(user.role),
      supportRole: user.supportRole || undefined,
      ticketAccessScope: user.ticketAccessScope || undefined,
      bloggerId: user.bloggerId || undefined,
      bloggerRole: user.bloggerRole || undefined,
      username: user.username || undefined,
      assignedBlogCategories: Array.isArray(user.assignedBlogCategories)
        ? user.assignedBlogCategories
        : [],
    };
  }

  async createStaffAdmin(dto: CreateStaffAdminDto, actorId: string) {
    if (!isStaffAdminRole(dto.role)) {
      throw new ForbiddenException({
        message: 'Staff Admin provisioning supports staff roles only and cannot create Super Admin accounts.',
        errorCode: 'INVALID_STAFF_ROLE',
      });
    }

    const email = dto.email.trim().toLowerCase();
    const phone = normalizePhoneNumber(dto.phone);
    const existing = await this.userModel.findOne({ $or: [{ email }, { phone }] }).lean();
    if (existing) {
      throw new ConflictException({
        message:
          existing.email === email
            ? 'An account already exists with this email address'
            : 'An account already exists with this mobile number',
        errorCode: 'ACCOUNT_ALREADY_EXISTS',
      });
    }

    const passwordHash = await CryptoSecurityUtil.hashPassword(dto.password);
    const permissions =
      dto.permissions && dto.permissions.length > 0
        ? Array.from(new Set(dto.permissions))
        : ROLE_DEFAULT_PERMISSIONS[dto.role] ?? [];

    const created = await this.userModel.create({
      email,
      passwordHash,
      fullName: dto.fullName.trim(),
      phone,
      role: dto.role,
      permissions,
      emailVerified: true,
      phoneVerified: true,
      isActive: true,
      isSuspended: false,
    });

    await this.syncUserSecurityCache(created, permissions);
    this.logger.log(`SuperAdmin ${actorId} created Staff Admin ${created.id} (${dto.role})`);

    await this.rabbitmq.publish(
      DomainEventName.SECURITY_LOGIN_ALERT,
      {
        action: 'STAFF_ADMIN_CREATED',
        actorId,
        targetUserId: created.id,
        role: dto.role,
        permissions,
      },
      { producer: 'identity-service' },
    );

    const safe = created.toObject();
    delete (safe as { passwordHash?: unknown }).passwordHash;
    delete (safe as { adminVisiblePasswordEncrypted?: unknown }).adminVisiblePasswordEncrypted;
    return safe;
  }

  async getEffectivePermissions(
    role: UserRole,
    userPermissions: string[],
    explicitOnly = false,
  ): Promise<string[]> {
    if (explicitOnly) {
      return Array.from(new Set(userPermissions));
    }
    const customConfig = await this.roleConfigModel.findOne({ role }).lean();
    const rolePerms = customConfig?.permissions ?? ROLE_DEFAULT_PERMISSIONS[role] ?? [];
    return Array.from(new Set([...rolePerms, ...userPermissions]));
  }

  async updateRolePermissions(role: UserRole, permissions: Permission[], actorId: string) {
    const updated = await this.roleConfigModel.findOneAndUpdate(
      { role },
      { $set: { permissions, updatedBy: actorId } },
      { upsert: true, new: true },
    );
    const affectedUsers = await this.userModel.find({ role }).select('_id permissions').lean();
    for (const u of affectedUsers) {
      await this.revokeAllUserSessionsAndSyncCache(String(u._id));
    }
    return updated;
  }

  async listUsersForRbacAdmin(search?: string, role?: string) {
    const filter: Record<string, unknown> = {};
    if (role && role !== 'ALL') filter.role = role;
    if (search?.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      filter.$or = [{ email: regex }, { fullName: regex }, { phone: regex }];
    }
    return this.userModel
      .find(filter)
      .select('-passwordHash -adminVisiblePasswordEncrypted')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
  }

  async linkDeliveryPartnerContext(userId: string, deliveryPartnerId: string) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('User not found');
    if (user.role && user.role !== UserRole.DELIVERY_PARTNER) {
      throw new ForbiddenException({
        message: 'Only accounts registered as Delivery Partners can link a delivery partner profile.',
        errorCode: 'ROLE_PORTAL_MISMATCH',
      });
    }
    user.deliveryPartnerId = deliveryPartnerId;
    if (!user.role) {
      user.role = UserRole.DELIVERY_PARTNER;
      user.permissions = ROLE_DEFAULT_PERMISSIONS[UserRole.DELIVERY_PARTNER] ?? [];
    }
    await user.save();
    const effectivePermissions = await this.getEffectivePermissions(
      user.role,
      user.permissions || [],
      false,
    );
    await this.syncUserSecurityCache(user, effectivePermissions);
    return {
      userId: user.id,
      role: user.role,
      deliveryPartnerId: user.deliveryPartnerId,
    };
  }

  async assignUserRole(userId: string, dto: AssignUserRoleDto, actorId = 'system') {
    if (userId === actorId && dto.role !== UserRole.SUPER_ADMIN) {
      throw new BadRequestException('Cannot downgrade your own active Super Admin role');
    }
    const now = new Date();
    const updated = await this.userModel
      .findByIdAndUpdate(
        userId,
        {
          $set: {
            role: dto.role,
            permissions: dto.permissions ?? ROLE_DEFAULT_PERMISSIONS[dto.role] ?? [],
            tokenInvalidBefore: now,
          },
        },
        { new: true },
      )
      .select('-passwordHash -adminVisiblePasswordEncrypted');
    if (!updated) throw new NotFoundException('User not found');
    await this.revokeAllUserSessionsAndSyncCache(userId);
    this.logger.log(`SuperAdmin ${actorId} assigned role=${dto.role} to user=${userId}`);
    return updated;
  }

  async setUserSuspension(
    userId: string,
    suspended: boolean,
    reason?: string,
    actorId = 'system',
  ) {
    if (userId === actorId && suspended) {
      throw new BadRequestException('Cannot suspend your own active Super Admin account');
    }
    const updates: Record<string, unknown> = {
      isSuspended: suspended,
      suspensionReason: suspended ? reason || 'Suspended by administration' : null,
    };
    if (suspended) {
      updates.tokenInvalidBefore = new Date();
    }
    const updated = await this.userModel
      .findByIdAndUpdate(userId, { $set: updates }, { new: true })
      .select('-passwordHash -adminVisiblePasswordEncrypted');
    if (!updated) throw new NotFoundException('User not found');
    if (suspended) {
      await this.revokeAllUserSessionsAndSyncCache(userId);
    } else {
      await this.syncUserSecurityCache(updated, updated.permissions || []);
    }
    this.logger.log(`SuperAdmin ${actorId} set suspended=${suspended} on user=${userId}`);
    return updated;
  }

  async loginPortalWithIdentifier(
    dto: PortalIdentifierLoginDto,
    ipAddress = '',
    forcedPortal: AuthPortal,
  ) {
    const rawIdentifier = (dto.identifier || dto.email || '').trim();
    if (!rawIdentifier) {
      throw new BadRequestException('Please enter your email address, Employee ID, or username.');
    }
    const lower = rawIdentifier.toLowerCase();
    const upper = rawIdentifier.toUpperCase();
    const user = await this.userModel.findOne({
      $or: [{ email: lower }, { employeeId: upper }, { username: lower }, { bloggerId: upper }],
    });

    if (!user) {
      throw new UnauthorizedException({
        message: 'Incorrect credentials. Please check your details and try again.',
        errorCode: 'INVALID_CREDENTIALS',
      });
    }

    if (user.activationPending || user.accountStatus === 'PENDING_ACTIVATION' || !user.passwordHash) {
      throw new ForbiddenException({
        message:
          'Your account is pending activation. Please open your activation invitation email to set your password.',
        errorCode: 'ACCOUNT_PENDING_ACTIVATION',
      });
    }

    if (
      user.isSuspended ||
      !user.isActive ||
      user.accountStatus === 'SUSPENDED' ||
      user.accountStatus === 'DEACTIVATED' ||
      user.accountStatus === 'ARCHIVED' ||
      user.deletedAt
    ) {
      throw new ForbiddenException({
        message:
          user.suspensionReason ||
          'Your account has been suspended or disabled. Please contact your administrator.',
        errorCode: 'ACCOUNT_SUSPENDED',
      });
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenException({
        message:
          'Your account is temporarily locked due to repeated failed sign-in attempts. Please try again later.',
        errorCode: 'ACCOUNT_LOCKED',
      });
    }

    const valid = await CryptoSecurityUtil.verifyPassword(dto.password, user.passwordHash);
    if (!valid) {
      const failed = user.failedLoginAttempts + 1;
      const updates: Partial<User> = { failedLoginAttempts: failed };
      if (failed >= 5) {
        updates.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      }
      await this.userModel.updateOne({ _id: user._id }, { $set: updates });
      throw new UnauthorizedException({
        message: 'Incorrect credentials. Please check your details and try again.',
        errorCode: 'INVALID_CREDENTIALS',
      });
    }

    if (!isRoleAllowedForPortal(user.role, forcedPortal, user.supportDepartment)) {
      this.logger.warn(
        `Blocked cross-portal login attempt: user=${user.email} role=${user.role} dept=${user.supportDepartment || 'NONE'} portal=${forcedPortal}`,
      );
      throw new ForbiddenException({
        message: buildPortalAccessDeniedMessage(user.role, forcedPortal, user.supportDepartment),
        errorCode: 'ROLE_PORTAL_MISMATCH',
        expectedRole: user.role,
        expectedDepartment: user.supportDepartment,
        attemptedPortal: forcedPortal,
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

    await this.rabbitmq.publish(
      DomainEventName.SECURITY_LOGIN_ALERT,
      {
        userId: user.id,
        email: user.email,
        method: 'PASSWORD',
        portal: forcedPortal,
        supportDepartment: user.supportDepartment,
        ipAddress,
      },
      { producer: 'identity-service' },
    );

    return this.issueSessionTokens(user, dto.deviceInfo || 'web', ipAddress);
  }

  async loginDynamicSupportDepartment(
    departmentCode: string,
    dto: PortalIdentifierLoginDto,
    ipAddress = '',
  ) {
    const normalized = normalizeSupportDepartmentCode(departmentCode);
    if (!normalized) {
      throw new BadRequestException('Please select a valid support department.');
    }
    if (normalized === 'CUSTOMER_SUPPORT') {
      return this.loginPortalWithIdentifier(dto, ipAddress, AuthPortal.CUSTOMER_SUPPORT);
    }
    if (normalized === 'SELLER_SUPPORT') {
      return this.loginPortalWithIdentifier(dto, ipAddress, AuthPortal.SELLER_SUPPORT);
    }
    if (normalized === 'DELIVERY_SUPPORT') {
      return this.loginPortalWithIdentifier(dto, ipAddress, AuthPortal.DELIVERY_SUPPORT);
    }

    const rawIdentifier = (dto.identifier || dto.email || '').trim();
    if (!rawIdentifier) {
      throw new BadRequestException('Please enter your email address or Employee ID.');
    }
    const user = await this.userModel.findOne({
      $or: [{ email: rawIdentifier.toLowerCase() }, { employeeId: rawIdentifier.toUpperCase() }],
    });
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException({
        message: user?.activationPending
          ? 'Your account is pending activation. Please complete your activation invitation first.'
          : 'Incorrect credentials. Please check your details and try again.',
        errorCode: 'INVALID_CREDENTIALS',
      });
    }
    if (user.isSuspended || !user.isActive || user.accountStatus !== 'ACTIVE') {
      throw new ForbiddenException({
        message:
          user.suspensionReason ||
          'Your account has been suspended or disabled. Please contact your administrator.',
        errorCode: 'ACCOUNT_SUSPENDED',
      });
    }
    const valid = await CryptoSecurityUtil.verifyPassword(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException({
        message: 'Incorrect credentials. Please check your details and try again.',
        errorCode: 'INVALID_CREDENTIALS',
      });
    }
    const userDept = normalizeSupportDepartmentCode(user.supportDepartment);
    if (!isSupportPortalRole(user.role) || userDept !== normalized) {
      throw new ForbiddenException({
        message:
          'You are not authorized to access this Support Portal. Please use your assigned department login.',
        errorCode: 'ROLE_PORTAL_MISMATCH',
      });
    }
    await this.userModel.updateOne(
      { _id: user._id },
      { $set: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date(), lastLoginIp: ipAddress } },
    );
    return this.issueSessionTokens(user, dto.deviceInfo || 'web', ipAddress);
  }

  private getActivationRedirectLoginPath(user: User): string {
    if (user.role === UserRole.BLOGGER) return '/blogger-login';
    const dept =
      normalizeSupportDepartmentCode(user.supportDepartment) ??
      resolveDefaultDepartmentForSupportRole(user.role);
    if (dept === 'SELLER_SUPPORT') return '/seller-support-login';
    if (dept === 'DELIVERY_SUPPORT') return '/delivery-support-login';
    if (dept === 'CUSTOMER_SUPPORT') return '/customer-support-login';
    return '/staff-admin/login';
  }

  private async createAndDispatchActivationToken(
    user: UserDocument,
    accountType: string,
    actorId: string,
  ): Promise<{ expiresAt: Date }> {
    const rawToken = randomBytes(32).toString('hex');
    const secret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    const tokenHash = CryptoSecurityUtil.hmacHash(rawToken, secret);
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

    await this.activationTokenModel.updateMany(
      { userId: user.id, consumedAt: null },
      { $set: { consumedAt: new Date() } },
    );

    await this.activationTokenModel.create({
      userId: user.id,
      email: user.email,
      tokenHash,
      accountType,
      expiresAt,
      createdBy: actorId,
    });

    const publicBase = this.configService
      .get<string>('PUBLIC_APP_URL', 'http://localhost:3100')
      .replace(/\/$/, '');
    const activationUrl = `${publicBase}/activate-account?token=${rawToken}`;
    const loginPath = this.getActivationRedirectLoginPath(user);
    const payload = {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      accountType,
      employeeId: user.employeeId,
      bloggerId: user.bloggerId,
      supportDepartment: user.supportDepartment,
      supportRole: user.supportRole,
      bloggerRole: user.bloggerRole,
      activationUrl,
      loginUrl: `${publicBase}${loginPath}`,
      expiresAt: expiresAt.toISOString(),
    };

    await this.rabbitmq
      .publish(DomainEventName.ACCOUNT_INVITATION, payload, { producer: 'identity-service' })
      .catch((err) => this.logger.warn(`Invitation MQ publish skipped: ${(err as Error).message}`));

    await this.dispatchViaEngagementHttp(DomainEventName.ACCOUNT_INVITATION, payload).catch((err) => {
      this.logger.warn(`Invitation email dispatch warning for ${user.email}: ${(err as Error).message}`);
    });

    return { expiresAt };
  }

  async verifyActivationToken(rawToken: string) {
    const secret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    const tokenHash = CryptoSecurityUtil.hmacHash(rawToken.trim(), secret);
    const record = await this.activationTokenModel.findOne({ tokenHash }).lean();
    if (!record || record.consumedAt || new Date(record.expiresAt) <= new Date()) {
      throw new BadRequestException({
        message:
          'This activation link is invalid or has expired. Please request a new invitation from your administrator.',
        errorCode: 'INVALID_ACTIVATION_TOKEN',
      });
    }
    const user = await this.userModel.findById(record.userId).lean();
    if (!user || user.isSuspended || user.accountStatus === 'DEACTIVATED' || user.accountStatus === 'ARCHIVED') {
      throw new ForbiddenException({
        message: 'This account cannot be activated because it has been suspended or disabled.',
        errorCode: 'ACCOUNT_DISABLED',
      });
    }
    return {
      valid: true,
      email: user.email,
      fullName: user.fullName,
      accountType: record.accountType,
      employeeId: user.employeeId,
      bloggerId: user.bloggerId,
      supportDepartment: user.supportDepartment,
      supportRole: user.supportRole,
      bloggerRole: user.bloggerRole,
      expiresAt: record.expiresAt,
      loginPath: this.getActivationRedirectLoginPath(user),
    };
  }

  async completeAccountActivation(dto: CompleteActivationDto, ipAddress = '') {
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException({
        message: 'Password and confirmation password do not match.',
        errorCode: 'PASSWORD_MISMATCH',
      });
    }
    const secret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    const tokenHash = CryptoSecurityUtil.hmacHash(dto.token.trim(), secret);
    const record = await this.activationTokenModel.findOne({ tokenHash });
    if (!record || record.consumedAt || new Date(record.expiresAt) <= new Date()) {
      throw new BadRequestException({
        message: 'This activation link is invalid or has expired.',
        errorCode: 'INVALID_ACTIVATION_TOKEN',
      });
    }
    const user = await this.userModel.findById(record.userId);
    if (!user) {
      throw new NotFoundException('Account not found.');
    }
    if (user.isSuspended || user.accountStatus === 'DEACTIVATED' || user.accountStatus === 'ARCHIVED') {
      throw new ForbiddenException(
        'This account has been suspended or disabled. Please contact your administrator.',
      );
    }

    const passwordHash = await CryptoSecurityUtil.hashPassword(dto.password);
    user.passwordHash = passwordHash;
    if (isSupportPortalRole(user.role)) {
      user.adminVisiblePasswordEncrypted = this.encryptAdminVisiblePassword(dto.password);
    }
    user.isActive = true;
    user.emailVerified = true;
    user.activationPending = false;
    user.accountStatus = 'ACTIVE';
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    await user.save();

    record.consumedAt = new Date();
    await record.save();

    const perms = await this.getEffectivePermissions(
      user.role,
      user.permissions || [],
      Boolean(user.supportRole || user.bloggerRole),
    );
    await this.syncUserSecurityCache(user, perms);
    this.logger.log(`Account activated for user=${user.id} (${user.role}) from ip=${ipAddress}`);

    return {
      activated: true,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      supportDepartment: user.supportDepartment,
      bloggerRole: user.bloggerRole,
      loginPath: this.getActivationRedirectLoginPath(user),
    };
  }

  private getAdminPasswordEncryptionKey(): string {
    return (
      this.configService.get<string>('ENCRYPTION_KEY') ||
      this.configService.getOrThrow<string>('JWT_REFRESH_SECRET')
    );
  }

  private encryptAdminVisiblePassword(password: string): string {
    return CryptoSecurityUtil.encryptSensitive(password, this.getAdminPasswordEncryptionKey());
  }

  private decryptAdminVisiblePassword(ciphertext?: string | null): string | null {
    if (!ciphertext) return null;
    try {
      return CryptoSecurityUtil.decryptSensitive(ciphertext, this.getAdminPasswordEncryptionKey());
    } catch {
      return null;
    }
  }

  async provisionManagedUserInternal(dto: InternalProvisionManagedUserDto) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.userModel.findOne({ email }).lean();
    if (existing) {
      throw new ConflictException({
        message:
          'An account with this email already exists. Support and Blogger accounts require a dedicated email address.',
        errorCode: 'EMAIL_ALREADY_REGISTERED',
      });
    }

    const employeeId =
      dto.accountType === 'SUPPORT'
        ? (dto.employeeId?.trim().toUpperCase() || `EMP-${randomBytes(3).toString('hex').toUpperCase()}`)
        : undefined;
    const bloggerId =
      dto.accountType === 'BLOGGER'
        ? (dto.bloggerId?.trim().toUpperCase() || `BLG-${randomBytes(3).toString('hex').toUpperCase()}`)
        : undefined;
    const username = dto.username?.trim().toLowerCase() || undefined;

    if (employeeId) {
      const dup = await this.userModel.exists({ employeeId });
      if (dup) throw new ConflictException('An account with this Employee ID already exists.');
    }
    if (bloggerId) {
      const dup = await this.userModel.exists({ bloggerId });
      if (dup) throw new ConflictException('An account with this Blogger ID already exists.');
    }
    if (username) {
      const dup = await this.userModel.exists({ username });
      if (dup) throw new ConflictException('This username is already taken. Please choose another.');
    }

    const normalizedDept = dto.supportDepartment
      ? normalizeSupportDepartmentCode(dto.supportDepartment)
      : undefined;

    const initialPassword = dto.password?.trim() || '';
    if (initialPassword && initialPassword.length < 8) {
      throw new BadRequestException('Initial password must be at least 8 characters long.');
    }

    const hasDirectPassword = Boolean(initialPassword);
    const passwordHash = hasDirectPassword
      ? await CryptoSecurityUtil.hashPassword(initialPassword)
      : null;
    const adminVisiblePasswordEncrypted =
      hasDirectPassword && (dto.accountType === 'SUPPORT' || isSupportPortalRole(dto.role))
        ? this.encryptAdminVisiblePassword(initialPassword)
        : null;

    const initialStatus = hasDirectPassword
      ? dto.accountStatus && dto.accountStatus !== 'PENDING_ACTIVATION'
        ? dto.accountStatus
        : 'ACTIVE'
      : dto.accountStatus || 'PENDING_ACTIVATION';

    const user = await this.userModel.create({
      email,
      fullName: dto.fullName.trim(),
      phone: dto.phone?.trim() || undefined,
      avatarUrl: dto.avatarUrl || undefined,
      passwordHash,
      adminVisiblePasswordEncrypted,
      role: dto.role,
      permissions: dto.permissions ?? [],
      emailVerified: hasDirectPassword,
      phoneVerified: false,
      isActive: hasDirectPassword && initialStatus === 'ACTIVE',
      isSuspended: initialStatus === 'SUSPENDED',
      activationPending: !hasDirectPassword,
      accountStatus: initialStatus,
      employeeId,
      supportDepartment: normalizedDept,
      supportRole: dto.supportRole,
      ticketAccessScope: dto.ticketAccessScope || 'DEPARTMENT',
      supervisorId: dto.supervisorId,
      maxActiveTickets: dto.maxActiveTickets ?? 25,
      joiningDate: dto.joiningDate ? new Date(dto.joiningDate) : new Date(),
      internalNotes: dto.internalNotes,
      username,
      bloggerId,
      bloggerRole: dto.bloggerRole,
      assignedBlogCategories: dto.assignedBlogCategories ?? [],
      editorId: dto.editorId,
    });

    const invite = hasDirectPassword
      ? null
      : await this.createAndDispatchActivationToken(user, dto.accountType, dto.createdBy);
    await this.syncUserSecurityCache(user, user.permissions || []);

    return {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      permissions: user.permissions,
      employeeId: user.employeeId,
      supportDepartment: user.supportDepartment,
      supportRole: user.supportRole,
      ticketAccessScope: user.ticketAccessScope,
      bloggerId: user.bloggerId,
      bloggerRole: user.bloggerRole,
      username: user.username,
      assignedBlogCategories: user.assignedBlogCategories,
      accountStatus: user.accountStatus,
      activationPending: user.activationPending,
      passwordConfigured: hasDirectPassword,
      invitationExpiresAt: invite ? invite.expiresAt : null,
    };
  }

  async resendManagedUserInvitationInternal(userId: string, actorId: string) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('Account not found.');
    const accountType = user.role === UserRole.BLOGGER ? 'BLOGGER' : 'SUPPORT';
    if (!user.activationPending) {
      user.activationPending = true;
      user.accountStatus = 'PENDING_ACTIVATION';
      user.isActive = false;
      user.passwordHash = null;
      user.adminVisiblePasswordEncrypted = null;
      user.tokenInvalidBefore = new Date();
      await user.save();
      await this.revokeAllUserSessionsAndSyncCache(user.id);
    }
    const invite = await this.createAndDispatchActivationToken(user, accountType, actorId);
    return { resent: true, userId: user.id, expiresAt: invite.expiresAt };
  }

  async getManagedUserPasswordInternal(userId: string) {
    const user = await this.userModel.findById(userId).lean();
    if (!user) throw new NotFoundException('Support staff account not found.');
    if (!isSupportPortalRole(user.role) && !user.supportDepartment && !user.supportRole) {
      throw new ForbiddenException('Password access is restricted to support staff accounts.');
    }
    return {
      userId: String(user._id),
      email: user.email,
      hasPassword: Boolean(user.passwordHash),
      password: this.decryptAdminVisiblePassword(user.adminVisiblePasswordEncrypted),
      activationPending: Boolean(user.activationPending),
      accountStatus: user.accountStatus || 'ACTIVE',
    };
  }

  async setManagedUserPasswordInternal(userId: string, dto: InternalSetManagedPasswordDto) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('Support staff account not found.');
    if (!isSupportPortalRole(user.role) && !user.supportDepartment && !user.supportRole) {
      throw new ForbiddenException('Password updates here are restricted to support staff accounts.');
    }
    if (user.accountStatus === 'ARCHIVED' || user.deletedAt) {
      throw new BadRequestException('Cannot update password for an archived support staff account.');
    }

    const trimmedPassword = dto.password.trim();
    if (trimmedPassword.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters long.');
    }

    user.passwordHash = await CryptoSecurityUtil.hashPassword(trimmedPassword);
    user.adminVisiblePasswordEncrypted = this.encryptAdminVisiblePassword(trimmedPassword);
    user.activationPending = false;
    user.emailVerified = true;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    if (user.accountStatus === 'PENDING_ACTIVATION' || user.accountStatus === 'DEACTIVATED') {
      user.accountStatus = 'ACTIVE';
      user.isActive = true;
      user.isSuspended = false;
      user.suspensionReason = null;
    }

    await this.activationTokenModel.updateMany(
      { userId: user.id, consumedAt: null },
      { $set: { consumedAt: new Date() } },
    );

    const revoke = dto.revokeSessions !== false;
    if (revoke) {
      user.tokenInvalidBefore = new Date();
      await user.save();
      await this.revokeAllUserSessionsAndSyncCache(user.id);
    } else {
      await user.save();
      const perms = await this.getEffectivePermissions(
        user.role,
        user.permissions || [],
        Boolean(user.supportRole || user.bloggerRole),
      );
      await this.syncUserSecurityCache(user, perms);
    }

    this.logger.log(
      `SuperAdmin actor=${dto.actorId || 'system'} set password for support user=${user.id}`,
    );

    return {
      updated: true,
      userId: user.id,
      email: user.email,
      accountStatus: user.accountStatus,
      sessionsRevoked: revoke,
      hasPassword: true,
    };
  }

  async updateManagedUserSecurityInternal(
    userId: string,
    dto: InternalUpdateManagedUserSecurityDto,
  ) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('User not found');

    if (dto.role !== undefined) user.role = dto.role;
    if (dto.permissions !== undefined) user.permissions = dto.permissions;
    if (dto.supportDepartment !== undefined) {
      user.supportDepartment = normalizeSupportDepartmentCode(dto.supportDepartment);
    }
    if (dto.supportRole !== undefined) user.supportRole = dto.supportRole;
    if (dto.ticketAccessScope !== undefined) user.ticketAccessScope = dto.ticketAccessScope;
    if (dto.supervisorId !== undefined) user.supervisorId = dto.supervisorId;
    if (dto.maxActiveTickets !== undefined) user.maxActiveTickets = dto.maxActiveTickets;
    if (dto.bloggerRole !== undefined) user.bloggerRole = dto.bloggerRole;
    if (dto.assignedBlogCategories !== undefined) {
      user.assignedBlogCategories = dto.assignedBlogCategories;
    }
    if (dto.editorId !== undefined) user.editorId = dto.editorId;
    if (dto.fullName !== undefined) user.fullName = dto.fullName;
    if (dto.phone !== undefined) user.phone = dto.phone;
    if (dto.avatarUrl !== undefined) user.avatarUrl = dto.avatarUrl;
    if (dto.accountStatus !== undefined) {
      user.accountStatus = dto.accountStatus;
      if (dto.accountStatus === 'SUSPENDED') {
        user.isSuspended = true;
      } else if (dto.accountStatus === 'DEACTIVATED' || dto.accountStatus === 'ARCHIVED') {
        user.isActive = false;
        user.deletedAt = dto.accountStatus === 'ARCHIVED' ? new Date() : user.deletedAt;
      } else if (dto.accountStatus === 'ACTIVE' && !user.activationPending) {
        user.isActive = true;
        user.isSuspended = false;
        user.suspensionReason = null;
      }
    }
    if (dto.isActive !== undefined) user.isActive = dto.isActive;
    if (dto.isSuspended !== undefined) {
      user.isSuspended = dto.isSuspended;
      user.suspensionReason = dto.isSuspended ? dto.suspensionReason || 'Suspended by Super Admin' : null;
      if (dto.isSuspended) user.accountStatus = 'SUSPENDED';
    }

    const perms = await this.getEffectivePermissions(
      user.role,
      user.permissions || [],
      Boolean(user.supportRole || user.bloggerRole),
    );

    if (dto.revokeSessions || dto.isSuspended || dto.isActive === false || dto.role !== undefined || dto.supportDepartment !== undefined) {
      user.tokenInvalidBefore = new Date();
      await user.save();
      await this.revokeAllUserSessionsAndSyncCache(user.id);
    } else {
      await user.save();
      await this.syncUserSecurityCache(user, perms);
    }

    return {
      userId: user.id,
      email: user.email,
      role: user.role,
      permissions: perms,
      supportDepartment: user.supportDepartment,
      supportRole: user.supportRole,
      ticketAccessScope: user.ticketAccessScope,
      bloggerRole: user.bloggerRole,
      assignedBlogCategories: user.assignedBlogCategories,
      accountStatus: user.accountStatus,
      isActive: user.isActive,
      isSuspended: user.isSuspended,
    };
  }

  private async markSessionRevokedInCache(sessionId: string): Promise<void> {
    if (!this.redis || !sessionId) return;
    await this.redis.client.set(`auth:session:revoked:${sessionId}`, '1', 'EX', 1200).catch(() => undefined);
  }

  private async syncUserSecurityCache(
    user: {
      _id?: unknown;
      id?: string;
      role: UserRole;
      isActive?: boolean;
      isSuspended?: boolean;
      tokenInvalidBefore?: Date | null;
      vendorId?: string | null;
      deliveryPartnerId?: string | null;
      employeeId?: string | null;
      supportDepartment?: string | null;
      supportRole?: string | null;
      ticketAccessScope?: string | null;
      bloggerId?: string | null;
      bloggerRole?: string | null;
      username?: string | null;
      assignedBlogCategories?: string[];
    },
    effectivePermissions: string[],
  ): Promise<void> {
    if (!this.redis) return;
    const uid = String(user.id || user._id || '');
    if (!uid) return;
    const minIatSec = user.tokenInvalidBefore
      ? Math.floor(new Date(user.tokenInvalidBefore).getTime() / 1000)
      : 0;
    await this.redis
      .setJson(
        `auth:user:security:${uid}`,
        {
          role: user.role,
          permissions: effectivePermissions,
          isActive: user.isActive !== false,
          isSuspended: Boolean(user.isSuspended),
          minIatSec,
          vendorId: user.vendorId || undefined,
          deliveryPartnerId: user.deliveryPartnerId || undefined,
          employeeId: user.employeeId || undefined,
          supportDepartment:
            normalizeSupportDepartmentCode(user.supportDepartment) ??
            resolveDefaultDepartmentForSupportRole(user.role),
          supportRole: user.supportRole || undefined,
          ticketAccessScope: user.ticketAccessScope || undefined,
          bloggerId: user.bloggerId || undefined,
          bloggerRole: user.bloggerRole || undefined,
          username: user.username || undefined,
          assignedBlogCategories: Array.isArray(user.assignedBlogCategories)
            ? user.assignedBlogCategories
            : [],
        },
        1800,
      )
      .catch(() => undefined);
  }

  private async revokeAllUserSessionsAndSyncCache(userId: string): Promise<void> {
    const now = new Date();
    await this.userModel.updateOne({ _id: userId }, { $set: { tokenInvalidBefore: now } });
    const activeSessions = await this.sessionModel
      .find({ userId, revoked: false })
      .select('_id')
      .lean();
    await this.sessionModel.updateMany({ userId }, { $set: { revoked: true } });
    for (const sess of activeSessions) {
      await this.markSessionRevokedInCache(String(sess._id));
    }
    const freshUser = await this.userModel.findById(userId).lean();
    if (freshUser) {
      const perms = await this.getEffectivePermissions(
        freshUser.role,
        freshUser.permissions || [],
        Boolean(freshUser.supportRole || freshUser.bloggerRole),
      );
      await this.syncUserSecurityCache(
        freshUser as unknown as UserDocument,
        perms,
      );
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

    const effectivePermissions = await this.getEffectivePermissions(
      user.role,
      user.permissions || [],
      Boolean(user.supportRole || user.bloggerRole),
    );

    const accessPayload: RequestUserContext = {
      userId: user.id,
      email: user.email,
      role: user.role,
      permissions: effectivePermissions,
      vendorId: user.vendorId || undefined,
      deliveryPartnerId: user.deliveryPartnerId || undefined,
      sessionId: session.id,
      employeeId: user.employeeId || undefined,
      supportDepartment:
        normalizeSupportDepartmentCode(user.supportDepartment) ||
        resolveDefaultDepartmentForSupportRole(user.role),
      supportRole: user.supportRole || undefined,
      ticketAccessScope: user.ticketAccessScope || undefined,
      bloggerId: user.bloggerId || undefined,
      bloggerRole: user.bloggerRole || undefined,
      username: user.username || undefined,
      assignedBlogCategories: Array.isArray(user.assignedBlogCategories)
        ? user.assignedBlogCategories
        : [],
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

    await this.syncUserSecurityCache(user, effectivePermissions);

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
        employeeId: user.employeeId,
        supportDepartment:
          normalizeSupportDepartmentCode(user.supportDepartment) ??
          resolveDefaultDepartmentForSupportRole(user.role),
        supportRole: user.supportRole,
        ticketAccessScope: user.ticketAccessScope,
        bloggerId: user.bloggerId,
        bloggerRole: user.bloggerRole,
        username: user.username,
        assignedBlogCategories: Array.isArray(user.assignedBlogCategories)
          ? user.assignedBlogCategories
          : [],
        accountStatus: user.accountStatus || 'ACTIVE',
        hasPasswordConfigured: Boolean(user.passwordHash),
      },
    };
  }

  async getCustomerDeletionEligibility(ctx: RequestUserContext) {
    if (ctx.role !== UserRole.CUSTOMER) {
      throw new ForbiddenException({
        message: 'Customer self-service account deletion is only available for Customer accounts.',
        errorCode: 'ROLE_FORBIDDEN',
      });
    }
    const user = await this.userModel.findById(ctx.userId).lean();
    if (!user || user.deletedAt || user.accountStatus === 'DELETED' || user.accountStatus === 'ARCHIVED') {
      throw new NotFoundException({
        message: 'Customer account not found.',
        errorCode: 'USER_NOT_FOUND',
      });
    }
    const eligibility = await this.checkCustomerOrderDeletionEligibilityInternal(String(user._id));
    return {
      ...eligibility,
      hasPasswordConfigured: Boolean(user.passwordHash),
      requiresPassword: Boolean(user.passwordHash),
    };
  }

  async deleteCustomerAccount(ctx: RequestUserContext, dto: DeleteAccountDto) {
    if (ctx.role !== UserRole.CUSTOMER) {
      throw new ForbiddenException({
        message: 'Customer self-service account deletion is restricted to Customer accounts.',
        errorCode: 'ROLE_FORBIDDEN',
      });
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
        message: 'This account has already been deleted or could not be found.',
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

    const eligibility = await this.checkCustomerOrderDeletionEligibilityInternal(user.id);
    if (!eligibility.eligible) {
      throw new ConflictException({
        message:
          eligibility.blockers[0] ||
          'Your account has active orders or return requests that must finish before deletion.',
        blockers: eligibility.blockers,
        errorCode: 'ACCOUNT_DELETION_BLOCKED',
      });
    }

    const originalEmail = user.email;
    const now = new Date();
    const deletionReason = dto.reason?.trim() || 'USER_SELF_DELETED';

    user.email = `deleted+${user.id}@deleted.samik.local`;
    user.fullName = 'Deleted Customer';
    user.phone = null;
    user.avatarUrl = null;
    user.passwordHash = null;
    user.permissions = [];
    user.isActive = false;
    user.isSuspended = false;
    user.activationPending = false;
    user.emailVerified = false;
    user.phoneVerified = false;
    user.accountStatus = 'DELETED';
    user.deletedAt = now;
    user.deletionReason = deletionReason;
    user.tokenInvalidBefore = now;
    await user.save();

    if (typeof (this.oauthModel as unknown as { deleteMany?: unknown }).deleteMany === 'function') {
      await this.oauthModel.deleteMany({ userId: user.id }).catch(() => undefined);
    }
    if (typeof (this.otpModel as unknown as { deleteMany?: unknown }).deleteMany === 'function') {
      await this.otpModel.deleteMany({ email: originalEmail }).catch(() => undefined);
    }

    await this.revokeAllUserSessionsAndSyncCache(user.id);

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
          role: UserRole.CUSTOMER,
          deletedAt: now.toISOString(),
          reason: deletionReason,
        },
        { producer: 'identity-service' },
      )
      .catch(() => undefined);

    const headers = this.buildIdentityInternalHeaders();
    if (headers) {
      const userUrl = this.configService.get<string>('USER_SERVICE_URL', 'http://localhost:3002');
      const commerceUrl = this.configService.get<string>(
        'COMMERCE_SERVICE_URL',
        'http://localhost:3005',
      );
      await Promise.all([
        axios
          .post(`${userUrl}/users/internal/${encodeURIComponent(user.id)}/deleted`, {}, { headers, timeout: 4000 })
          .catch((err) =>
            this.logger.warn(`Customer profile deletion cleanup deferred: ${(err as Error).message}`),
          ),
        axios
          .post(
            `${commerceUrl}/commerce/internal/users/${encodeURIComponent(user.id)}/cleanup`,
            {},
            { headers, timeout: 4000 },
          )
          .catch((err) =>
            this.logger.warn(`Customer commerce cleanup deferred: ${(err as Error).message}`),
          ),
      ]);
    }

    return {
      deleted: true,
      userId: user.id,
      deletedAt: now.toISOString(),
      message: 'Your Samik Shopping account has been permanently deleted.',
    };
  }

  private async checkCustomerOrderDeletionEligibilityInternal(userId: string): Promise<{
    eligible: boolean;
    activeSubordersCount: number;
    openReturnsCount: number;
    openReplacementsCount: number;
    blockers: string[];
  }> {
    const orderUrl = this.configService.get<string>('ORDER_SERVICE_URL', 'http://localhost:3006');
    const headers = this.buildIdentityInternalHeaders();
    if (!headers) {
      throw new BadGatewayException({
        message: 'Account deletion verification is temporarily unavailable. Please try again shortly.',
        errorCode: 'INTERNAL_SECRET_MISSING',
      });
    }
    try {
      const res = await axios.get<{
        data?: {
          eligible: boolean;
          activeSubordersCount: number;
          openReturnsCount: number;
          openReplacementsCount: number;
          blockers: string[];
        };
        eligible?: boolean;
        activeSubordersCount?: number;
        openReturnsCount?: number;
        openReplacementsCount?: number;
        blockers?: string[];
      }>(`${orderUrl}/orders/internal/customer/${encodeURIComponent(userId)}/deletion-eligibility`, {
        headers,
        timeout: 5000,
      });
      const inner = res.data?.data ?? res.data;
      return {
        eligible: Boolean(inner?.eligible),
        activeSubordersCount: Number(inner?.activeSubordersCount ?? 0),
        openReturnsCount: Number(inner?.openReturnsCount ?? 0),
        openReplacementsCount: Number(inner?.openReplacementsCount ?? 0),
        blockers: Array.isArray(inner?.blockers) ? inner.blockers : [],
      };
    } catch (err) {
      this.logger.error(`Order eligibility check failed for ${userId}: ${(err as Error).message}`);
      throw new BadGatewayException({
        message: 'We could not verify your active orders and returns right now. Please try again in a moment.',
        errorCode: 'ELIGIBILITY_CHECK_FAILED',
      });
    }
  }

  private buildIdentityInternalHeaders(): Record<string, string> | null {
    const internalSecret = this.configService.get<string>('INTERNAL_SERVICE_SECRET', '');
    if (!internalSecret) return null;
    const systemContext: RequestUserContext = {
      userId: 'system-identity-service',
      email: 'system@shopixo.internal',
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
}
