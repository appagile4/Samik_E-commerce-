import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeliveryPartnerStatus,
  DeliveryRejectionCategory,
  DeliveryStatus,
  UserRole,
} from '@app/common';
import { RabbitmqService } from '@app/rabbitmq';
import { LogisticsService } from './logistics.service';
import { PartnerPortalService } from './partner-portal.service';

describe('PartnerPortalService (7-Step Onboarding, Masking, Reverse Pickups)', () => {
  it('masks sensitive government ID & bank account numbers in application responses', async () => {
    let savedDoc: Record<string, unknown> = {};
    const AppModelMock = jest.fn().mockImplementation((init: Record<string, unknown>) => {
      savedDoc = {
        ...init,
        currentStep: 1,
        documents: [],
        acceptedPolicies: [],
        save: jest.fn().mockImplementation(async () => savedDoc),
      };
      return savedDoc;
    }) as unknown as {
      findOne: jest.Mock;
      new (init: Record<string, unknown>): Record<string, unknown>;
    };
    AppModelMock.findOne = jest.fn().mockResolvedValue(null);

    const svc = new PartnerPortalService(
      {} as never,
      AppModelMock as never,
      {} as never,
      {} as LogisticsService,
      { publish: jest.fn() } as unknown as RabbitmqService,
      { get: jest.fn(), getOrThrow: jest.fn() } as unknown as ConfigService,
    );

    const res = (await svc.saveApplicationStep(
      { userId: 'u-dp-1', email: 'rider@shopixo.com', role: 'CUSTOMER', permissions: [] } as never,
      {
        step: 5,
        identityInfo: { idType: 'CITIZENSHIP', idNumber: '27-01-75-12345' },
        bankInfo: {
          accountHolderName: 'Bikash',
          bankName: 'Nabil Bank',
          accountNumber: '01234567899876',
          ifscCode: 'NABILNPK',
        },
        submit: false,
      },
    )) as {
      identityInfoEncrypted: Record<string, string>;
      bankInfoEncrypted: Record<string, string>;
    };

    expect(res.identityInfoEncrypted.maskedIdNumber).toBe('**********2345');
    expect(res.bankInfoEncrypted.maskedAccountNumber).toBe('**********9876');
    expect(res.bankInfoEncrypted.maskedAccountNumber).not.toContain('0123456789');
  });

  it('prevents non-assigned delivery partner from marking pickup with proof', async () => {
    const partnerModel = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'dp-other', status: DeliveryPartnerStatus.ACTIVE }),
    };
    const jobModel = {
      findById: jest.fn().mockResolvedValue({
        id: 'job-1',
        assignedPartnerId: 'dp-real',
        status: DeliveryStatus.ASSIGNED,
      }),
    };

    const svc = new PartnerPortalService(
      partnerModel as never,
      {} as never,
      jobModel as never,
      {} as LogisticsService,
      { publish: jest.fn() } as unknown as RabbitmqService,
      { get: jest.fn(), getOrThrow: jest.fn() } as unknown as ConfigService,
    );

    await expect(
      svc.recordPickupWithProof(
        {
          userId: 'u-other',
          email: 'other@rider.com',
          role: 'DELIVERY_PARTNER',
          permissions: [],
        } as never,
        'job-1',
        { barcodeScanned: 'BAR-1' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  const adminUser = {
    userId: 'admin-1',
    email: 'admin@shopixo.com.np',
    role: UserRole.SUPER_ADMIN,
    permissions: [],
  };

  it('rejects rider rejection attempt when reason is empty or missing', async () => {
    const svc = new PartnerPortalService(
      {} as never,
      {} as never,
      {} as never,
      {} as LogisticsService,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );

    await expect(
      svc.rejectDeliveryPartner(adminUser, 'dp-1', {
        rejectionCategory: DeliveryRejectionCategory.DOCUMENT_VERIFICATION_FAILED,
        reason: 'no',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks duplicate rejection and blocks rejection when rider has active deliveries', async () => {
    const partnerModel = {
      findOne: jest.fn().mockResolvedValue({
        id: 'dp-1',
        userId: 'u-dp-1',
        status: DeliveryPartnerStatus.REJECTED,
      }),
    };
    const svcDup = new PartnerPortalService(
      partnerModel as never,
      { findOne: jest.fn().mockResolvedValue(null) } as never,
      { countDocuments: jest.fn().mockResolvedValue(0) } as never,
      {} as LogisticsService,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );

    await expect(
      svcDup.rejectDeliveryPartner(adminUser, 'u-dp-1', {
        rejectionCategory: DeliveryRejectionCategory.IDENTITY_VERIFICATION_FAILED,
        reason: 'Mismatch on national ID',
      }),
    ).rejects.toThrow(ConflictException);

    const activePartnerModel = {
      findOne: jest.fn().mockResolvedValue({
        id: 'dp-2',
        userId: 'u-dp-2',
        status: DeliveryPartnerStatus.ACTIVE,
        activeDeliveriesCount: 1,
      }),
    };
    const svcActive = new PartnerPortalService(
      activePartnerModel as never,
      { findOne: jest.fn().mockResolvedValue(null) } as never,
      { countDocuments: jest.fn().mockResolvedValue(1) } as never,
      {} as LogisticsService,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );

    await expect(
      svcActive.rejectDeliveryPartner(adminUser, 'u-dp-2', {
        rejectionCategory: DeliveryRejectionCategory.ELIGIBILITY_CRITERIA_NOT_MET,
        reason: 'Active delivery blocker test',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('lets a rejected rider go on duty again after approval', async () => {
    const partner = {
      id: 'dp-3',
      userId: 'u-dp-3',
      status: DeliveryPartnerStatus.REJECTED,
      dutyStatus: 'SUSPENDED',
      save: jest.fn(),
    };
    const svc = new PartnerPortalService(
      { findOne: jest.fn().mockResolvedValue(partner) } as never,
      { findOne: jest.fn().mockResolvedValue(null) } as never,
      {} as never,
      {} as LogisticsService,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );
    await svc.adminReviewPartnerOrApplication(adminUser, 'u-dp-3', {
      status: DeliveryPartnerStatus.APPROVED,
    });
    expect(partner.dutyStatus).toBe('OFFLINE');
    expect(partner.save).toHaveBeenCalled();
  });
});
