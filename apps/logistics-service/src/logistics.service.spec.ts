import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CryptoSecurityUtil } from '@app/authentication';
import { DeliveryPartnerStatus, DeliveryStatus, RequestUserContext, UserRole } from '@app/common';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import { LogisticsService } from './logistics.service';

describe('LogisticsService (Partner Approval, Dispatch & OTP Completion)', () => {
  const createLogistics = () => {
    const partnerModel = { findOne: jest.fn(), updateOne: jest.fn(), findByIdAndUpdate: jest.fn() };
    const jobModel = { findById: jest.fn(), findOne: jest.fn() };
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
    return { service, partnerModel, jobModel, rabbitmq };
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

  it('generates pickup OTP on REACHED_PICKUP and blocks partner self-pickup before Seller OTP verification', async () => {
    const { service, partnerModel, jobModel } = createLogistics();
    partnerModel.findOne.mockResolvedValue({ id: 'dp-1', userId: 'u-dp-1' });
    const mockJob: Record<string, unknown> = {
      id: 'del-pickup-1',
      orderId: 'ord-1',
      suborderId: 'sub-pickup-1',
      vendorId: 'v-1',
      jobType: 'FORWARD',
      assignedPartnerId: 'dp-1',
      status: DeliveryStatus.ASSIGNED,
      pickupOtpHash: null,
      pickupOtpCode: null,
      pickupOtpVerifiedBySeller: false,
      statusHistory: [],
      save: jest.fn().mockResolvedValue(true),
    };
    jobModel.findById.mockResolvedValue(mockJob);

    const dpUser: RequestUserContext = {
      userId: 'u-dp-1',
      email: 'dp@shopixo.com.np',
      role: UserRole.DELIVERY_PARTNER,
      permissions: [],
    };

    const reached = await service.transitionDeliveryStatus(
      dpUser,
      'del-pickup-1',
      DeliveryStatus.REACHED_PICKUP,
    );
    expect(reached.status).toBe(DeliveryStatus.REACHED_PICKUP);
    expect(reached.pickupOtpCode).toMatch(/^\d{6}$/);
    expect(reached.pickupOtpHash).toBeTruthy();

    await expect(
      service.transitionDeliveryStatus(dpUser, 'del-pickup-1', DeliveryStatus.PICKED_UP),
    ).rejects.toThrow(BadRequestException);
  });

  it('verifies Seller 6-digit Pickup OTP, moves job OUT_FOR_DELIVERY, and scrubs plain OTP', async () => {
    const { service, partnerModel, jobModel, rabbitmq } = createLogistics();
    const secret = 'test-otp-hmac-secret-123456';
    const pickupHash = CryptoSecurityUtil.hmacHash('pickup:sub-99:731942', secret);
    const mockJob: Record<string, unknown> = {
      id: 'del-99',
      orderId: 'ord-99',
      suborderId: 'sub-99',
      vendorId: 'vendor-99',
      jobType: 'FORWARD',
      assignedPartnerId: 'dp-99',
      status: DeliveryStatus.REACHED_PICKUP,
      arrivedAtPickupAt: new Date(Date.now() - 60_000),
      pickupOtpHash: pickupHash,
      pickupOtpCode: '731942',
      pickupOtpVerifiedBySeller: false,
      statusHistory: [],
      save: jest.fn().mockResolvedValue(true),
    };
    jobModel.findOne.mockResolvedValue(mockJob);
    partnerModel.findByIdAndUpdate.mockResolvedValue({ id: 'dp-99', userId: 'u-dp-99' });

    const sellerUser: RequestUserContext = {
      userId: 'u-seller-99',
      vendorId: 'vendor-99',
      email: 'seller@shopixo.com.np',
      role: UserRole.VENDOR,
      permissions: [],
    };

    await expect(
      service.verifySellerPickupOtp(sellerUser, 'sub-99', { otp: '000000' }),
    ).rejects.toThrow(BadRequestException);

    const verified = await service.verifySellerPickupOtp(sellerUser, 'sub-99', { otp: '731942' });
    expect(verified.verified).toBe(true);
    expect(verified.status).toBe(DeliveryStatus.OUT_FOR_DELIVERY);
    expect(mockJob.status).toBe(DeliveryStatus.OUT_FOR_DELIVERY);
    expect(mockJob.pickupOtpVerifiedBySeller).toBe(true);
    expect(mockJob.pickupOtpCode).toBeNull();
    expect(rabbitmq.publish).toHaveBeenCalledTimes(2);
  });
});
