import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CryptoSecurityUtil } from '@app/authentication';
import { DeliveryPartnerStatus, DeliveryStatus, RequestUserContext, UserRole } from '@app/common';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import { LogisticsService } from './logistics.service';

describe('LogisticsService (Partner Approval, Dispatch & OTP Completion)', () => {
  const createLogistics = () => {
    const partnerModel = { findOne: jest.fn(), updateOne: jest.fn() };
    const jobModel = { findById: jest.fn() };
    const redis = { client: { zrem: jest.fn() } } as unknown as RedisService;
    const rabbitmq = { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService;
    const configService = {
      getOrThrow: jest.fn(() => 'test-otp-hmac-secret-123456'),
    } as unknown as ConfigService;

    const service = new LogisticsService(
      partnerModel as never,
      jobModel as never,
      redis,
      rabbitmq,
      configService,
    );
    return { service, partnerModel, jobModel };
  };

  it('blocks unapproved delivery partner from going online', async () => {
    const { service, partnerModel } = createLogistics();
    partnerModel.findOne.mockResolvedValue({ status: DeliveryPartnerStatus.SUBMITTED });
    await expect(service.setOnlineStatus('u-dp-1', true)).rejects.toThrow(ForbiddenException);
  });

  it('blocks marking delivery DELIVERED directly without OTP endpoint', async () => {
    const { service } = createLogistics();
    const dpUser: RequestUserContext = {
      userId: 'u-dp-1',
      email: 'dp@shopixo.com.np',
      role: UserRole.DELIVERY_PARTNER,
      permissions: [],
    };
    await expect(
      service.transitionDeliveryStatus(dpUser, 'del-1', DeliveryStatus.DELIVERED),
    ).rejects.toThrow(BadRequestException);
  });

  it('validates customer OTP before marking delivery DELIVERED', async () => {
    const { service, partnerModel, jobModel } = createLogistics();
    const otpHash = CryptoSecurityUtil.hmacHash('sub-1:654321', 'test-otp-hmac-secret-123456');
    partnerModel.findOne.mockResolvedValue({ id: 'dp-1' });
    jobModel.findById.mockResolvedValue({
      id: 'del-1',
      orderId: 'ord-1',
      suborderId: 'sub-1',
      vendorId: 'v-1',
      assignedPartnerId: 'dp-1',
      distanceKm: 4.2,
      codAmountToCollect: '500.00',
      status: DeliveryStatus.REACHED_CUSTOMER,
      deliveryOtpHash: otpHash,
      statusHistory: [],
      save: jest.fn(),
    });

    const dpUser: RequestUserContext = {
      userId: 'u-dp-1',
      email: 'dp@shopixo.com.np',
      role: UserRole.DELIVERY_PARTNER,
      permissions: [],
    };

    await expect(service.completeWithOtp(dpUser, 'del-1', { otp: '000000' })).rejects.toThrow(
      BadRequestException,
    );

    const completed = await service.completeWithOtp(dpUser, 'del-1', { otp: '654321' });
    expect(completed.status).toBe(DeliveryStatus.DELIVERED);
  });
});
