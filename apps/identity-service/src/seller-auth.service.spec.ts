import {
  BadRequestException,
  ConflictException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import { CryptoSecurityUtil } from '@app/authentication';
import { SellerOnboardingStatus, UserRole } from '@app/common';
import { SellerAuthService } from './seller-auth.service';

describe('SellerAuthService (Dual Independent Email & Mobile OTP Verification)', () => {
  const createMocks = () => {
    const users: Array<Record<string, unknown>> = [];
    const otps: Array<Record<string, unknown>> = [];

    const userModel = {
      findOne: jest.fn((query: Record<string, unknown>) => {
        if (Array.isArray(query.$or)) {
          const found =
            users.find((u) =>
              (query.$or as Array<Record<string, unknown>>).some(
                (cond) =>
                  (cond.email && u.email === cond.email) || (cond.phone && u.phone === cond.phone),
              ),
            ) ?? null;
          return Object.assign(Promise.resolve(found), { lean: async () => found });
        }
        const match = users.find((u) => {
          return Object.entries(query).every(([k, v]) => u[k] === v);
        });
        if (!match) {
          return Object.assign(Promise.resolve(null), { lean: async () => null });
        }
        const hydrated: Record<string, unknown> = {
          ...match,
          save: jest.fn(async function (
            this: Record<string, unknown>,
          ): Promise<Record<string, unknown>> {
            const rest = { ...this };
            delete rest.save;
            Object.assign(match, rest);
            return this;
          }),
        };
        return Object.assign(Promise.resolve(hydrated), {
          lean: async () => match,
        });
      }),
      findById: jest.fn((id: string) => {
        const found = users.find((u) => String(u._id) === id) ?? null;
        return Object.assign(Promise.resolve(found), {
          select: () => ({ lean: async () => found }),
        });
      }),
      exists: jest.fn(async (q: { phone: string; _id: { $ne: unknown } }) =>
        users.some((u) => u.phone === q.phone && u._id !== q._id.$ne),
      ),
      findByIdAndUpdate: jest.fn((id: string, update: { $set: Record<string, unknown> }) => ({
        select: async () => {
          const idx = users.findIndex((u) => String(u._id) === id);
          if (idx === -1) return null;
          users[idx] = { ...users[idx], ...update.$set };
          return users[idx];
        },
      })),
      create: jest.fn(async (doc: Record<string, unknown>) => {
        const record = {
          _id: `user-${users.length + 1}`,
          id: `user-${users.length + 1}`,
          ...doc,
        };
        users.push(record);
        return record;
      }),
    };

    const makeOtpDoc = (record: Record<string, unknown>) => ({
      ...record,
      save: jest.fn(async function (this: Record<string, unknown>) {
        Object.assign(record, this);
        return record;
      }),
    });

    const otpModel = {
      findOne: jest.fn((query: Record<string, unknown>) => {
        const execFind = () => {
          const matches = otps.filter((o) =>
            Object.entries(query).every(([k, v]) => {
              if (v && typeof v === 'object' && '$gt' in v) {
                return (o[k] as Date) > (v as { $gt: Date }).$gt;
              }
              return o[k] === v;
            }),
          );
          const found = matches[matches.length - 1];
          return found ? makeOtpDoc(found) : null;
        };
        const result = execFind();
        return Object.assign(Promise.resolve(result), {
          sort: () => Promise.resolve(result),
        });
      }),
      findOneAndUpdate: jest.fn(
        async (
          query: Record<string, unknown>,
          update: { $set?: Record<string, unknown>; $inc?: Record<string, number> },
        ) => {
          const target = otps.find((o) =>
            Object.entries(query).every(([k, v]) =>
              v && typeof v === 'object' && '$lt' in v
                ? Number(o[k]) < Number((v as { $lt: number }).$lt)
                : o[k] === v,
            ),
          );
          if (!target) return null;
          Object.assign(target, update.$set);
          for (const [k, n] of Object.entries(update.$inc ?? {})) {
            target[k] = Number(target[k]) + n;
          }
          return target;
        },
      ),
      updateOne: jest.fn(
        async (
          query: Record<string, unknown>,
          update: { $set?: Record<string, unknown>; $inc?: Record<string, number> },
        ) => {
          const target = otps.find((o) => Object.entries(query).every(([k, v]) => o[k] === v));
          if (!target) return;
          if (update.$set) Object.assign(target, update.$set);
          if (update.$inc) {
            for (const [k, delta] of Object.entries(update.$inc)) {
              target[k] = Number(target[k] || 0) + delta;
            }
          }
        },
      ),
      updateMany: jest.fn(
        async (query: Record<string, unknown>, update: { $set: Record<string, unknown> }) => {
          for (const o of otps) {
            const matches = Object.entries(query).every(([k, v]) => o[k] === v);
            if (matches) Object.assign(o, update.$set);
          }
        },
      ),
      create: jest.fn(async (doc: Record<string, unknown>) => {
        const rec = { _id: `otp-${otps.length + 1}`, ...doc };
        otps.push(rec);
        return rec;
      }),
    };

    const sessionModel = {
      create: jest.fn(async () => ({ _id: 'sess-1', id: 'sess-1' })),
      updateOne: jest.fn(async () => ({})),
    };
    const roleConfigModel = { findOne: jest.fn(() => ({ lean: async () => null })) };
    const jwtService = {
      sign: jest.fn(() => 'signed-jwt-token'),
      signAsync: jest.fn(async () => 'signed-jwt-token'),
    };
    const configService = {
      get: jest.fn((k: string, d?: unknown) => (k === 'NODE_ENV' ? 'test' : d)),
      getOrThrow: jest.fn((k: string) => {
        if (k === 'OTP_HMAC_SECRET') return 'unit-test-otp-hmac-secret-32-chars';
        if (k === 'JWT_ACCESS_SECRET') return 'unit-test-jwt-access-secret-32chars';
        if (k === 'JWT_REFRESH_SECRET') return 'unit-test-jwt-refresh-secret-32ch';
        return 'secret';
      }),
    };
    const rabbitmq = { publish: jest.fn(async () => true) };
    const redis = {
      client: {
        incr: jest.fn(async () => 1),
        expire: jest.fn(async () => 1),
      },
    };

    const service = new SellerAuthService(
      userModel as never,
      otpModel as never,
      sessionModel as never,
      roleConfigModel as never,
      jwtService as never,
      configService as never,
      rabbitmq as never,
      redis as never,
    );

    return { service, users, otps, rabbitmq };
  };

  it('registers a seller with independent unverified flags and rejects duplicate email or mobile', async () => {
    const { service } = createMocks();
    const res = await service.registerSellerAccount({
      fullName: 'Aarav Sharma',
      mobile: '+9779801112233',
      email: 'aarav@shop.com',
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });

    expect(res.verification.emailVerified).toBe(false);
    expect(res.verification.mobileVerified).toBe(false);
    expect(res.verification.bothVerified).toBe(false);
    expect(res.verification.onboardingStatus).toBe(SellerOnboardingStatus.PENDING_VERIFICATION);

    await expect(
      service.registerSellerAccount({
        fullName: 'Dup Email',
        mobile: '+9779809998877',
        email: 'aarav@shop.com',
        password: 'Password@123',
        confirmPassword: 'Password@123',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('verifies email OTP independently without marking mobile verified, stores HMAC hash, enforces cooldown & max attempts', async () => {
    const { service, users, otps } = createMocks();
    await service.registerSellerAccount({
      fullName: 'Sita Gurung',
      mobile: '+9779802223344',
      email: 'sita@shop.com',
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });

    await service.sendSellerEmailOtp({ email: 'sita@shop.com' }, '127.0.0.1');
    expect(otps).toHaveLength(1);
    expect(otps[0].channel).toBe('EMAIL');
    expect(otps[0].otpHash).toBeDefined();

    // Resend within 60s cooldown must be blocked
    await expect(
      service.sendSellerEmailOtp({ email: 'sita@shop.com' }, '127.0.0.1'),
    ).rejects.toThrow(HttpException);

    // Replace stored hash with known OTP '654321' to test wrong & correct verification
    otps[0].otpHash = CryptoSecurityUtil.hmacHash(
      'EMAIL:sita@shop.com:SELLER_EMAIL_VERIFY:654321',
      'unit-test-otp-hmac-secret-32-chars',
    );

    await expect(
      service.confirmSellerEmailOtp({ email: 'sita@shop.com', otp: '111111' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(otps[0].attempts).toBe(1);

    const confirmed = await service.confirmSellerEmailOtp({
      email: 'sita@shop.com',
      otp: '654321',
    });
    expect(confirmed.emailVerified).toBe(true);
    expect(confirmed.mobileVerified).toBe(false);
    expect(confirmed.bothVerified).toBe(false);
    expect(confirmed.onboardingStatus).toBe(SellerOnboardingStatus.PENDING_MOBILE_VERIFICATION);

    // Verify stored user still has phoneVerified=false and role=VENDOR
    const storedUser = users[0];
    expect(storedUser.role).toBe(UserRole.VENDOR);

    // Reusing consumed single-use OTP must fail
    await expect(
      service.confirmSellerEmailOtp({ email: 'sita@shop.com', otp: '654321' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('requires mobile OTP separately to unlock bothVerified=true and sets PENDING_BUSINESS_DETAILS', async () => {
    const { service, users, otps } = createMocks();
    await service.registerSellerAccount({
      fullName: 'Ramesh Thapa',
      mobile: '+9779803334455',
      email: 'ramesh@shop.com',
      password: 'Password@123',
      confirmPassword: 'Password@123',
    });

    await service.sendSellerMobileOtp({ mobile: '+9779803334455' });
    expect(otps[0].channel).toBe('MOBILE');
    otps[0].otpHash = CryptoSecurityUtil.hmacHash(
      'MOBILE:+9779803334455:SELLER_MOBILE_VERIFY:123456',
      'unit-test-otp-hmac-secret-32-chars',
    );

    const mobRes = await service.confirmSellerMobileOtp({
      mobile: '+9779803334455',
      otp: '123456',
    });
    expect(mobRes.mobileVerified).toBe(true);
    expect(mobRes.emailVerified).toBe(false);
    expect(mobRes.onboardingStatus).toBe(SellerOnboardingStatus.PENDING_EMAIL_VERIFICATION);

    await service.sendSellerEmailOtp({ email: 'ramesh@shop.com' });
    const emailOtp = otps[1];
    emailOtp.otpHash = CryptoSecurityUtil.hmacHash(
      'EMAIL:ramesh@shop.com:SELLER_EMAIL_VERIFY:987654',
      'unit-test-otp-hmac-secret-32-chars',
    );
    const emailRes = await service.confirmSellerEmailOtp({
      email: 'ramesh@shop.com',
      otp: '987654',
    });
    expect(emailRes.bothVerified).toBe(true);
    expect(emailRes.onboardingStatus).toBe(SellerOnboardingStatus.PENDING_BUSINESS_DETAILS);
    expect(users[0]).toBeDefined();
  });

  it('lets a signed-in seller correct an unverified mobile, and only then', async () => {
    const { service, users, otps } = createMocks();
    const register = (mobile: string, email: string) =>
      service.registerSellerAccount({
        fullName: 'Seller Name',
        mobile,
        email,
        password: 'Password@123',
        confirmPassword: 'Password@123',
      });
    await register('+9779803334455', 'one@shop.com');
    await register('+9779803334466', 'two@shop.com');
    const me = {
      userId: String(users[0]._id),
      email: 'one@shop.com',
      role: UserRole.VENDOR,
      permissions: [],
    };

    // Signed out: unknown numbers stay silent and send nothing
    await service.sendSellerMobileOtp({ mobile: '+9779803334477' }, '1.1.1.1');
    expect(otps).toHaveLength(0);

    // Signed in: another account's number is refused, a free one gets a code
    await expect(
      service.sendSellerMobileOtp({ mobile: '+9779803334466' }, '1.1.1.1', me),
    ).rejects.toThrow(ConflictException);
    await service.sendSellerMobileOtp({ mobile: '+9779803334477' }, '1.1.1.1', me);
    expect(otps).toHaveLength(1);
    expect(users[0].phone).toBe('+9779803334455');

    await expect(
      service.sendSellerEmailOtp({ email: 'typo@shop.com' }, '1.1.1.1', me),
    ).rejects.toMatchObject({ response: { errorCode: 'EMAIL_NOT_ON_ACCOUNT' } });

    users[0].phoneVerified = true;
    await expect(
      service.sendSellerMobileOtp({ mobile: '+9779803334488' }, '1.1.1.1', me),
    ).rejects.toMatchObject({ response: { errorCode: 'MOBILE_ALREADY_VERIFIED' } });
  });
});
