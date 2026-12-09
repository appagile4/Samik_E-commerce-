import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeliveryPartnerStatus, DeliveryStatus } from '@app/common';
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
});
