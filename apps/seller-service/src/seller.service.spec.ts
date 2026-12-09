import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CloudinaryService } from '@app/cloudinary';
import { VendorApplicationStatus } from '@app/common';
import { RabbitmqService } from '@app/rabbitmq';
import { SellerService } from './seller.service';

describe('SellerService (7-Step Onboarding & Pre-Approval Dashboard Gate)', () => {
  const createSeller = () => {
    const applicationModel = { findOne: jest.fn() };
    const vendorModel = { findOne: jest.fn() };
    const storeModel = {};
    const configService = { getOrThrow: jest.fn(() => 'key') } as unknown as ConfigService;
    const cloudinary = {} as CloudinaryService;
    const rabbitmq = { publish: jest.fn() } as unknown as RabbitmqService;

    const service = new SellerService(
      applicationModel as never,
      vendorModel as never,
      storeModel as never,
      configService,
      cloudinary,
      rabbitmq,
    );
    return { service, applicationModel, vendorModel };
  };

  it('blocks operational vendor dashboard access until Superadmin approves', async () => {
    const { service, vendorModel } = createSeller();
    vendorModel.findOne.mockResolvedValue({
      isApproved: false,
      isActive: true,
      isSuspended: false,
    });
    await expect(service.ensureVendorApproved('u-v1')).rejects.toThrow(ForbiddenException);

    vendorModel.findOne.mockResolvedValue({ isApproved: true, isActive: true, isSuspended: false });
    await expect(service.ensureVendorApproved('u-v1')).resolves.toBeDefined();
  });

  it('requires SPECIAL_CATEGORY_LICENSE before submitting pharmacy vendor application', async () => {
    const { service, applicationModel } = createSeller();
    applicationModel.findOne.mockResolvedValue({
      applicationId: 'VND-APP-1',
      status: VendorApplicationStatus.DRAFT,
      selectedCategories: ['pharmacy'],
      ownerInfo: { ownerFullName: 'Ram' },
      businessInfo: { businessName: 'Ram Pharma' },
      shopLocationInfo: { shopName: 'Ram Pharma KTM' },
      bankingInfoEncrypted: { maskedAccountNumber: '****1234' },
      documents: [{ docType: 'PAN_CERTIFICATE' }],
    });

    await expect(service.submitStep7Application('u-v2')).rejects.toThrow(BadRequestException);
  });
});
