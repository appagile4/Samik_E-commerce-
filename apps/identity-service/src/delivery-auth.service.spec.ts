import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import axios from 'axios';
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

  it('blocks delivery partner deletion when online duty or unsettled COD exists and succeeds when eligible', async () => {
    const passwordHash = await CryptoSecurityUtil.hashPassword('RiderPass@2026');
    const riderRecord: Record<string, unknown> = {
      id: 'rider-user-1',
      _id: 'rider-user-1',
      email: 'rider.del@shopixo.com.np',
      phone: '+9779809988776',
      fullName: 'Bikram Thapa',
      role: UserRole.DELIVERY_PARTNER,
      passwordHash,
      isActive: true,
      isSuspended: false,
      accountStatus: 'ACTIVE',
      deletedAt: null,
      save: jest.fn().mockResolvedValue(true),
    };

    const userModel = {
      findOne: jest.fn().mockResolvedValue(riderRecord),
      findById: jest.fn().mockImplementation(() => ({
        lean: jest.fn().mockResolvedValue(riderRecord),
        ...riderRecord,
      })),
      updateOne: jest.fn().mockResolvedValue({ acknowledged: true }),
    };
    userModel.findById.mockResolvedValue(riderRecord);

    const otpModel = { deleteMany: jest.fn().mockResolvedValue({ deletedCount: 1 }) };
    const sessionModel = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
      }),
      updateMany: jest.fn().mockResolvedValue({ acknowledged: true }),
    };

    const svc = new DeliveryAuthService(
      userModel as never,
      otpModel as never,
      sessionModel as never,
      {} as never,
      { signAsync: jest.fn() } as unknown as JwtService,
      {
        get: jest.fn((k: string, d?: string) => (k === 'INTERNAL_SERVICE_SECRET' ? 'secret-min-32-chars-value-here-1' : d ?? '')),
        getOrThrow: jest.fn(() => 'secret'),
      } as unknown as ConfigService,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
    );

    const getSpy = jest
      .spyOn(axios, 'get')
      .mockResolvedValueOnce({
        data: { data: { eligible: false, isOnline: true, blockers: ['Go OFFLINE first.'] } },
      })
      .mockResolvedValueOnce({
        data: { data: { eligible: false, unsettledCodCount: 1, blockers: ['Settle COD first.'] } },
      });

    await expect(
      svc.deletePartnerAccount(
        {
          userId: 'rider-user-1',
          email: 'rider.del@shopixo.com.np',
          role: UserRole.DELIVERY_PARTNER,
          permissions: [],
        },
        { confirmationText: 'DELETE', currentPassword: 'RiderPass@2026' },
      ),
    ).rejects.toThrow(ConflictException);
    expect(riderRecord.save).not.toHaveBeenCalled();

    getSpy
      .mockResolvedValueOnce({
        data: { data: { eligible: true, isOnline: false, activeJobsCount: 0, blockers: [] } },
      })
      .mockResolvedValueOnce({
        data: { data: { eligible: true, unsettledCodCount: 0, heldDepositAmount: 0, blockers: [] } },
      });
    const postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ data: { deleted: true } });

    const res = await svc.deletePartnerAccount(
      {
        userId: 'rider-user-1',
        email: 'rider.del@shopixo.com.np',
        role: UserRole.DELIVERY_PARTNER,
        permissions: [],
      },
      { confirmationText: 'DELETE', currentPassword: 'RiderPass@2026', reason: 'No longer delivering' },
    );

    expect(res.deleted).toBe(true);
    expect(riderRecord.accountStatus).toBe('DELETED');
    expect(riderRecord.email).toBe('deleted+rider-user-1@deleted.samik.local');
    expect(riderRecord.isActive).toBe(false);

    await expect(
      svc.login({ identifier: 'deleted+rider-user-1@deleted.samik.local', password: 'Any' }),
    ).rejects.toThrow(ForbiddenException);

    getSpy.mockRestore();
    postSpy.mockRestore();
  }, 30000);
});
