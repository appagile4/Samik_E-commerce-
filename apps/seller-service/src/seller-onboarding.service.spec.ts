import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import {
  Permission,
  SellerBusinessType,
  SellerDocumentStatus,
  SellerDocumentType,
  SellerOnboardingStatus,
  UserRole,
} from '@app/common';
import { SellerOnboardingService } from './seller-onboarding.service';

describe('SellerOnboardingService (12-Step Seller Hub Workflow & Security)', () => {
  const buildService = (opts?: { emailVerified?: boolean; mobileVerified?: boolean }) => {
    const emailVerified = opts?.emailVerified ?? true;
    const mobileVerified = opts?.mobileVerified ?? true;

    const accountDoc: Record<string, unknown> = {
      id: 'seller-1',
      _id: 'seller-1',
      ownerUserId: 'user-1',
      sellerCode: 'SEL-UNIT-001',
      email: 'seller@shopixo.com',
      mobile: '+9779801112233',
      fullName: 'Prakash Oli',
      status:
        emailVerified && mobileVerified
          ? SellerOnboardingStatus.PENDING_BUSINESS_DETAILS
          : SellerOnboardingStatus.PENDING_VERIFICATION,
      currentStep: emailVerified && mobileVerified ? 4 : 2,
      completionPercentage: emailVerified && mobileVerified ? 25 : 8,
      approvedVendorId: null,
      approvedStoreId: null,
      rejectionReason: null,
      adminRequestMessage: null,
      reviewedBy: null,
      registrationHistory: [],
      save: jest.fn(async () => accountDoc),
      toObject: () => ({ ...accountDoc }),
    };

    let savedBank: Record<string, unknown> | null = null;
    let savedBusiness: Record<string, unknown> | null = null;
    let savedBizAddr: Record<string, unknown> | null = null;
    let savedWarehouse: Record<string, unknown> | null = null;
    let savedStore: Record<string, unknown> | null = null;
    let savedProduct: Record<string, unknown> | null = null;
    let savedAgreement: Record<string, unknown> | null = null;
    const savedDocs: Array<Record<string, unknown>> = [];
    const auditLogs: Array<Record<string, unknown>> = [];

    const verificationDoc = {
      sellerId: 'seller-1',
      emailVerified,
      mobileVerified,
      panVerified: false,
      gstVerified: false,
      bankVerified: false,
      documentsVerified: false,
    };

    const wrapQuery = <T>(val: T) => {
      const obj = {
        lean: async () => val,
        select: () => ({ lean: async () => val }),
        sort: () => ({ lean: async () => val, limit: () => ({ lean: async () => val }) }),
      };
      return Object.assign(Promise.resolve(val), obj);
    };

    const accountModel = {
      findOne: jest.fn(async () => accountDoc),
      findById: jest.fn(() => wrapQuery(accountDoc)),
    };
    const profileModel = {
      findOne: jest.fn(() => wrapQuery({ sellerId: 'seller-1', emailVerified, mobileVerified })),
      findOneAndUpdate: jest.fn(async () => ({})),
    };
    const businessModel = {
      findOne: jest.fn((q: Record<string, unknown>) => {
        if (q.panNumber === 'EXISTINGPAN1') {
          return wrapQuery({ sellerId: 'other-seller', panNumber: 'EXISTINGPAN1' });
        }
        if (q.panNumber) return wrapQuery(null);
        return wrapQuery(savedBusiness);
      }),
      findOneAndUpdate: jest.fn(async (_q: unknown, upd: { $set: Record<string, unknown> }) => {
        savedBusiness = upd.$set;
        return savedBusiness;
      }),
    };
    const docModel = {
      find: jest.fn(() => wrapQuery(savedDocs)),
      countDocuments: jest.fn(async () => savedDocs.length),
      findById: jest.fn((id: string) => wrapQuery(savedDocs.find((d) => d._id === id) ?? null)),
      findOne: jest.fn(async (q: Record<string, unknown>) => {
        const doc = savedDocs.find((d) => d._id === q._id && d.sellerId === q.sellerId);
        return doc ? { ...doc, save: jest.fn(async () => doc) } : null;
      }),
      findOneAndUpdate: jest.fn(
        async (q: Record<string, unknown>, upd: { $set: Record<string, unknown> }) => {
          const existingIdx = savedDocs.findIndex(
            (d) => d.sellerId === q.sellerId && d.docType === q.docType,
          );
          const rec = { _id: `doc-${savedDocs.length + 1}`, ...upd.$set };
          if (existingIdx >= 0) savedDocs[existingIdx] = rec;
          else savedDocs.push(rec);
          return rec;
        },
      ),
      updateMany: jest.fn(async () => ({})),
    };
    const businessAddressModel = {
      findOne: jest.fn(() => wrapQuery(savedBizAddr)),
      findOneAndUpdate: jest.fn(async (_q: unknown, upd: { $set: Record<string, unknown> }) => {
        savedBizAddr = upd.$set;
        return savedBizAddr;
      }),
    };
    const warehouseModel = {
      find: jest.fn(() => wrapQuery(savedWarehouse ? [savedWarehouse] : [])),
      findOne: jest.fn(() => wrapQuery(savedWarehouse)),
      countDocuments: jest.fn(async () => (savedWarehouse ? 1 : 0)),
      findOneAndUpdate: jest.fn(async (_q: unknown, upd: { $set: Record<string, unknown> }) => {
        savedWarehouse = upd.$set;
        return savedWarehouse;
      }),
    };
    const bankModel = {
      findOne: jest.fn(() =>
        wrapQuery(
          savedBank
            ? {
                accountHolderName: savedBank.accountHolderName,
                bankName: savedBank.bankName,
                maskedAccountNumber: savedBank.maskedAccountNumber,
                ifscCode: savedBank.ifscCode,
                branchName: savedBank.branchName,
                accountType: savedBank.accountType,
                verificationStatus: savedBank.verificationStatus,
              }
            : null,
        ),
      ),
      findOneAndUpdate: jest.fn(async (_q: unknown, upd: { $set: Record<string, unknown> }) => {
        savedBank = upd.$set;
        return savedBank;
      }),
    };
    const storeProfileModel = {
      findOne: jest.fn((q: Record<string, unknown>) => {
        if (q.storeName) return wrapQuery(null);
        return wrapQuery(savedStore);
      }),
      findOneAndUpdate: jest.fn(async (_q: unknown, upd: { $set: Record<string, unknown> }) => {
        savedStore = upd.$set;
        return savedStore;
      }),
    };
    const productInfoModel = {
      findOne: jest.fn(() => wrapQuery(savedProduct)),
      findOneAndUpdate: jest.fn(async (_q: unknown, upd: { $set: Record<string, unknown> }) => {
        savedProduct = upd.$set;
        return savedProduct;
      }),
    };
    const agreementModel = {
      findOne: jest.fn(() => wrapQuery(savedAgreement)),
      create: jest.fn(async (doc: Record<string, unknown>) => {
        savedAgreement = doc;
        return doc;
      }),
    };
    const verificationModel = {
      findOne: jest.fn(() => wrapQuery(verificationDoc)),
      findOneAndUpdate: jest.fn(async (_q: unknown, upd: { $set: Record<string, unknown> }) => {
        Object.assign(verificationDoc, upd.$set);
        return verificationDoc;
      }),
    };
    const auditModel = {
      find: jest.fn(() => wrapQuery(auditLogs)),
      create: jest.fn(async (doc: Record<string, unknown>) => {
        const entry = {
          _id: `audit-${auditLogs.length + 1}`,
          createdAt: new Date().toISOString(),
          ...doc,
        };
        auditLogs.push(entry);
        return entry;
      }),
    };
    const vendorModel = {
      findOneAndUpdate: jest.fn(async () => ({ id: 'vendor-99', businessName: 'Oli Mart' })),
      findByIdAndUpdate: jest.fn(async () => ({})),
    };
    const storeModel = {
      findOneAndUpdate: jest.fn(async () => ({ id: 'store-99', shopName: 'Oli Mart' })),
      updateMany: jest.fn(async () => ({})),
    };

    const configService = {
      get: jest.fn((_k: string, def?: unknown) => def),
      getOrThrow: jest.fn((k: string) => {
        if (k === 'ENCRYPTION_KEY') return 'unit-test-aes-256-gcm-secret-key';
        return 'test-secret';
      }),
    };
    const rabbitmq = { publish: jest.fn(async () => true) };
    const cloudinary = {
      validateUploadRequest: jest.fn(),
      createSignedUploadParams: jest.fn(() => ({ folder: 'shopixo/kyc-documents' })),
      createSignedPrivateDownloadUrl: jest.fn((pubId: string) => `https://signed.example/${pubId}`),
    };

    const service = new SellerOnboardingService(
      accountModel as never,
      profileModel as never,
      businessModel as never,
      docModel as never,
      businessAddressModel as never,
      warehouseModel as never,
      bankModel as never,
      storeProfileModel as never,
      productInfoModel as never,
      agreementModel as never,
      verificationModel as never,
      auditModel as never,
      vendorModel as never,
      storeModel as never,
      configService as never,
      rabbitmq as never,
      cloudinary as never,
    );

    const sellerUser = {
      userId: 'user-1',
      email: 'seller@shopixo.com',
      role: UserRole.VENDOR,
      permissions: [],
    };
    const adminUser = {
      userId: 'admin-1',
      email: 'admin@shopixo.com',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    };

    return {
      service,
      sellerUser,
      adminUser,
      getSavedBank: () => savedBank,
      getSavedWarehouse: () => savedWarehouse,
      accountDoc,
      auditLogs,
    };
  };

  it('blocks business details save until BOTH emailVerified and mobileVerified are true', async () => {
    const { service, sellerUser } = buildService({ emailVerified: true, mobileVerified: false });
    await expect(
      service.saveBusinessDetails(sellerUser, {
        businessType: SellerBusinessType.PRIVATE_LIMITED,
        legalBusinessName: 'Oli Mart Pvt Ltd',
        displayName: 'Oli Mart',
        ownerFullName: 'Prakash Oli',
        panNumber: '601234567',
        businessRegistrationNumber: 'REG-1',
        businessEmail: 'biz@olimart.com',
        businessPhone: '+9779801112233',
        establishmentDate: '2022-01-01',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents duplicate PAN, copies business address to pickup warehouse, encrypts & masks bank account, and approves seller cleanly', async () => {
    const {
      service,
      sellerUser,
      adminUser,
      getSavedBank,
      getSavedWarehouse,
      accountDoc,
      auditLogs,
    } = buildService({ emailVerified: true, mobileVerified: true });

    await expect(
      service.saveBusinessDetails(sellerUser, {
        businessType: SellerBusinessType.PRIVATE_LIMITED,
        legalBusinessName: 'Oli Mart Pvt Ltd',
        displayName: 'Oli Mart',
        ownerFullName: 'Prakash Oli',
        panNumber: 'EXISTINGPAN1',
        businessRegistrationNumber: 'REG-1',
        businessEmail: 'biz@olimart.com',
        businessPhone: '+9779801112233',
        establishmentDate: '2022-01-01',
      }),
    ).rejects.toThrow(ConflictException);

    await service.saveBusinessDetails(sellerUser, {
      businessType: SellerBusinessType.PRIVATE_LIMITED,
      legalBusinessName: 'Oli Mart Pvt Ltd',
      displayName: 'Oli Mart',
      ownerFullName: 'Prakash Oli',
      panNumber: 'ABCDE1234F',
      gstin: '27ABCDE1234F1Z5',
      businessRegistrationNumber: 'REG-1',
      businessEmail: 'biz@olimart.com',
      businessPhone: '+9779801112233',
      establishmentDate: '2022-01-01',
    });

    await service.uploadDocument(sellerUser, {
      docType: SellerDocumentType.PAN_CARD,
      cloudinaryPublicId: 'shopixo/kyc-documents/pan-1',
      originalFileName: 'pan.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 102400,
    });
    await service.uploadDocument(sellerUser, {
      docType: SellerDocumentType.ADDRESS_PROOF,
      cloudinaryPublicId: 'shopixo/kyc-documents/addr-1',
      originalFileName: 'addr.png',
      mimeType: 'image/png',
      sizeBytes: 102400,
    });
    await service.uploadDocument(sellerUser, {
      docType: SellerDocumentType.CANCELLED_CHEQUE,
      cloudinaryPublicId: 'shopixo/kyc-documents/cheque-1',
      originalFileName: 'cheque.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 102400,
    });

    await service.saveBusinessAddress(sellerUser, {
      addressLine1: 'New Road 10',
      country: 'Nepal',
      state: 'Bagmati',
      district: 'Kathmandu',
      city: 'Kathmandu',
      pinCode: '44600',
    });

    await service.savePickupAddress(sellerUser, {
      sameAsBusinessAddress: true,
      warehouseName: 'Central Hub',
      contactPerson: 'Prakash Oli',
      mobileNumber: '+9779801112233',
      warehouseType: 'RETAIL_STORE',
    });
    expect(getSavedWarehouse()?.city).toBe('Kathmandu');
    expect(getSavedWarehouse()?.pinCode).toBe('44600');

    const profileAfterBank = await service.saveBankDetails(sellerUser, {
      accountHolderName: 'Oli Mart Pvt Ltd',
      bankName: 'HDFC Bank',
      accountNumber: '12345678901234',
      confirmAccountNumber: '12345678901234',
      ifscCode: 'HDFC0001234',
      branchName: 'Main Branch',
      accountType: 'CURRENT',
    });
    expect(getSavedBank()?.encryptedAccountNumber).not.toContain('12345678901234');
    expect(profileAfterBank.bankDetails?.maskedAccountNumber).toBe('**********1234');
    expect(
      (profileAfterBank.bankDetails as unknown as Record<string, unknown>).encryptedAccountNumber,
    ).toBeUndefined();

    await service.saveStoreProfile(sellerUser, {
      storeName: 'Oli Tech Mart',
      storeDescription: 'Authentic electronics and home essentials delivered fast.',
      contactEmail: 'support@olimart.com',
      contactPhone: '+9779801112233',
      customerSupportNumber: '+9779801112233',
      returnAddress: 'New Road 10, Kathmandu 44600',
      returnPolicy: '7-day unopened replacement policy for defective orders.',
    });

    await service.saveProductInfo(sellerUser, {
      primaryCategory: 'Electronics',
      brandName: 'ShopixoTech',
      manufacturer: 'Global Tech Mfg',
      brandOwnership: 'AUTHORIZED_RESELLER',
      expectedProductCount: 50,
      productOrigin: 'India',
    });

    // Reject incomplete agreements
    await expect(
      service.acceptAgreement(
        sellerUser,
        {
          sellerTermsAndConditions: true,
          privacyPolicy: true,
          commissionAndMarketplaceFees: true,
          returnAndRefundPolicy: true,
          productAuthenticityDeclaration: true,
          taxComplianceDeclaration: true,
          prohibitedProductsPolicy: false,
        },
        '127.0.0.1',
      ),
    ).rejects.toThrow(BadRequestException);

    await service.acceptAgreement(
      sellerUser,
      {
        sellerTermsAndConditions: true,
        privacyPolicy: true,
        commissionAndMarketplaceFees: true,
        returnAndRefundPolicy: true,
        productAuthenticityDeclaration: true,
        taxComplianceDeclaration: true,
        prohibitedProductsPolicy: true,
      },
      '127.0.0.1',
    );

    const submitted = await service.submitOnboarding(sellerUser);
    expect(submitted.account.status).toBe(SellerOnboardingStatus.PENDING_ADMIN_APPROVAL);
    expect(submitted.completionPercentage).toBe(100);

    const approved = await service.adminApproveSeller(adminUser, accountDoc.id as string, {
      notes: 'Verified PAN & Bank cleanly',
    });
    expect(approved.account.status).toBe(SellerOnboardingStatus.APPROVED);
    expect(approved.account.approvedVendorId).toBe('vendor-99');
    expect(approved.account.approvedStoreId).toBe('store-99');
    expect(auditLogs.some((a) => a.action === 'ADMIN_SELLER_APPROVED')).toBe(true);
    expect(SellerDocumentStatus.VERIFIED).toBe('VERIFIED');
  });
});
