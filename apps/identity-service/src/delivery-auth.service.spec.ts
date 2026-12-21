import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@app/common';
import { CryptoSecurityUtil } from '@app/authentication';
import { RabbitmqService } from '@app/rabbitmq';
import { DeliveryAuthService } from './delivery-auth.service';

describe('DeliveryAuthService (Strict RBAC & Portal Isolation)', () => {
  const createService = (userOverride?: Record<string, unknown>) => {
    const userModel = {
      findOne: jest.fn().mockImplementation(() => ({
        lean: jest.fn().mockResolvedValue(userOverride ?? null),
        ...(userOverride ?? {}),
      })),
      create: jest.fn(),
      updateOne: jest.fn(),
    };
    const svc = new DeliveryAuthService(
      userModel as never,
      {} as never,
      {} as never,
      {} as never,
      { signAsync: jest.fn() } as unknown as JwtService,
      { get: jest.fn(() => ''), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
    );
    return { svc, userModel };
  };

  it('blocks CUSTOMER or VENDOR credentials from logging into the Delivery Partner portal', async () => {
    const passwordHash = await CryptoSecurityUtil.hashPassword('StrongPass@123');
    const customerRecord = {
      id: 'u-cust-1',
      email: 'cust@shopixo.com.np',
      role: UserRole.CUSTOMER,
      passwordHash,
      isActive: true,
      isSuspended: false,
    };
    const { svc } = createService(customerRecord);

    await expect(
      svc.login({ identifier: 'cust@shopixo.com.np', password: 'StrongPass@123' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects duplicate mobile number during Delivery Partner registration', async () => {
    const { svc } = createService({ email: 'other@shopixo.com.np', phone: '+9779801112233' });

    await expect(
      svc.register({
        fullName: 'Raju Rai',
        mobile: '+9779801112233',
        email: 'raju@shopixo.com.np',
        password: 'DeliveryPass@2026',
        confirmPassword: 'DeliveryPass@2026',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('allows repeated delivery OTP dispatches from the same IP without a 15-minute lockout', async () => {
    const partnerRecord = {
      id: 'u-dlv-1',
      email: 'rider@shopixo.com.np',
      phone: '+9779801234567',
      role: UserRole.DELIVERY_PARTNER,
      isActive: true,
      isSuspended: false,
    };
    const userModel = {
      findOne: jest.fn().mockResolvedValue(partnerRecord),
    };
    const otpModel = {
      findOne: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ acknowledged: true }),
      create: jest.fn().mockResolvedValue({ _id: 'otp-1' }),
    };
    const svc = new DeliveryAuthService(
      userModel as never,
      otpModel as never,
      {} as never,
      {} as never,
      { signAsync: jest.fn() } as unknown as JwtService,
      { get: jest.fn(() => ''), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
    );

    for (let i = 0; i < 8; i += 1) {
      const target = `+977980123456${i}`;
      const res = await svc.sendOtp(
        { channel: 'MOBILE', target, purpose: 'DELIVERY_MOBILE_VERIFY' },
        '127.0.0.1',
      );
      expect(res.sent).toBe(true);
    }
  });
});
