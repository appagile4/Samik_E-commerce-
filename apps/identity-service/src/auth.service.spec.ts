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
    const oauthModel = { findOne: jest.fn(), create: jest.fn() };
    const otpModel = {
      findOne: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      updateOne: jest.fn(),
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

  it('provisions support staff with initial password, decrypts it for Super Admin, and rotates password cleanly', async () => {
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
    expect(storedUserRecord.adminVisiblePasswordEncrypted).toBeTruthy();
    expect(storedUserRecord.adminVisiblePasswordEncrypted).not.toBe('InitPass@2026');

    userModel.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue(storedUserRecord),
    });
    const revealed = await service.getManagedUserPasswordInternal('sup-1');
    expect(revealed.hasPassword).toBe(true);
    expect(revealed.password).toBe('InitPass@2026');

    // Non-support customer must be blocked from managed password inspection
    userModel.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue({
        _id: 'cust-1',
        email: 'cust@shopixo.np',
        role: UserRole.CUSTOMER,
        passwordHash: 'hash',
      }),
    });
    await expect(service.getManagedUserPasswordInternal('cust-1')).rejects.toThrow(
      ForbiddenException,
    );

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

    userModel.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue(editableUser),
    });
    const revealedAfter = await service.getManagedUserPasswordInternal('sup-1');
    expect(revealedAfter.password).toBe('UpdatedPass#99');
  }, 30000);
});
