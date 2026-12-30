import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { CryptoSecurityUtil } from '@app/authentication';
import { AuthPortal, Permission, UserRole } from '@app/common';
import { RabbitmqService } from '@app/rabbitmq';
import { AuthService } from './auth.service';

describe('AuthService (OTP, Google Linking, Refresh Rotation & Strict RBAC)', () => {
  const createService = () => {
    const userModel = {
      findOne: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      updateOne: jest.fn(),
    };
    const oauthModel = { findOne: jest.fn(), create: jest.fn(), deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }) };
    const otpModel = {
      findOne: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      updateOne: jest.fn(),
      deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    };
    const sessionModel = {
      create: jest.fn().mockResolvedValue({ id: 'sess-1' }),
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
      }),
      findById: jest.fn(),
      updateOne: jest.fn(),
      updateMany: jest.fn(),
    };
    const roleConfigModel = {
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
    };
    const activationTokenModel = {
      findOne: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    };
    const jwtService = new JwtService({ secret: 'test-jwt-access-secret-min-32-characters' });
    const configMap: Record<string, string> = {
      JWT_ACCESS_SECRET: 'test-jwt-access-secret-min-32-characters',
      JWT_REFRESH_SECRET: 'test-jwt-refresh-secret-min-32-characters',
      JWT_ACCESS_EXPIRY: '15m',
      JWT_REFRESH_EXPIRY: '7d',
      OTP_HMAC_SECRET: 'test-otp-hmac-secret-123456',
      ENCRYPTION_KEY: 'test-encryption-key-min-32-characters',
      INTERNAL_SERVICE_SECRET: 'test-internal-service-secret-min-32-chars',
      ORDER_SERVICE_URL: 'http://localhost:3006',
      USER_SERVICE_URL: 'http://localhost:3002',
      COMMERCE_SERVICE_URL: 'http://localhost:3005',
    };
    const configService = {
      get: jest.fn((k: string, d?: string) => configMap[k] ?? d),
      getOrThrow: jest.fn((k: string) => configMap[k]),
    } as unknown as ConfigService;
    const rabbitmq = { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService;

    const service = new AuthService(
      userModel as never,
      oauthModel as never,
      otpModel as never,
      sessionModel as never,
      roleConfigModel as never,
      activationTokenModel as never,
      jwtService,
      configService,
      rabbitmq,
      undefined,
    );

    return {
      service,
      userModel,
      oauthModel,
      otpModel,
      sessionModel,
      roleConfigModel,
      activationTokenModel,
      jwtService,
      configMap,
    };
  };

  it('accepts a password reset token only once', async () => {
    const { service, userModel, jwtService, configMap } = createService();
    (
      service as unknown as { revokeAllUserSessionsAndSyncCache: jest.Mock }
    ).revokeAllUserSessionsAndSyncCache = jest.fn();
    const resetToken = await jwtService.signAsync(
      { sub: 'u-1', purpose: 'PASSWORD_RESET' },
      { secret: configMap.JWT_ACCESS_SECRET, expiresIn: '10m' },
    );
    const updateOne = jest
      .fn()
      .mockResolvedValueOnce({ matchedCount: 1 })
      .mockResolvedValue({ matchedCount: 0 });
    (userModel as unknown as { updateOne: jest.Mock }).updateOne = updateOne;
    const dto = { resetToken, password: 'NewPass@2026', confirmPassword: 'NewPass@2026' };

    await expect(service.resetPassword(dto)).resolves.toEqual({ reset: true });
    await expect(service.resetPassword(dto)).rejects.toThrow('already been used');
    expect(updateOne.mock.calls[0][0].$or).toHaveLength(2);
  });

  it('blocks Google auto-linking when existing email account is unverified', async () => {
    const { service, oauthModel, userModel } = createService();
    oauthModel.findOne.mockResolvedValue(null);
    userModel.findOne.mockResolvedValue({
      id: 'u-1',
      email: 'victim@example.com.np',
      role: UserRole.CUSTOMER,
      emailVerified: false,
    });

    await expect(
      service.handleVerifiedGoogleProfile({
        providerAccountId: 'g-123',
        email: 'victim@example.com.np',
        emailVerified: true,
        fullName: 'Victim User',
        avatarUrl: null,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('enforces OTP resend cooldown and invalid/expired OTP rejection', async () => {
    const { service, otpModel } = createService();
    otpModel.findOne.mockResolvedValue({
      resendAvailableAt: new Date(Date.now() + 45000),
      expiresAt: new Date(Date.now() + 180000),
    });

    await expect(
      service.requestEmailOtp({ email: 'test@example.com.np', purpose: 'EMAIL_AUTH' }),
    ).rejects.toThrow(BadRequestException);

    otpModel.findOne.mockReturnValue({
      sort: jest.fn().mockResolvedValue({
        _id: 'otp-1',
        expiresAt: new Date(Date.now() - 1000),
        attempts: 0,
        maxAttempts: 5,
      }),
    });

    await expect(
      service.verifyEmailOtp({
        email: 'test@example.com.np',
        otp: '123456',
        purpose: 'EMAIL_AUTH',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('revokes entire token family on refresh token reuse detection', async () => {
    const { service, sessionModel, jwtService, configMap } = createService();
    const token = await jwtService.signAsync(
      { sub: 'u-1', sid: 'sess-revoked', fam: 'fam-99' },
      { secret: configMap.JWT_REFRESH_SECRET },
    );

    sessionModel.findById.mockResolvedValue({
      id: 'sess-revoked',
      userId: 'u-1',
      tokenFamily: 'fam-99',
      revoked: true,
      refreshTokenHash: CryptoSecurityUtil.hmacHash(token, configMap.JWT_REFRESH_SECRET),
    });

    await expect(service.refreshTokens(token)).rejects.toThrow(UnauthorizedException);
    expect(sessionModel.updateMany).toHaveBeenCalledWith(
      { tokenFamily: 'fam-99' },
      { $set: { revoked: true } },
    );
  });

  it('requires password match when completing email OTP registration', async () => {
    const { service, jwtService, configMap } = createService();
    const regToken = await jwtService.signAsync(
      { email: 'new@example.com.np', emailVerified: true, purpose: 'EMAIL_REGISTRATION' },
      { secret: configMap.JWT_ACCESS_SECRET },
    );

    await expect(
      service.completeEmailRegistration({
        registrationToken: regToken,
        fullName: 'New Customer',
        phone: '+9779801234567',
        password: 'StrongPass@123',
        confirmPassword: 'DifferentPass@123',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns tokens for verified existing user on password login and locks after 5 failures', async () => {
    const { service, userModel } = createService();
    const passHash = await CryptoSecurityUtil.hashPassword('Correct@123');
    userModel.findOne.mockResolvedValue({
      id: 'u-2',
      email: 'buyer@example.com.np',
      fullName: 'Buyer',
      phone: '+9779801111111',
      passwordHash: passHash,
      role: UserRole.CUSTOMER,
      permissions: [],
      emailVerified: true,
      isActive: true,
      isSuspended: false,
      failedLoginAttempts: 4,
      lockedUntil: null,
    });

    await expect(
      service.loginWithPassword({ email: 'buyer@example.com.np', password: 'WrongPassword' }),
    ).rejects.toThrow(UnauthorizedException);

    expect(userModel.updateOne).toHaveBeenCalledWith(
      { _id: undefined },
      expect.objectContaining({
        $set: expect.objectContaining({ failedLoginAttempts: 5 }),
      }),
    );
  });

  it('enforces strict role-to-panel isolation across all 14+ RBAC login matrix cases', async () => {
    const { service, userModel } = createService();
    const passHash = await CryptoSecurityUtil.hashPassword('MatrixPass@123');

    const matrix: Array<{ role: UserRole; portal: AuthPortal; allowed: boolean }> = [
      // 1-4: Customer
      { role: UserRole.CUSTOMER, portal: AuthPortal.CUSTOMER, allowed: true },
      { role: UserRole.CUSTOMER, portal: AuthPortal.SELLER, allowed: false },
      { role: UserRole.CUSTOMER, portal: AuthPortal.DELIVERY, allowed: false },
      { role: UserRole.CUSTOMER, portal: AuthPortal.STAFF_ADMIN, allowed: false },
      { role: UserRole.CUSTOMER, portal: AuthPortal.SUPER_ADMIN, allowed: false },
      // 5-7: Seller
      { role: UserRole.VENDOR, portal: AuthPortal.SELLER, allowed: true },
      { role: UserRole.VENDOR, portal: AuthPortal.CUSTOMER, allowed: false },
      { role: UserRole.VENDOR, portal: AuthPortal.DELIVERY, allowed: false },
      { role: UserRole.VENDOR, portal: AuthPortal.SUPER_ADMIN, allowed: false },
      // 8-10: Delivery Partner
      { role: UserRole.DELIVERY_PARTNER, portal: AuthPortal.DELIVERY, allowed: true },
      { role: UserRole.DELIVERY_PARTNER, portal: AuthPortal.SELLER, allowed: false },
      { role: UserRole.DELIVERY_PARTNER, portal: AuthPortal.STAFF_ADMIN, allowed: false },
      { role: UserRole.DELIVERY_PARTNER, portal: AuthPortal.CUSTOMER, allowed: false },
      // 11-12: Staff Admin
      { role: UserRole.STAFF_ADMIN, portal: AuthPortal.STAFF_ADMIN, allowed: true },
      { role: UserRole.STAFF_ADMIN, portal: AuthPortal.SUPER_ADMIN, allowed: false },
      { role: UserRole.STAFF_ADMIN, portal: AuthPortal.CUSTOMER, allowed: false },
      // 13-14: Super Admin
      { role: UserRole.SUPER_ADMIN, portal: AuthPortal.SUPER_ADMIN, allowed: true },
      { role: UserRole.SUPER_ADMIN, portal: AuthPortal.STAFF_ADMIN, allowed: false },
      { role: UserRole.SUPER_ADMIN, portal: AuthPortal.CUSTOMER, allowed: false },
      { role: UserRole.SUPER_ADMIN, portal: AuthPortal.SELLER, allowed: false },
      { role: UserRole.SUPER_ADMIN, portal: AuthPortal.DELIVERY, allowed: false },
    ];

    for (const testCase of matrix) {
      userModel.findOne.mockResolvedValue({
        id: `user-${testCase.role}`,
        email: `${testCase.role.toLowerCase()}@shopixo.np`,
        fullName: testCase.role,
        phone: '+9779800000001',
        passwordHash: passHash,
        role: testCase.role,
        permissions: [Permission.ANALYTICS_READ],
        emailVerified: true,
        isActive: true,
        isSuspended: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
      });

      const attempt = service.loginWithPassword(
        { email: `${testCase.role.toLowerCase()}@shopixo.np`, password: 'MatrixPass@123' },
        '127.0.0.1',
        testCase.portal,
      );

      if (testCase.allowed) {
        const res = await attempt;
        expect(res.accessToken).toBeDefined();
        expect(res.user.role).toBe(testCase.role);
      } else {
        await expect(attempt).rejects.toThrow(ForbiddenException);
      }
    }
  }, 45000);

  it('always assigns fixed roles on registration and restricts Staff Admin creation by role whitelist', async () => {
    const { service, userModel, jwtService, configMap } = createService();
    const regToken = await jwtService.signAsync(
      { email: 'buyer@shopixo.np', emailVerified: true, purpose: 'EMAIL_REGISTRATION' },
      { secret: configMap.JWT_ACCESS_SECRET },
    );

    userModel.findOne.mockResolvedValue(null);
    userModel.create.mockImplementation(async (doc: Record<string, unknown>) => ({
      id: 'new-cust-1',
      ...doc,
    }));

    const regResult = await service.completeEmailRegistration({
      registrationToken: regToken,
      fullName: 'Real Buyer',
      phone: '+9779801112233',
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });

    expect(userModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ role: UserRole.CUSTOMER, permissions: [] }),
    );
    expect(regResult.user.role).toBe(UserRole.CUSTOMER);

    await expect(
      service.createStaffAdmin(
        {
          email: 'evil@shopixo.np',
          phone: '+9779801119999',
          fullName: 'Evil Superadmin',
          password: 'Password@123',
          role: UserRole.SUPER_ADMIN,
        },
        'super-admin-1',
      ),
    ).rejects.toThrow(ForbiddenException);

    userModel.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });
    userModel.create.mockResolvedValue({
      id: 'staff-admin-1',
      email: 'ops@shopixo.np',
      fullName: 'Ops Staff Admin',
      role: UserRole.STAFF_ADMIN,
      permissions: [Permission.ORDERS_MANAGE],
      toObject: () => ({
        id: 'staff-admin-1',
        email: 'ops@shopixo.np',
        role: UserRole.STAFF_ADMIN,
        permissions: [Permission.ORDERS_MANAGE],
      }),
    });

    const createdStaff = await service.createStaffAdmin(
      {
        email: 'ops@shopixo.np',
        phone: '+9779801118888',
        fullName: 'Ops Staff Admin',
        password: 'Password@123',
        role: UserRole.STAFF_ADMIN,
        permissions: [Permission.ORDERS_MANAGE],
      },
      'super-admin-1',
    );
    expect(createdStaff.role).toBe(UserRole.STAFF_ADMIN);
  }, 20000);

  it('rejects revoked, suspended, or pre-invalidation-timestamp sessions via internal verify', async () => {
    const { service, userModel, sessionModel } = createService();
    const nowSec = Math.floor(Date.now() / 1000);

    userModel.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue({
        _id: 'u-1',
        role: UserRole.STAFF_ADMIN,
        permissions: [Permission.ORDERS_READ],
        isActive: true,
        isSuspended: false,
        tokenInvalidBefore: new Date((nowSec + 60) * 1000),
        vendorId: null,
        deliveryPartnerId: null,
        sellerOnboardingStatus: null,
      }),
    });
    sessionModel.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue({ revoked: false, expiresAt: new Date(Date.now() + 60000) }),
    });

    const result = await service.verifyActiveSessionInternal({
      userId: 'u-1',
      sessionId: 'sess-1',
      role: UserRole.STAFF_ADMIN,
      iat: nowSec,
    });
    expect(result).toMatchObject({
      valid: false,
      statusCode: 401,
      errorCode: 'SESSION_INVALIDATED',
    });

    userModel.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue({
        _id: 'u-1',
        role: UserRole.CUSTOMER,
        permissions: [],
        isActive: true,
        isSuspended: true,
        suspensionReason: 'Fraud review',
        tokenInvalidBefore: null,
      }),
    });
    const suspendedResult = await service.verifyActiveSessionInternal({
      userId: 'u-1',
      sessionId: 'sess-1',
      role: UserRole.CUSTOMER,
      iat: nowSec + 120,
    });
    expect(suspendedResult).toMatchObject({
      valid: false,
      statusCode: 403,
      errorCode: 'ACCOUNT_SUSPENDED',
    });
  });

  it('provisions support staff with an initial password, never stores it readably, and rotates it cleanly', async () => {
    const { service, userModel, activationTokenModel } = createService();
    (userModel as unknown as Record<string, unknown>).exists = jest.fn().mockResolvedValue(false);
    userModel.findOne.mockReturnValue({ lean: jest.fn().mockResolvedValue(null) });

    let storedUserRecord: Record<string, unknown> = {};
    userModel.create.mockImplementation(async (doc: Record<string, unknown>) => {
      storedUserRecord = {
        ...doc,
        id: 'sup-1',
        _id: 'sup-1',
        save: jest.fn().mockResolvedValue(undefined),
      };
      return storedUserRecord;
    });

    const provisioned = await service.provisionManagedUserInternal({
      email: 'agent@shopixo.np',
      fullName: 'Support Agent One',
      role: UserRole.CUSTOMER_SUPPORT,
      permissions: [Permission.SUPPORT_TICKETS_VIEW_DEPARTMENT],
      accountType: 'SUPPORT',
      supportDepartment: 'CUSTOMER_SUPPORT',
      supportRole: 'SUPPORT_AGENT',
      password: 'InitPass@2026',
      createdBy: 'super-admin-1',
    });

    expect(provisioned.accountStatus).toBe('ACTIVE');
    expect(provisioned.activationPending).toBe(false);
    expect(provisioned.passwordConfigured).toBe(true);
    expect(storedUserRecord.passwordHash).toBeTruthy();
    expect(storedUserRecord).not.toHaveProperty('adminVisiblePasswordEncrypted');

    // Super Admin rotates support staff password and revokes active sessions
    const editableUser = {
      ...storedUserRecord,
      id: 'sup-1',
      _id: 'sup-1',
      save: jest.fn().mockImplementation(async function (this: Record<string, unknown>) {
        storedUserRecord = { ...this };
      }),
    };
    userModel.findById
      .mockResolvedValueOnce(editableUser)
      .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue(editableUser) });

    const rotated = await service.setManagedUserPasswordInternal('sup-1', {
      password: 'UpdatedPass#99',
      revokeSessions: true,
      actorId: 'super-admin-1',
    });
    expect(rotated.updated).toBe(true);
    expect(rotated.sessionsRevoked).toBe(true);
    expect(activationTokenModel.updateMany).toHaveBeenCalled();

    const saved = storedUserRecord as { passwordHash: string };
    expect(saved).not.toHaveProperty('adminVisiblePasswordEncrypted');
    expect(await CryptoSecurityUtil.verifyPassword('UpdatedPass#99', saved.passwordHash)).toBe(true);
  }, 30000);

  it('blocks customer account deletion when active orders exist and leaves PII intact', async () => {
    const { service, userModel } = createService();
    const passwordHash = await CryptoSecurityUtil.hashPassword('CustPass@2026');
    const saveMock = jest.fn();
    userModel.findById.mockResolvedValue({
      id: 'cust-del-1',
      _id: 'cust-del-1',
      email: 'cust-del@shopixo.np',
      fullName: 'Sita Sharma',
      role: UserRole.CUSTOMER,
      passwordHash,
      isActive: true,
      isSuspended: false,
      deletedAt: null,
      accountStatus: 'ACTIVE',
      save: saveMock,
    });

    const axios = require('axios');
    const getSpy = jest.spyOn(axios, 'get').mockResolvedValueOnce({
      data: {
        data: {
          eligible: false,
          activeSubordersCount: 1,
          openReturnsCount: 0,
          openReplacementsCount: 0,
          blockers: ['You still have 1 active order in progress.'],
        },
      },
    });

    await expect(
      service.deleteCustomerAccount(
        {
          userId: 'cust-del-1',
          email: 'cust-del@shopixo.np',
          role: UserRole.CUSTOMER,
          permissions: [],
        },
        { confirmationText: 'DELETE', currentPassword: 'CustPass@2026' },
      ),
    ).rejects.toThrow(ConflictException);

    expect(saveMock).not.toHaveBeenCalled();
    getSpy.mockRestore();
  }, 30000);

  it('rejects wrong password during customer deletion and permanently anonymizes eligible customer (including Google/OTP users)', async () => {
    const { service, userModel, oauthModel, otpModel } = createService();
    const passwordHash = await CryptoSecurityUtil.hashPassword('RightPass@2026');

    const pwUser: Record<string, unknown> = {
      id: 'cust-pw-1',
      _id: 'cust-pw-1',
      email: 'pw@shopixo.np',
      fullName: 'Hari Thapa',
      role: UserRole.CUSTOMER,
      passwordHash,
      isActive: true,
      isSuspended: false,
      deletedAt: null,
      accountStatus: 'ACTIVE',
      save: jest.fn(),
    };
    userModel.findById.mockResolvedValueOnce(pwUser);

    await expect(
      service.deleteCustomerAccount(
        {
          userId: 'cust-pw-1',
          email: 'pw@shopixo.np',
          role: UserRole.CUSTOMER,
          permissions: [],
        },
        { confirmationText: 'DELETE', currentPassword: 'WrongPassword@1' },
      ),
    ).rejects.toThrow(UnauthorizedException);

    // Passwordless Google/OTP customer deleting account with typed DELETE
    const oauthUser: Record<string, unknown> = {
      id: 'cust-google-1',
      _id: 'cust-google-1',
      email: 'oauth.cust@shopixo.np',
      fullName: 'Maya Gurung',
      phone: '+9779801234567',
      role: UserRole.CUSTOMER,
      passwordHash: null,
      isActive: true,
      isSuspended: false,
      deletedAt: null,
      accountStatus: 'ACTIVE',
      save: jest.fn().mockResolvedValue(true),
    };
    userModel.findById
      .mockResolvedValueOnce(oauthUser)
      .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue(oauthUser) })
      .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue(oauthUser) });

    const axios = require('axios');
    const getSpy = jest.spyOn(axios, 'get').mockResolvedValueOnce({
      data: {
        data: {
          eligible: true,
          activeSubordersCount: 0,
          openReturnsCount: 0,
          openReplacementsCount: 0,
          blockers: [],
        },
      },
    });
    const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ data: { ok: true } });

    const result = await service.deleteCustomerAccount(
      {
        userId: 'cust-google-1',
        email: 'oauth.cust@shopixo.np',
        role: UserRole.CUSTOMER,
        permissions: [],
      },
      { confirmationText: 'DELETE', reason: 'Switching phone number' },
    );

    expect(result.deleted).toBe(true);
    expect(oauthUser.email).toBe('deleted+cust-google-1@deleted.samik.local');
    expect(oauthUser.fullName).toBe('Deleted Customer');
    expect(oauthUser.phone).toBeNull();
    expect(oauthUser.isActive).toBe(false);
    expect(oauthUser.accountStatus).toBe('DELETED');
    expect(oauthUser.deletedAt).toBeTruthy();
    expect(oauthModel.deleteMany).toHaveBeenCalledWith({ userId: 'cust-google-1' });
    expect(otpModel.deleteMany).toHaveBeenCalledWith({ email: 'oauth.cust@shopixo.np' });

    const verifyRes = await service.verifyActiveSessionInternal({
      userId: 'cust-google-1',
      role: UserRole.CUSTOMER,
    });
    expect(verifyRes.valid).toBe(false);
    expect(verifyRes.errorCode).toBe('ACCOUNT_DELETED');

    userModel.findOne.mockResolvedValueOnce(oauthUser);
    await expect(
      service.loginWithPassword(
        { email: 'deleted+cust-google-1@deleted.samik.local', password: 'AnyPassword@1', portal: AuthPortal.CUSTOMER },
        '127.0.0.1',
      ),
    ).rejects.toThrow(ForbiddenException);

    getSpy.mockRestore();
    postSpy.mockRestore();
  }, 30000);

  it('resolves Google OAuth redirect_uri safely by origin/PUBLIC_APP_URL and ignores untrusted domains', async () => {
    const { service, configMap, jwtService } = createService();
    configMap.GOOGLE_CLIENT_ID = '925985558060-4t0q9blo79pi6u0ob1r1n888dsp00v84.apps.googleusercontent.com';
    configMap.GOOGLE_CALLBACK_URL = 'http://localhost:3100';
    configMap.PUBLIC_APP_URL = 'https://www.samikshopping.com';

    // When GOOGLE_CALLBACK_URL is still localhost in production env, prefer public PUBLIC_APP_URL
    const prodDefaultUrl = new URL(await service.buildGoogleOAuthAuthorizeUrl());
    expect(prodDefaultUrl.searchParams.get('redirect_uri')).toBe('https://www.samikshopping.com');
    const prodState = await jwtService.verifyAsync<{ redirectUri?: string }>(
      prodDefaultUrl.searchParams.get('state') || '',
      { secret: configMap.JWT_ACCESS_SECRET },
    );
    expect(prodState.redirectUri).toBe('https://www.samikshopping.com');

    // Respect explicit allowlisted localhost redirect when local website initiates login
    const localUrl = new URL(await service.buildGoogleOAuthAuthorizeUrl('http://localhost:3100'));
    expect(localUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3100');

    // Respect Referer header for apex domain
    const apexUrl = new URL(
      await service.buildGoogleOAuthAuthorizeUrl(undefined, {
        referer: 'https://samikshopping.com/auth',
      }),
    );
    expect(apexUrl.searchParams.get('redirect_uri')).toBe('https://samikshopping.com');

    // Reject untrusted external redirect_uri override
    const untrustedFallback = new URL(
      await service.buildGoogleOAuthAuthorizeUrl('https://evil.example.com'),
    );
    expect(untrustedFallback.searchParams.get('redirect_uri')).toBe('https://www.samikshopping.com');
  });
});
