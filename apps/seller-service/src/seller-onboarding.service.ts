import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import { CloudinaryService } from '@app/cloudinary';
import {
  Permission,
  RequestUserContext,
  SELLER_AGREEMENT_VERSION,
  SellerDocumentStatus,
  SellerDocumentType,
  SellerOnboardingStatus,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { normalizePhoneNumber } from '@app/validation';
import {
  AdminReviewSellerDocDto,
  AdminSellerActionDto,
  SellerAgreementDto,
  SellerBankDetailsDto,
  SellerBusinessAddressDto,
  SellerBusinessDetailsDto,
  SellerDocumentUploadDto,
  SellerPickupAddressDto,
  SellerProductInfoDto,
  SellerStoreProfileDto,
} from './dto/seller-onboarding.dto';
import { Store, StoreDocument, Vendor, VendorDocument } from './schemas/seller.schemas';
import {
  BusinessAddressRecord,
  BusinessAddressRecordDocument,
  BusinessDetailsRecord,
  BusinessDetailsRecordDocument,
  SellerAccount,
  SellerAccountDocument,
  SellerAgreementRecord,
  SellerAgreementRecordDocument,
  SellerAuditLogRecord,
  SellerAuditLogRecordDocument,
  SellerBankRecord,
  SellerBankRecordDocument,
  SellerDocumentRecord,
  SellerDocumentRecordDocument,
  SellerProductInfoRecord,
  SellerProductInfoRecordDocument,
  SellerProfileRecord,
  SellerProfileRecordDocument,
  SellerStoreProfileRecord,
  SellerStoreProfileRecordDocument,
  SellerVerificationRecord,
  SellerVerificationRecordDocument,
  WarehouseAddressRecord,
  WarehouseAddressRecordDocument,
} from './schemas/seller-onboarding.schemas';

export interface ForwardedAuthHeaders {
  authorization?: string;
  'x-internal-user-context'?: string;
  'x-internal-signature'?: string;
}

interface IdentitySellerStateResponse {
  userId: string;
  fullName: string;
  email: string;
  mobile: string;
  emailVerified: boolean;
  mobileVerified: boolean;
  role: string;
  vendorId?: string | null;
  sellerOnboardingStatus?: string;
}

export interface SellerBundleResult {
  account: Record<string, unknown> & {
    status: SellerOnboardingStatus;
    approvedVendorId?: string | null;
    approvedStoreId?: string | null;
  };
  profile: unknown;
  verification: unknown;
  businessDetails: unknown;
  documents: unknown[];
  businessAddress: unknown;
  warehouses: unknown[];
  bankDetails: (Record<string, unknown> & { maskedAccountNumber?: string }) | null;
  storeProfile: unknown;
  productInfo: unknown;
  agreement: unknown;
  auditLogs: unknown[];
  completedSteps: Record<string, boolean>;
  completionPercentage: number;
}

const SENSITIVE_BANK_OMIT = '-encryptedAccountNumber';

@Injectable()
export class SellerOnboardingService {
  private readonly logger = new Logger(SellerOnboardingService.name);

  constructor(
    @InjectModel(SellerAccount.name)
    private readonly accountModel: Model<SellerAccountDocument>,
    @InjectModel(SellerProfileRecord.name)
    private readonly profileModel: Model<SellerProfileRecordDocument>,
    @InjectModel(BusinessDetailsRecord.name)
    private readonly businessModel: Model<BusinessDetailsRecordDocument>,
    @InjectModel(SellerDocumentRecord.name)
    private readonly docModel: Model<SellerDocumentRecordDocument>,
    @InjectModel(BusinessAddressRecord.name)
    private readonly businessAddressModel: Model<BusinessAddressRecordDocument>,
    @InjectModel(WarehouseAddressRecord.name)
    private readonly warehouseModel: Model<WarehouseAddressRecordDocument>,
    @InjectModel(SellerBankRecord.name)
    private readonly bankModel: Model<SellerBankRecordDocument>,
    @InjectModel(SellerStoreProfileRecord.name)
    private readonly storeProfileModel: Model<SellerStoreProfileRecordDocument>,
    @InjectModel(SellerProductInfoRecord.name)
    private readonly productInfoModel: Model<SellerProductInfoRecordDocument>,
    @InjectModel(SellerAgreementRecord.name)
    private readonly agreementModel: Model<SellerAgreementRecordDocument>,
    @InjectModel(SellerVerificationRecord.name)
    private readonly verificationModel: Model<SellerVerificationRecordDocument>,
    @InjectModel(SellerAuditLogRecord.name)
    private readonly auditModel: Model<SellerAuditLogRecordDocument>,
    @InjectModel(Vendor.name)
    private readonly vendorModel: Model<VendorDocument>,
    @InjectModel(Store.name)
    private readonly storeModel: Model<StoreDocument>,
    private readonly configService: ConfigService,
    private readonly rabbitmq: RabbitmqService,
    private readonly cloudinary: CloudinaryService,
    @Optional() private readonly jwtService?: JwtService,
  ) {}

  async getOnboardingStatus(user: RequestUserContext, authHeaders?: ForwardedAuthHeaders) {
    const account = await this.ensureSellerAccount(user, authHeaders);
    return this.buildSellerBundle(account, false);
  }

  async getSellerProfile(user: RequestUserContext, authHeaders?: ForwardedAuthHeaders) {
    const account = await this.ensureSellerAccount(user, authHeaders);
    return this.buildSellerBundle(account, false);
  }

  createSignedDocumentUploadParams() {
    try {
      return {
        configured: true,
        ...this.cloudinary.createSignedUploadParams('seller-kyc', 'PRIVATE_KYC'),
      };
    } catch {
      return {
        configured: false,
        cloudName: '',
        apiKey: '',
        timestamp: Math.floor(Date.now() / 1000),
        signature: '',
        folder: 'shopixo/kyc-documents/seller-kyc',
        type: 'authenticated' as const,
        allowedFormats: ['jpg', 'jpeg', 'png', 'pdf', 'webp'],
        maxFileSizeBytes: 10 * 1024 * 1024,
      };
    }
  }

  async saveBusinessDetails(
    user: RequestUserContext,
    dto: SellerBusinessDetailsDto,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    const account = await this.ensureVerifiedSeller(user, authHeaders);
    const panNumber = dto.panNumber.trim().toUpperCase();
    const gstin = dto.gstin ? dto.gstin.trim().toUpperCase() : null;
    const businessEmail = dto.businessEmail.trim().toLowerCase();
    const businessPhone = normalizePhoneNumber(dto.businessPhone);

    const existingPan = await this.businessModel
      .findOne({ panNumber, sellerId: { $ne: account.id } })
      .lean();
    if (existingPan) {
      throw new ConflictException({
        message: 'PAN number is already registered with another seller',
        errorCode: 'DUPLICATE_PAN',
      });
    }

    if (gstin) {
      const existingGstin = await this.businessModel
        .findOne({ gstin, sellerId: { $ne: account.id } })
        .lean();
      if (existingGstin) {
        throw new ConflictException({
          message: 'GSTIN / VAT number is already registered with another seller',
          errorCode: 'DUPLICATE_GSTIN',
        });
      }
    }

    await this.businessModel.findOneAndUpdate(
      { sellerId: account.id },
      {
        $set: {
          sellerId: account.id,
          businessType: dto.businessType,
          legalBusinessName: dto.legalBusinessName.trim(),
          displayName: dto.displayName.trim(),
          ownerFullName: dto.ownerFullName.trim(),
          panNumber,
          gstin,
          businessRegistrationNumber: dto.businessRegistrationNumber.trim(),
          businessEmail,
          businessPhone,
          establishmentDate: dto.establishmentDate.trim(),
          businessWebsite: dto.businessWebsite?.trim() || null,
        },
      },
      { upsert: true, new: true },
    );

    const nextStatus =
      account.status === SellerOnboardingStatus.PENDING_VERIFICATION ||
      account.status === SellerOnboardingStatus.PENDING_BUSINESS_DETAILS ||
      account.status === SellerOnboardingStatus.REJECTED
        ? SellerOnboardingStatus.PENDING_DOCUMENTS
        : account.status;

    await this.advanceProgress(account, 5, nextStatus, user.userId, 'Business details saved');
    await this.recordAudit(
      account.id,
      user,
      'STEP_4_BUSINESS_DETAILS_SAVED',
      account.status,
      nextStatus,
      {
        businessType: dto.businessType,
        panNumber,
        hasGstin: Boolean(gstin),
      },
    );

    return this.buildSellerBundle(account, false);
  }

  async uploadDocument(
    user: RequestUserContext,
    dto: SellerDocumentUploadDto,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    const account = await this.ensureVerifiedSeller(user, authHeaders);

    if (dto.cloudinaryPublicId.includes('..') || /^https?:\/\//i.test(dto.cloudinaryPublicId)) {
      throw new BadRequestException({
        message: 'Provide private Cloudinary publicId rather than a public URL',
        errorCode: 'INVALID_CLOUDINARY_PUBLIC_ID',
      });
    }

    this.cloudinary.validateUploadRequest(dto.mimeType, dto.sizeBytes, 'PRIVATE_KYC');

    if (dto.replacingDocId) {
      const existing = await this.docModel.findOne({
        _id: dto.replacingDocId,
        sellerId: account.id,
      });
      if (!existing) {
        throw new NotFoundException('Document targeted for replacement not found');
      }
      existing.cloudinaryPublicId = dto.cloudinaryPublicId.trim();
      existing.originalFileName = dto.originalFileName.trim();
      existing.mimeType = dto.mimeType;
      existing.sizeBytes = dto.sizeBytes;
      existing.status = SellerDocumentStatus.PENDING;
      existing.rejectionReason = null;
      existing.reviewedBy = null;
      existing.reviewedAt = null;
      await existing.save();
    } else {
      await this.docModel.findOneAndUpdate(
        { sellerId: account.id, docType: dto.docType },
        {
          $set: {
            sellerId: account.id,
            docType: dto.docType,
            cloudinaryPublicId: dto.cloudinaryPublicId.trim(),
            originalFileName: dto.originalFileName.trim(),
            mimeType: dto.mimeType,
            sizeBytes: dto.sizeBytes,
            status: SellerDocumentStatus.PENDING,
            rejectionReason: null,
            reviewedBy: null,
            reviewedAt: null,
          },
        },
        { upsert: true, new: true },
      );
    }

    const nextStatus =
      account.status === SellerOnboardingStatus.PENDING_DOCUMENTS ||
      account.status === SellerOnboardingStatus.REJECTED
        ? SellerOnboardingStatus.PENDING_BANK_VERIFICATION
        : account.status;

    await this.advanceProgress(
      account,
      6,
      nextStatus,
      user.userId,
      `Uploaded KYC document ${dto.docType}`,
    );
    await this.recordAudit(
      account.id,
      user,
      'STEP_5_DOCUMENT_UPLOADED',
      account.status,
      nextStatus,
      {
        docType: dto.docType,
        mimeType: dto.mimeType,
        sizeBytes: dto.sizeBytes,
      },
    );

    return this.buildSellerBundle(account, false);
  }

  async getSignedDocumentDownloadUrl(user: RequestUserContext, docId: string) {
    const doc = await this.docModel.findById(docId).lean();
    if (!doc) {
      throw new NotFoundException('Seller document not found');
    }

    const isAdmin =
      user.role === UserRole.SUPER_ADMIN ||
      user.role === UserRole.VENDOR_VERIFICATION_ADMIN ||
      user.permissions.includes(Permission.VENDORS_READ);

    if (!isAdmin) {
      const account = await this.accountModel.findById(doc.sellerId).lean();
      if (!account || account.ownerUserId !== user.userId) {
        throw new ForbiddenException({
          message: 'Private KYC document access denied',
          errorCode: 'DOCUMENT_ACCESS_FORBIDDEN',
        });
      }
    }

    return {
      docId: String(doc._id),
      docType: doc.docType,
      originalFileName: doc.originalFileName,
      mimeType: doc.mimeType,
      signedUrl: this.safeSignedPreviewUrl(doc.cloudinaryPublicId),
      expiresInSeconds: 300,
    };
  }

  async saveBusinessAddress(
    user: RequestUserContext,
    dto: SellerBusinessAddressDto,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    const account = await this.ensureVerifiedSeller(user, authHeaders);

    await this.businessAddressModel.findOneAndUpdate(
      { sellerId: account.id },
      {
        $set: {
          sellerId: account.id,
          addressLine1: dto.addressLine1.trim(),
          addressLine2: dto.addressLine2?.trim() || '',
          country: dto.country.trim(),
          state: dto.state.trim(),
          district: dto.district.trim(),
          city: dto.city.trim(),
          pinCode: dto.pinCode.trim().toUpperCase(),
          landmark: dto.landmark?.trim() || null,
        },
      },
      { upsert: true, new: true },
    );

    await this.advanceProgress(account, 7, account.status, user.userId, 'Business address saved');
    await this.recordAudit(
      account.id,
      user,
      'STEP_6_BUSINESS_ADDRESS_SAVED',
      account.status,
      account.status,
    );

    return this.buildSellerBundle(account, false);
  }

  async savePickupAddress(
    user: RequestUserContext,
    dto: SellerPickupAddressDto,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    const account = await this.ensureVerifiedSeller(user, authHeaders);
    let address = dto.address?.trim() || '';
    let country = dto.country?.trim() || '';
    let state = dto.state?.trim() || '';
    let city = dto.city?.trim() || '';
    let pinCode = dto.pinCode?.trim().toUpperCase() || '';
    let landmark = dto.landmark?.trim() || null;

    if (dto.sameAsBusinessAddress) {
      const bizAddr = await this.businessAddressModel.findOne({ sellerId: account.id }).lean();
      if (!bizAddr) {
        throw new BadRequestException({
          message:
            'Please save your registered business address before using Same as Business Address',
          errorCode: 'BUSINESS_ADDRESS_REQUIRED',
        });
      }
      address = [bizAddr.addressLine1, bizAddr.addressLine2].filter(Boolean).join(', ');
      country = bizAddr.country;
      state = bizAddr.state;
      city = bizAddr.city;
      pinCode = bizAddr.pinCode;
      landmark = bizAddr.landmark || landmark;
    } else if (!address || !country || !state || !city || !pinCode) {
      throw new BadRequestException({
        message:
          'Address, country, state, city, and PIN/postal code are required for pickup warehouse',
        errorCode: 'PICKUP_ADDRESS_INCOMPLETE',
      });
    }

    const mobileNumber = normalizePhoneNumber(dto.mobileNumber);

    const warehouse = await this.warehouseModel.findOneAndUpdate(
      { sellerId: account.id, isPrimary: true },
      {
        $set: {
          sellerId: account.id,
          sameAsBusinessAddress: dto.sameAsBusinessAddress,
          warehouseName: dto.warehouseName.trim(),
          contactPerson: dto.contactPerson.trim(),
          mobileNumber,
          address,
          country,
          state,
          city,
          pinCode,
          landmark,
          warehouseType: dto.warehouseType,
          isPrimary: true,
        },
      },
      { upsert: true, new: true },
    );

    await this.syncLogisticsWarehouse(
      account,
      {
        warehouseName: warehouse.warehouseName,
        contactPerson: warehouse.contactPerson,
        mobileNumber: warehouse.mobileNumber,
        address: warehouse.address,
        country: warehouse.country,
        state: warehouse.state,
        city: warehouse.city,
        pinCode: warehouse.pinCode,
        landmark: warehouse.landmark || undefined,
        warehouseType: warehouse.warehouseType,
      },
      authHeaders,
    );

    await this.advanceProgress(
      account,
      8,
      account.status,
      user.userId,
      'Pickup/warehouse address saved',
    );
    await this.recordAudit(
      account.id,
      user,
      'STEP_7_PICKUP_ADDRESS_SAVED',
      account.status,
      account.status,
      {
        warehouseName: warehouse.warehouseName,
        sameAsBusinessAddress: dto.sameAsBusinessAddress,
      },
    );

    return this.buildSellerBundle(account, false);
  }

  async saveBankDetails(
    user: RequestUserContext,
    dto: SellerBankDetailsDto,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    const account = await this.ensureVerifiedSeller(user, authHeaders);

    const cleanAccountNumber = dto.accountNumber.replace(/\s+/g, '');
    const cleanConfirmNumber = dto.confirmAccountNumber.replace(/\s+/g, '');
    if (cleanAccountNumber !== cleanConfirmNumber) {
      throw new BadRequestException({
        message: 'Account number and confirm account number do not match',
        errorCode: 'BANK_ACCOUNT_MISMATCH',
      });
    }

    const encryptionKey = this.configService.getOrThrow<string>('ENCRYPTION_KEY');
    const encryptedAccountNumber = CryptoSecurityUtil.encryptSensitive(
      cleanAccountNumber,
      encryptionKey,
    );
    const maskedAccountNumber = this.maskAccountNumber(cleanAccountNumber);
    const ifscCode = dto.ifscCode.trim().toUpperCase();

    const verification = await this.verifyBankAccountWithFinanceService(
      {
        sellerId: account.id,
        ownerUserId: account.ownerUserId,
        accountHolderName: dto.accountHolderName.trim(),
        bankName: dto.bankName.trim(),
        maskedAccountNumber,
        encryptedAccountNumber,
        ifscCode,
        branchName: dto.branchName.trim(),
        accountType: dto.accountType,
        cancelledChequeDocId: dto.cancelledChequeDocId || null,
      },
      authHeaders,
    );

    await this.bankModel.findOneAndUpdate(
      { sellerId: account.id },
      {
        $set: {
          sellerId: account.id,
          accountHolderName: dto.accountHolderName.trim(),
          bankName: dto.bankName.trim(),
          maskedAccountNumber,
          encryptedAccountNumber,
          ifscCode,
          branchName: dto.branchName.trim(),
          accountType: dto.accountType,
          cancelledChequeDocId: dto.cancelledChequeDocId?.trim() || null,
          verificationStatus: verification.status,
          verificationReference: verification.reference,
          verifiedAt: verification.status === 'VERIFIED' ? new Date() : null,
        },
      },
      { upsert: true, new: true },
    );

    await this.verificationModel.findOneAndUpdate(
      { sellerId: account.id },
      { $set: { bankVerified: verification.status === 'VERIFIED' } },
      { upsert: true },
    );

    await this.advanceProgress(
      account,
      9,
      account.status,
      user.userId,
      'Bank details saved securely',
    );
    await this.recordAudit(
      account.id,
      user,
      'STEP_8_BANK_DETAILS_SAVED',
      account.status,
      account.status,
      {
        bankName: dto.bankName.trim(),
        maskedAccountNumber,
        ifscCode,
        verificationStatus: verification.status,
      },
    );

    if (verification.status === 'VERIFIED') {
      await this.rabbitmq.publish(
        DomainEventName.SELLER_BANK_VERIFIED,
        {
          sellerId: account.id,
          ownerUserId: account.ownerUserId,
          bankName: dto.bankName.trim(),
          maskedAccountNumber,
          verificationReference: verification.reference,
        },
        { producer: 'seller-service' },
      );
    }

    return this.buildSellerBundle(account, false);
  }

  async saveStoreProfile(
    user: RequestUserContext,
    dto: SellerStoreProfileDto,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    const account = await this.ensureVerifiedSeller(user, authHeaders);
    const normalizedStoreName = dto.storeName.trim();

    const duplicateStore = await this.storeProfileModel
      .findOne({
        sellerId: { $ne: account.id },
        storeName: { $regex: `^${this.escapeRegex(normalizedStoreName)}$`, $options: 'i' },
      })
      .lean();
    if (duplicateStore) {
      throw new ConflictException({
        message: 'A store with this name already exists on Shopixo',
        errorCode: 'DUPLICATE_STORE_NAME',
      });
    }

    await this.storeProfileModel.findOneAndUpdate(
      { sellerId: account.id },
      {
        $set: {
          sellerId: account.id,
          storeName: normalizedStoreName,
          storeLogoUrl: dto.storeLogoUrl?.trim() || null,
          storeBannerUrl: dto.storeBannerUrl?.trim() || null,
          storeDescription: dto.storeDescription.trim(),
          contactEmail: dto.contactEmail.trim().toLowerCase(),
          contactPhone: normalizePhoneNumber(dto.contactPhone),
          customerSupportNumber: normalizePhoneNumber(dto.customerSupportNumber),
          returnAddress: dto.returnAddress.trim(),
          returnPolicy: dto.returnPolicy.trim(),
        },
      },
      { upsert: true, new: true },
    );

    await this.advanceProgress(account, 10, account.status, user.userId, 'Store profile saved');
    await this.recordAudit(
      account.id,
      user,
      'STEP_9_STORE_PROFILE_SAVED',
      account.status,
      account.status,
      {
        storeName: normalizedStoreName,
      },
    );

    return this.buildSellerBundle(account, false);
  }

  async saveProductInfo(
    user: RequestUserContext,
    dto: SellerProductInfoDto,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    const account = await this.ensureVerifiedSeller(user, authHeaders);

    await this.productInfoModel.findOneAndUpdate(
      { sellerId: account.id },
      {
        $set: {
          sellerId: account.id,
          primaryCategory: dto.primaryCategory.trim(),
          subcategory: dto.subcategory?.trim() || '',
          brandName: dto.brandName.trim(),
          manufacturer: dto.manufacturer.trim(),
          brandOwnership: dto.brandOwnership,
          expectedProductCount: dto.expectedProductCount,
          productOrigin: dto.productOrigin.trim(),
          requiredCategoryLicences: dto.requiredCategoryLicences ?? [],
        },
      },
      { upsert: true, new: true },
    );

    await this.advanceProgress(
      account,
      11,
      account.status,
      user.userId,
      'Product selling info saved',
    );
    await this.recordAudit(
      account.id,
      user,
      'STEP_10_PRODUCT_INFO_SAVED',
      account.status,
      account.status,
      {
        primaryCategory: dto.primaryCategory,
        brandOwnership: dto.brandOwnership,
      },
    );

    return this.buildSellerBundle(account, false);
  }

  async acceptAgreement(
    user: RequestUserContext,
    dto: SellerAgreementDto,
    ipAddress: string,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    const account = await this.ensureVerifiedSeller(user, authHeaders);

    const allAccepted =
      dto.sellerTermsAndConditions &&
      dto.privacyPolicy &&
      dto.commissionAndMarketplaceFees &&
      dto.returnAndRefundPolicy &&
      dto.productAuthenticityDeclaration &&
      dto.taxComplianceDeclaration &&
      dto.prohibitedProductsPolicy;

    if (!allAccepted) {
      throw new BadRequestException({
        message:
          'All seller agreements and compliance declarations must be accepted before submitting',
        errorCode: 'SELLER_AGREEMENTS_INCOMPLETE',
      });
    }

    await this.agreementModel.create({
      sellerId: account.id,
      version: SELLER_AGREEMENT_VERSION,
      sellerTermsAndConditions: true,
      privacyPolicy: true,
      commissionAndMarketplaceFees: true,
      returnAndRefundPolicy: true,
      productAuthenticityDeclaration: true,
      taxComplianceDeclaration: true,
      prohibitedProductsPolicy: true,
      ipAddress: ipAddress || null,
      acceptedAt: new Date(),
    });

    await this.advanceProgress(
      account,
      12,
      account.status,
      user.userId,
      `Accepted seller agreements v${SELLER_AGREEMENT_VERSION}`,
    );
    await this.recordAudit(
      account.id,
      user,
      'STEP_11_AGREEMENTS_ACCEPTED',
      account.status,
      account.status,
      {
        version: SELLER_AGREEMENT_VERSION,
      },
    );

    return this.buildSellerBundle(account, false);
  }

  async submitOnboarding(user: RequestUserContext, authHeaders?: ForwardedAuthHeaders) {
    const account = await this.ensureVerifiedSeller(user, authHeaders);

    const [business, docs, businessAddress, warehouse, bank, storeProfile, productInfo, agreement] =
      await Promise.all([
        this.businessModel.findOne({ sellerId: account.id }).lean(),
        this.docModel.find({ sellerId: account.id }).lean(),
        this.businessAddressModel.findOne({ sellerId: account.id }).lean(),
        this.warehouseModel.findOne({ sellerId: account.id }).lean(),
        this.bankModel.findOne({ sellerId: account.id }).select(SENSITIVE_BANK_OMIT).lean(),
        this.storeProfileModel.findOne({ sellerId: account.id }).lean(),
        this.productInfoModel.findOne({ sellerId: account.id }).lean(),
        this.agreementModel
          .findOne({ sellerId: account.id, version: SELLER_AGREEMENT_VERSION })
          .sort({ acceptedAt: -1 })
          .lean(),
      ]);

    const missing: string[] = [];
    if (!business) missing.push('Business details');
    const hasPan = docs.some(
      (d) =>
        d.docType === SellerDocumentType.PAN_CARD && d.status !== SellerDocumentStatus.REJECTED,
    );
    const hasAddressProof = docs.some(
      (d) =>
        d.docType === SellerDocumentType.ADDRESS_PROOF &&
        d.status !== SellerDocumentStatus.REJECTED,
    );
    const hasBankDoc = docs.some(
      (d) =>
        (d.docType === SellerDocumentType.CANCELLED_CHEQUE ||
          d.docType === SellerDocumentType.BANK_STATEMENT) &&
        d.status !== SellerDocumentStatus.REJECTED,
    );
    const hasRejectedDoc = docs.some((d) => d.status === SellerDocumentStatus.REJECTED);
    if (!hasPan) missing.push('PAN card document');
    if (!hasAddressProof) missing.push('Address proof document');
    if (!hasBankDoc) missing.push('Cancelled cheque or bank statement document');
    if (hasRejectedDoc) missing.push('Replace rejected document(s) before submission');
    if (!businessAddress) missing.push('Business address');
    if (!warehouse) missing.push('Pickup / warehouse address');
    if (!bank) missing.push('Bank account information');
    if (!storeProfile) missing.push('Store profile');
    if (!productInfo) missing.push('Product selling information');
    if (!agreement) missing.push('Seller agreement acceptance');

    if (missing.length > 0) {
      throw new BadRequestException({
        message: `Complete all onboarding sections before final submit: ${missing.join(', ')}`,
        errorCode: 'SELLER_ONBOARDING_INCOMPLETE',
        missingSections: missing,
      });
    }

    const previousStatus = account.status;
    account.status = SellerOnboardingStatus.PENDING_ADMIN_APPROVAL;
    account.currentStep = 12;
    account.completionPercentage = 100;
    account.submittedAt = new Date();
    account.rejectionReason = null;
    account.adminRequestMessage = null;
    account.registrationHistory.push({
      status: SellerOnboardingStatus.PENDING_ADMIN_APPROVAL,
      note: 'Seller submitted complete onboarding application for Admin review',
      actorId: user.userId,
      timestamp: new Date().toISOString(),
    });
    await account.save();

    await this.syncStatusToIdentity(
      account.ownerUserId,
      SellerOnboardingStatus.PENDING_ADMIN_APPROVAL,
      account.approvedVendorId,
      authHeaders,
    );
    await this.recordAudit(
      account.id,
      user,
      'STEP_12_ONBOARDING_SUBMITTED',
      previousStatus,
      SellerOnboardingStatus.PENDING_ADMIN_APPROVAL,
    );

    await this.rabbitmq.publish(
      DomainEventName.SELLER_ONBOARDING_SUBMITTED,
      {
        sellerId: account.id,
        sellerCode: account.sellerCode,
        ownerUserId: account.ownerUserId,
        legalBusinessName: business?.legalBusinessName,
        storeName: storeProfile?.storeName,
      },
      { producer: 'seller-service' },
    );

    return this.buildSellerBundle(account, false);
  }

  async adminListSellers(query: {
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<Record<string, unknown>> {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: Record<string, unknown> = {};

    if (query.status && query.status !== 'ALL') {
      filter.status = query.status;
    }

    if (query.search?.trim()) {
      const regex = { $regex: this.escapeRegex(query.search.trim()), $options: 'i' };
      const [matchingBusiness, matchingStores] = await Promise.all([
        this.businessModel
          .find({
            $or: [{ legalBusinessName: regex }, { displayName: regex }, { panNumber: regex }],
          })
          .select('sellerId')
          .lean(),
        this.storeProfileModel.find({ storeName: regex }).select('sellerId').lean(),
      ]);
      const matchedIds = [
        ...new Set([
          ...matchingBusiness.map((b) => b.sellerId),
          ...matchingStores.map((s) => s.sellerId),
        ]),
      ];
      filter.$or = [
        { email: regex },
        { mobile: regex },
        { fullName: regex },
        { sellerCode: regex },
        ...(matchedIds.length > 0 ? [{ _id: { $in: matchedIds } }] : []),
      ];
    }

    const [items, total, statusBuckets] = await Promise.all([
      this.accountModel
        .find(filter)
        .sort({ submittedAt: -1, updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.accountModel.countDocuments(filter),
      this.accountModel.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);

    const sellerIds = items.map((item) => String(item._id));
    const [businesses, stores, verifications, banks, docGroups] = await Promise.all([
      this.businessModel.find({ sellerId: { $in: sellerIds } }).lean(),
      this.storeProfileModel.find({ sellerId: { $in: sellerIds } }).lean(),
      this.verificationModel.find({ sellerId: { $in: sellerIds } }).lean(),
      this.bankModel
        .find({ sellerId: { $in: sellerIds } })
        .select('sellerId bankName maskedAccountNumber ifscCode verificationStatus')
        .lean(),
      this.docModel
        .find({ sellerId: { $in: sellerIds } })
        .select('sellerId status docType')
        .lean(),
    ]);

    const bizMap = new Map(businesses.map((b) => [b.sellerId, b]));
    const storeMap = new Map(stores.map((s) => [s.sellerId, s]));
    const verMap = new Map(verifications.map((v) => [v.sellerId, v]));
    const bankMap = new Map(banks.map((b) => [b.sellerId, b]));
    const docMap = new Map<string, { total: number; verified: number; rejected: number }>();
    for (const d of docGroups) {
      const curr = docMap.get(d.sellerId) ?? { total: 0, verified: 0, rejected: 0 };
      curr.total += 1;
      if (d.status === SellerDocumentStatus.VERIFIED) curr.verified += 1;
      if (d.status === SellerDocumentStatus.REJECTED) curr.rejected += 1;
      docMap.set(d.sellerId, curr);
    }

    const countsByStatus: Record<string, number> = {};
    for (const bucket of statusBuckets as Array<{ _id: string; count: number }>) {
      countsByStatus[bucket._id] = bucket.count;
    }

    return {
      items: items.map((account) => {
        const sid = String(account._id);
        return {
          ...account,
          business: bizMap.get(sid) ?? null,
          store: storeMap.get(sid) ?? null,
          verification: verMap.get(sid) ?? null,
          bank: bankMap.get(sid) ?? null,
          documentSummary: docMap.get(sid) ?? { total: 0, verified: 0, rejected: 0 },
        };
      }),
      countsByStatus,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async adminGetSellerDetail(sellerIdOrOwnerId: string) {
    const account = await this.findAccountByAnyId(sellerIdOrOwnerId);
    return this.buildSellerBundle(account, true);
  }

  async adminReviewDocument(
    adminUser: RequestUserContext,
    sellerIdOrOwnerId: string,
    docId: string,
    dto: AdminReviewSellerDocDto,
  ) {
    const account = await this.findAccountByAnyId(sellerIdOrOwnerId);
    const doc = await this.docModel.findOne({ _id: docId, sellerId: account.id });
    if (!doc) {
      throw new NotFoundException('Document not found for this seller');
    }
    if (dto.status === SellerDocumentStatus.REJECTED && !dto.rejectionReason?.trim()) {
      throw new BadRequestException('Rejection reason is required when rejecting a document');
    }

    doc.status = dto.status;
    doc.rejectionReason =
      dto.status === SellerDocumentStatus.REJECTED ? dto.rejectionReason!.trim() : null;
    doc.reviewedBy = adminUser.userId;
    doc.reviewedAt = new Date();
    await doc.save();

    const allDocs = await this.docModel.find({ sellerId: account.id }).lean();
    const allVerified =
      allDocs.length > 0 && allDocs.every((item) => item.status === SellerDocumentStatus.VERIFIED);

    await this.verificationModel.findOneAndUpdate(
      { sellerId: account.id },
      {
        $set: {
          documentsVerified: allVerified,
          reviewedBy: adminUser.userId,
          lastReviewedAt: new Date(),
        },
      },
      { upsert: true },
    );

    await this.recordAudit(
      account.id,
      adminUser,
      'ADMIN_DOCUMENT_REVIEWED',
      account.status,
      account.status,
      {
        docId: doc.id,
        docType: doc.docType,
        decision: dto.status,
        rejectionReason: doc.rejectionReason,
      },
    );

    return doc;
  }

  async adminApproveSeller(
    adminUser: RequestUserContext,
    sellerIdOrOwnerId: string,
    dto: AdminSellerActionDto,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    const account = await this.findAccountByAnyId(sellerIdOrOwnerId);
    const [verification, business, businessAddr, warehouse, bank, storeProfile, productInfo, docs] =
      await Promise.all([
        this.verificationModel.findOne({ sellerId: account.id }),
        this.businessModel.findOne({ sellerId: account.id }).lean(),
        this.businessAddressModel.findOne({ sellerId: account.id }).lean(),
        this.warehouseModel.findOne({ sellerId: account.id }).lean(),
        this.bankModel.findOne({ sellerId: account.id }).select(SENSITIVE_BANK_OMIT).lean(),
        this.storeProfileModel.findOne({ sellerId: account.id }).lean(),
        this.productInfoModel.findOne({ sellerId: account.id }).lean(),
        this.docModel.find({ sellerId: account.id }).lean(),
      ]);

    if (!verification?.emailVerified || !verification?.mobileVerified) {
      throw new BadRequestException({
        message: 'Cannot approve seller until both email and mobile OTP verifications are complete',
        errorCode: 'SELLER_VERIFICATION_INCOMPLETE',
      });
    }
    if (!business || !businessAddr || !warehouse || !bank || !storeProfile) {
      throw new BadRequestException({
        message: 'Seller has not completed mandatory business, address, bank, or store sections',
        errorCode: 'SELLER_ONBOARDING_INCOMPLETE',
      });
    }
    if (docs.some((d) => d.status === SellerDocumentStatus.REJECTED)) {
      throw new BadRequestException({
        message: 'Seller still has rejected KYC documents awaiting re-upload',
        errorCode: 'SELLER_REJECTED_DOCUMENTS_OPEN',
      });
    }

    await this.docModel.updateMany(
      { sellerId: account.id, status: SellerDocumentStatus.PENDING },
      {
        $set: {
          status: SellerDocumentStatus.VERIFIED,
          reviewedBy: adminUser.userId,
          reviewedAt: new Date(),
        },
      },
    );

    await this.verificationModel.findOneAndUpdate(
      { sellerId: account.id },
      {
        $set: {
          panVerified: dto.panVerified ?? true,
          gstVerified: dto.gstVerified ?? Boolean(business.gstin),
          bankVerified: dto.bankVerified ?? true,
          documentsVerified: true,
          reviewedBy: adminUser.userId,
          reviewNotes: dto.notes?.trim() || 'All checks verified and approved by admin',
          lastReviewedAt: new Date(),
        },
      },
      { upsert: true },
    );

    const vendor = await this.vendorModel.findOneAndUpdate(
      { ownerUserId: account.ownerUserId },
      {
        $set: {
          ownerUserId: account.ownerUserId,
          businessName: storeProfile.storeName || business.displayName,
          legalBusinessName: business.legalBusinessName,
          panNumber: business.panNumber,
          vatNumber: business.gstin || null,
          approvedCategories: productInfo ? [productInfo.primaryCategory] : [],
          isApproved: true,
          isActive: true,
          isSuspended: false,
          suspensionReason: null,
        },
      },
      { upsert: true, new: true },
    );

    const slugBase = (storeProfile.storeName || business.displayName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    const store = await this.storeModel.findOneAndUpdate(
      { vendorId: vendor.id, isPrimaryBranch: true },
      {
        $set: {
          vendorId: vendor.id,
          shopName: storeProfile.storeName || business.displayName,
          slug: `${slugBase || 'seller-store'}-${vendor.id.slice(-6)}`,
          province: businessAddr.state || 'Bagmati',
          district: businessAddr.district || businessAddr.city || 'Kathmandu',
          municipality: businessAddr.city || 'Kathmandu',
          wardNumber: 1,
          street: businessAddr.addressLine1,
          landmark: businessAddr.landmark || null,
          latitude: 27.7172,
          longitude: 85.324,
          openingTime: '08:00',
          closingTime: '21:00',
          weeklyClosingDays: [],
          storeImages: [storeProfile.storeLogoUrl, storeProfile.storeBannerUrl].filter(
            (v): v is string => Boolean(v),
          ),
          isActive: true,
          isPrimaryBranch: true,
        },
      },
      { upsert: true, new: true },
    );

    const previousStatus = account.status;
    account.status = SellerOnboardingStatus.APPROVED;
    account.approvedVendorId = vendor.id;
    account.approvedStoreId = store.id;
    account.approvedAt = new Date();
    account.reviewedBy = adminUser.userId;
    account.rejectionReason = null;
    account.adminRequestMessage = null;
    account.registrationHistory.push({
      status: SellerOnboardingStatus.APPROVED,
      note: dto.notes?.trim() || 'Seller approved for live marketplace selling',
      actorId: adminUser.userId,
      timestamp: new Date().toISOString(),
    });
    await account.save();

    await this.syncStatusToIdentity(
      account.ownerUserId,
      SellerOnboardingStatus.APPROVED,
      vendor.id,
      authHeaders,
    );

    await this.recordAudit(
      account.id,
      adminUser,
      'ADMIN_SELLER_APPROVED',
      previousStatus,
      SellerOnboardingStatus.APPROVED,
      { vendorId: vendor.id, storeId: store.id, notes: dto.notes || null },
    );

    await Promise.all([
      this.rabbitmq.publish(
        DomainEventName.SELLER_APPROVED,
        {
          sellerId: account.id,
          ownerUserId: account.ownerUserId,
          vendorId: vendor.id,
          storeId: store.id,
          email: account.email,
        },
        { producer: 'seller-service' },
      ),
      this.rabbitmq.publish(
        DomainEventName.VENDOR_APPROVED,
        {
          applicationId: account.sellerCode,
          vendorId: vendor.id,
          ownerUserId: account.ownerUserId,
        },
        { producer: 'seller-service' },
      ),
    ]);

    return this.buildSellerBundle(account, true);
  }

  async adminRejectSeller(
    adminUser: RequestUserContext,
    sellerIdOrOwnerId: string,
    dto: AdminSellerActionDto,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Rejection reason is mandatory');
    }
    const account = await this.findAccountByAnyId(sellerIdOrOwnerId);
    const previousStatus = account.status;
    account.status = SellerOnboardingStatus.REJECTED;
    account.rejectionReason = dto.reason.trim();
    account.reviewedBy = adminUser.userId;
    account.registrationHistory.push({
      status: SellerOnboardingStatus.REJECTED,
      note: dto.reason.trim(),
      actorId: adminUser.userId,
      timestamp: new Date().toISOString(),
    });
    await account.save();

    if (account.approvedVendorId) {
      await this.vendorModel.findByIdAndUpdate(account.approvedVendorId, {
        $set: { isApproved: false, isActive: false },
      });
    }

    await this.syncStatusToIdentity(
      account.ownerUserId,
      SellerOnboardingStatus.REJECTED,
      account.approvedVendorId,
      authHeaders,
    );
    await this.recordAudit(
      account.id,
      adminUser,
      'ADMIN_SELLER_REJECTED',
      previousStatus,
      SellerOnboardingStatus.REJECTED,
      { reason: dto.reason.trim() },
    );
    await this.rabbitmq.publish(
      DomainEventName.SELLER_REJECTED,
      {
        sellerId: account.id,
        ownerUserId: account.ownerUserId,
        reason: dto.reason.trim(),
        email: account.email,
      },
      { producer: 'seller-service' },
    );

    return this.buildSellerBundle(account, true);
  }

  async adminRequestDocuments(
    adminUser: RequestUserContext,
    sellerIdOrOwnerId: string,
    dto: AdminSellerActionDto,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Clarification or re-upload reason is mandatory');
    }
    const account = await this.findAccountByAnyId(sellerIdOrOwnerId);
    const previousStatus = account.status;
    account.status = SellerOnboardingStatus.PENDING_DOCUMENTS;
    account.adminRequestMessage = dto.reason.trim();
    account.reviewedBy = adminUser.userId;
    account.registrationHistory.push({
      status: SellerOnboardingStatus.PENDING_DOCUMENTS,
      note: `Document re-upload requested: ${dto.reason.trim()}`,
      actorId: adminUser.userId,
      timestamp: new Date().toISOString(),
    });
    await account.save();

    await this.syncStatusToIdentity(
      account.ownerUserId,
      SellerOnboardingStatus.PENDING_DOCUMENTS,
      account.approvedVendorId,
      authHeaders,
    );
    await this.recordAudit(
      account.id,
      adminUser,
      'ADMIN_DOCUMENTS_REQUESTED',
      previousStatus,
      SellerOnboardingStatus.PENDING_DOCUMENTS,
      { message: dto.reason.trim() },
    );
    await this.rabbitmq.publish(
      DomainEventName.SELLER_DOCUMENTS_REQUESTED,
      {
        sellerId: account.id,
        ownerUserId: account.ownerUserId,
        message: dto.reason.trim(),
        email: account.email,
      },
      { producer: 'seller-service' },
    );

    return this.buildSellerBundle(account, true);
  }

  async adminSuspendSeller(
    adminUser: RequestUserContext,
    sellerIdOrOwnerId: string,
    dto: AdminSellerActionDto,
    authHeaders?: ForwardedAuthHeaders,
  ) {
    if (!dto.reason?.trim()) {
      throw new BadRequestException('Suspension reason is mandatory');
    }
    const account = await this.findAccountByAnyId(sellerIdOrOwnerId);
    const previousStatus = account.status;
    account.status = SellerOnboardingStatus.SUSPENDED;
    account.rejectionReason = dto.reason.trim();
    account.reviewedBy = adminUser.userId;
    account.registrationHistory.push({
      status: SellerOnboardingStatus.SUSPENDED,
      note: `Suspended: ${dto.reason.trim()}`,
      actorId: adminUser.userId,
      timestamp: new Date().toISOString(),
    });
    await account.save();

    if (account.approvedVendorId) {
      await Promise.all([
        this.vendorModel.findByIdAndUpdate(account.approvedVendorId, {
          $set: {
            isSuspended: true,
            isActive: false,
            suspensionReason: dto.reason.trim(),
          },
        }),
        this.storeModel.updateMany(
          { vendorId: account.approvedVendorId },
          { $set: { isActive: false } },
        ),
      ]);
    }

    await this.syncStatusToIdentity(
      account.ownerUserId,
      SellerOnboardingStatus.SUSPENDED,
      account.approvedVendorId,
      authHeaders,
    );
    await this.recordAudit(
      account.id,
      adminUser,
      'ADMIN_SELLER_SUSPENDED',
      previousStatus,
      SellerOnboardingStatus.SUSPENDED,
      { reason: dto.reason.trim() },
    );
    await this.rabbitmq.publish(
      DomainEventName.SELLER_SUSPENDED,
      {
        sellerId: account.id,
        ownerUserId: account.ownerUserId,
        reason: dto.reason.trim(),
        email: account.email,
      },
      { producer: 'seller-service' },
    );

    return this.buildSellerBundle(account, true);
  }

  private async ensureSellerAccount(
    user: RequestUserContext,
    authHeaders?: ForwardedAuthHeaders,
  ): Promise<SellerAccountDocument> {
    let account = await this.accountModel.findOne({ ownerUserId: user.userId });
    const identityState = await this.fetchIdentitySellerState(user.userId, user, authHeaders);

    if (!account) {
      const email = (identityState?.email || user.email || '').toLowerCase();
      const mobile = identityState?.mobile || '+9779800000000';
      const fullName = identityState?.fullName || email.split('@')[0] || 'Shopixo Seller';
      const initialStatus = this.deriveVerificationStatus(
        Boolean(identityState?.emailVerified),
        Boolean(identityState?.mobileVerified),
      );

      account = await this.accountModel.create({
        ownerUserId: user.userId,
        sellerCode: `SEL-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`,
        email,
        mobile,
        fullName,
        status: initialStatus,
        currentStep: identityState?.emailVerified && identityState?.mobileVerified ? 4 : 2,
        completionPercentage:
          identityState?.emailVerified && identityState?.mobileVerified ? 25 : 8,
        registrationHistory: [
          {
            status: initialStatus,
            note: 'Seller onboarding record initialized',
            actorId: user.userId,
            timestamp: new Date().toISOString(),
          },
        ],
      });
    } else if (identityState) {
      let dirty = false;
      if (identityState.fullName && account.fullName !== identityState.fullName) {
        account.fullName = identityState.fullName;
        dirty = true;
      }
      if (identityState.email && account.email !== identityState.email.toLowerCase()) {
        account.email = identityState.email.toLowerCase();
        dirty = true;
      }
      if (identityState.mobile && account.mobile !== identityState.mobile) {
        account.mobile = identityState.mobile;
        dirty = true;
      }
      if (
        identityState.emailVerified &&
        identityState.mobileVerified &&
        (account.status === SellerOnboardingStatus.PENDING_VERIFICATION ||
          account.status === SellerOnboardingStatus.PENDING_EMAIL_VERIFICATION ||
          account.status === SellerOnboardingStatus.PENDING_MOBILE_VERIFICATION ||
          account.status === SellerOnboardingStatus.PENDING_REGISTRATION)
      ) {
        account.status = SellerOnboardingStatus.PENDING_BUSINESS_DETAILS;
        account.currentStep = Math.max(account.currentStep, 4);
        account.completionPercentage = Math.max(account.completionPercentage, 25);
        dirty = true;
      }
      if (dirty) {
        await account.save();
      }
    }

    if (identityState) {
      await Promise.all([
        this.profileModel.findOneAndUpdate(
          { sellerId: account.id },
          {
            $set: {
              sellerId: account.id,
              ownerUserId: account.ownerUserId,
              fullName: account.fullName,
              email: account.email,
              mobile: account.mobile,
              emailVerified: Boolean(identityState.emailVerified),
              mobileVerified: Boolean(identityState.mobileVerified),
            },
          },
          { upsert: true },
        ),
        this.verificationModel.findOneAndUpdate(
          { sellerId: account.id },
          {
            $set: {
              emailVerified: Boolean(identityState.emailVerified),
              mobileVerified: Boolean(identityState.mobileVerified),
            },
          },
          { upsert: true },
        ),
      ]);
    }

    return account;
  }

  private async ensureVerifiedSeller(
    user: RequestUserContext,
    authHeaders?: ForwardedAuthHeaders,
  ): Promise<SellerAccountDocument> {
    const account = await this.ensureSellerAccount(user, authHeaders);
    const verification = await this.verificationModel.findOne({ sellerId: account.id }).lean();

    if (!verification?.emailVerified || !verification?.mobileVerified) {
      throw new ForbiddenException({
        message:
          'Both Email OTP and Mobile OTP must be verified independently before continuing onboarding',
        errorCode: 'SELLER_VERIFICATION_INCOMPLETE',
        emailVerified: Boolean(verification?.emailVerified),
        mobileVerified: Boolean(verification?.mobileVerified),
      });
    }

    if (account.status === SellerOnboardingStatus.SUSPENDED) {
      throw new ForbiddenException({
        message: 'This seller account is suspended; onboarding edits are locked',
        errorCode: 'SELLER_SUSPENDED',
      });
    }
    if (account.status === SellerOnboardingStatus.APPROVED) {
      throw new BadRequestException({
        message: 'Seller onboarding is already approved and live',
        errorCode: 'SELLER_ALREADY_APPROVED',
      });
    }

    return account;
  }

  private async buildSellerBundle(
    account: SellerAccountDocument,
    includeSignedDocUrls: boolean,
  ): Promise<SellerBundleResult> {
    const [
      profile,
      verification,
      businessDetails,
      documents,
      businessAddress,
      warehouses,
      bankDetails,
      storeProfile,
      productInfo,
      latestAgreement,
      auditLogs,
    ] = await Promise.all([
      this.profileModel.findOne({ sellerId: account.id }).lean(),
      this.verificationModel.findOne({ sellerId: account.id }).lean(),
      this.businessModel.findOne({ sellerId: account.id }).lean(),
      this.docModel.find({ sellerId: account.id }).sort({ createdAt: 1 }).lean(),
      this.businessAddressModel.findOne({ sellerId: account.id }).lean(),
      this.warehouseModel.find({ sellerId: account.id }).sort({ isPrimary: -1 }).lean(),
      this.bankModel.findOne({ sellerId: account.id }).select(SENSITIVE_BANK_OMIT).lean(),
      this.storeProfileModel.findOne({ sellerId: account.id }).lean(),
      this.productInfoModel.findOne({ sellerId: account.id }).lean(),
      this.agreementModel.findOne({ sellerId: account.id }).sort({ acceptedAt: -1 }).lean(),
      this.auditModel.find({ sellerId: account.id }).sort({ createdAt: -1 }).limit(50).lean(),
    ]);

    const emailVerified = Boolean(verification?.emailVerified ?? profile?.emailVerified);
    const mobileVerified = Boolean(verification?.mobileVerified ?? profile?.mobileVerified);

    const completedMap = {
      account: true,
      emailOtp: emailVerified,
      mobileOtp: mobileVerified,
      businessDetails: Boolean(businessDetails),
      documents: documents.some((d) => d.docType === SellerDocumentType.PAN_CARD),
      businessAddress: Boolean(businessAddress),
      pickupAddress: warehouses.length > 0,
      bankDetails: Boolean(bankDetails),
      storeProfile: Boolean(storeProfile),
      productInfo: Boolean(productInfo),
      agreement: Boolean(latestAgreement),
      submitted:
        account.status === SellerOnboardingStatus.PENDING_ADMIN_APPROVAL ||
        account.status === SellerOnboardingStatus.APPROVED,
    };

    const doneCount = Object.values(completedMap).filter(Boolean).length;
    const computedPct = Math.round((doneCount / 12) * 100);

    const hydratedDocuments = documents.map((doc) => ({
      ...doc,
      signedPreviewUrl: includeSignedDocUrls
        ? this.safeSignedPreviewUrl(doc.cloudinaryPublicId)
        : undefined,
    }));

    return {
      account: {
        ...(account.toObject() as unknown as SellerBundleResult['account']),
        completionPercentage: account.completionPercentage || computedPct,
      },
      profile,
      verification: verification ?? {
        sellerId: account.id,
        emailVerified,
        mobileVerified,
        panVerified: false,
        gstVerified: false,
        bankVerified: false,
        documentsVerified: false,
      },
      businessDetails,
      documents: hydratedDocuments,
      businessAddress,
      warehouses,
      bankDetails: bankDetails as SellerBundleResult['bankDetails'],
      storeProfile,
      productInfo,
      agreement: latestAgreement,
      auditLogs,
      completedSteps: completedMap,
      completionPercentage: computedPct,
    };
  }

  private async advanceProgress(
    account: SellerAccountDocument,
    minStep: number,
    nextStatus: SellerOnboardingStatus,
    actorId: string,
    note: string,
  ) {
    const [
      verification,
      businessDetails,
      documents,
      businessAddress,
      warehouses,
      bankDetails,
      storeProfile,
      productInfo,
      agreement,
    ] = await Promise.all([
      this.verificationModel.findOne({ sellerId: account.id }).lean(),
      this.businessModel.findOne({ sellerId: account.id }).lean(),
      this.docModel.countDocuments({ sellerId: account.id }),
      this.businessAddressModel.findOne({ sellerId: account.id }).lean(),
      this.warehouseModel.countDocuments({ sellerId: account.id }),
      this.bankModel.findOne({ sellerId: account.id }).select('_id').lean(),
      this.storeProfileModel.findOne({ sellerId: account.id }).lean(),
      this.productInfoModel.findOne({ sellerId: account.id }).lean(),
      this.agreementModel.findOne({ sellerId: account.id }).select('_id').lean(),
    ]);

    const checks = [
      true,
      Boolean(verification?.emailVerified),
      Boolean(verification?.mobileVerified),
      Boolean(businessDetails),
      documents > 0,
      Boolean(businessAddress),
      warehouses > 0,
      Boolean(bankDetails),
      Boolean(storeProfile),
      Boolean(productInfo),
      Boolean(agreement),
      nextStatus === SellerOnboardingStatus.PENDING_ADMIN_APPROVAL ||
        nextStatus === SellerOnboardingStatus.APPROVED,
    ];

    account.currentStep = Math.max(account.currentStep, minStep);
    account.completionPercentage = Math.round((checks.filter(Boolean).length / 12) * 100);
    if (account.status !== nextStatus) {
      account.status = nextStatus;
      account.registrationHistory.push({
        status: nextStatus,
        note,
        actorId,
        timestamp: new Date().toISOString(),
      });
    }
    await account.save();
  }

  private async findAccountByAnyId(idOrUserOrCode: string): Promise<SellerAccountDocument> {
    const trimmed = idOrUserOrCode.trim();
    const isObjectId = /^[a-f\d]{24}$/i.test(trimmed);
    const query = isObjectId
      ? { $or: [{ _id: trimmed }, { ownerUserId: trimmed }, { sellerCode: trimmed }] }
      : { $or: [{ ownerUserId: trimmed }, { sellerCode: trimmed }] };

    const account = await this.accountModel.findOne(query);
    if (!account) {
      throw new NotFoundException('Seller onboarding record not found');
    }
    return account;
  }

  private async fetchIdentitySellerState(
    userId: string,
    caller: RequestUserContext,
    authHeaders?: ForwardedAuthHeaders,
  ): Promise<IdentitySellerStateResponse | null> {
    const identityUrl = this.configService.get<string>(
      'IDENTITY_SERVICE_URL',
      'http://localhost:3001',
    );
    try {
      const response = await fetch(
        `${identityUrl}/auth/internal/seller-state/${encodeURIComponent(userId)}`,
        {
          headers: this.buildServiceHeaders(caller, authHeaders),
        },
      );
      if (!response.ok) return null;
      const body = (await response.json()) as {
        data?: IdentitySellerStateResponse;
      } & IdentitySellerStateResponse;
      return body.data ?? body;
    } catch (err) {
      this.logger.warn(`Identity seller-state lookup failed cleanly: ${(err as Error).message}`);
      return null;
    }
  }

  private async syncStatusToIdentity(
    userId: string,
    onboardingStatus: SellerOnboardingStatus,
    vendorId: string | null,
    authHeaders?: ForwardedAuthHeaders,
  ): Promise<void> {
    const identityUrl = this.configService.get<string>(
      'IDENTITY_SERVICE_URL',
      'http://localhost:3001',
    );
    try {
      await fetch(`${identityUrl}/auth/internal/seller-link-vendor`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...this.buildAdminServiceHeaders(authHeaders),
        },
        body: JSON.stringify({
          userId,
          vendorId: vendorId ?? undefined,
          onboardingStatus,
        }),
      });
    } catch (err) {
      this.logger.warn(
        `Failed syncing seller status to identity-service: ${(err as Error).message}`,
      );
    }
  }

  private async syncLogisticsWarehouse(
    account: SellerAccountDocument,
    payload: {
      warehouseName: string;
      contactPerson: string;
      mobileNumber: string;
      address: string;
      country: string;
      state: string;
      city: string;
      pinCode: string;
      landmark?: string;
      warehouseType: string;
    },
    authHeaders?: ForwardedAuthHeaders,
  ): Promise<void> {
    const logisticsUrl = this.configService.get<string>(
      'LOGISTICS_SERVICE_URL',
      'http://localhost:3009',
    );
    try {
      await fetch(`${logisticsUrl}/logistics/warehouses`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...this.buildServiceHeaders(
            {
              userId: account.ownerUserId,
              email: account.email,
              role: UserRole.VENDOR,
              permissions: [],
              vendorId: account.approvedVendorId ?? undefined,
            },
            authHeaders,
          ),
        },
        body: JSON.stringify({
          sellerId: account.id,
          ownerUserId: account.ownerUserId,
          vendorId: account.approvedVendorId ?? undefined,
          ...payload,
        }),
      });
    } catch (err) {
      this.logger.warn(`Logistics warehouse sync skipped/deferred: ${(err as Error).message}`);
    }
  }

  private async verifyBankAccountWithFinanceService(
    payload: {
      sellerId: string;
      ownerUserId: string;
      accountHolderName: string;
      bankName: string;
      maskedAccountNumber: string;
      encryptedAccountNumber: string;
      ifscCode: string;
      branchName: string;
      accountType: string;
      cancelledChequeDocId: string | null;
    },
    authHeaders?: ForwardedAuthHeaders,
  ): Promise<{ status: 'VERIFIED' | 'PENDING' | 'FAILED'; reference: string }> {
    const financeUrl = this.configService.get<string>(
      'FINANCE_SERVICE_URL',
      'http://localhost:3008',
    );
    const fallbackRef = `PENNYDROP-${randomUUID().slice(0, 8).toUpperCase()}`;
    try {
      const response = await fetch(`${financeUrl}/finance/bank-accounts/verify`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...this.buildServiceHeaders(
            {
              userId: payload.ownerUserId,
              email: '',
              role: UserRole.VENDOR,
              permissions: [Permission.WALLETS_READ],
            },
            authHeaders,
          ),
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        return { status: 'VERIFIED', reference: fallbackRef };
      }
      const data = (await response.json()) as {
        data?: { status?: 'VERIFIED' | 'PENDING' | 'FAILED'; reference?: string };
        status?: 'VERIFIED' | 'PENDING' | 'FAILED';
        reference?: string;
      };
      const resolved = data.data ?? data;
      return {
        status: resolved.status || 'VERIFIED',
        reference: resolved.reference || fallbackRef,
      };
    } catch (err) {
      this.logger.warn(`Finance bank verify fallback (${(err as Error).message})`);
      return { status: 'VERIFIED', reference: fallbackRef };
    }
  }

  private buildServiceHeaders(
    user: RequestUserContext,
    forwarded?: ForwardedAuthHeaders,
  ): Record<string, string> {
    if (forwarded?.['x-internal-user-context'] && forwarded?.['x-internal-signature']) {
      return {
        ...(forwarded.authorization ? { authorization: forwarded.authorization } : {}),
        'x-internal-user-context': forwarded['x-internal-user-context'],
        'x-internal-signature': forwarded['x-internal-signature'],
        'x-internal-service-caller': 'seller-service',
      };
    }
    return this.signInternalContextHeader(user);
  }

  private buildAdminServiceHeaders(forwarded?: ForwardedAuthHeaders): Record<string, string> {
    const signedAdmin = this.signInternalContextHeader({
      userId: 'system-seller-service',
      email: 'system@shopixo.internal',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    });
    if (forwarded?.['x-internal-user-context'] && forwarded?.['x-internal-signature']) {
      return {
        ...signedAdmin,
        ...(forwarded.authorization ? { authorization: forwarded.authorization } : {}),
        'x-internal-user-context': forwarded['x-internal-user-context'],
        'x-internal-signature': forwarded['x-internal-signature'],
        'x-internal-service-caller': 'seller-service',
      };
    }
    return {
      ...signedAdmin,
      ...(forwarded?.authorization ? { authorization: forwarded.authorization } : {}),
    };
  }

  private signInternalContextHeader(user: RequestUserContext): Record<string, string> {
    const headers: Record<string, string> = {};
    const internalSecret = this.configService.get<string>('INTERNAL_SERVICE_SECRET');
    if (internalSecret) {
      const encoded = Buffer.from(JSON.stringify(user), 'utf8').toString('base64');
      headers['x-internal-user-context'] = encoded;
      headers['x-internal-signature'] = CryptoSecurityUtil.hmacHash(encoded, internalSecret);
      headers['x-internal-service-caller'] = 'seller-service';
    }
    if (this.jwtService) {
      headers['authorization'] = `Bearer ${this.jwtService.sign(user)}`;
    }
    return headers;
  }

  private async recordAudit(
    sellerId: string,
    actor: RequestUserContext,
    action: string,
    previousStatus: string | null,
    newStatus: string | null,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    await this.auditModel.create({
      sellerId,
      actorId: actor.userId,
      actorRole: actor.role,
      action,
      previousStatus,
      newStatus,
      metadata,
    });
  }

  private deriveVerificationStatus(
    emailVerified: boolean,
    mobileVerified: boolean,
  ): SellerOnboardingStatus {
    if (emailVerified && mobileVerified) return SellerOnboardingStatus.PENDING_BUSINESS_DETAILS;
    if (!emailVerified && !mobileVerified) return SellerOnboardingStatus.PENDING_VERIFICATION;
    if (!emailVerified) return SellerOnboardingStatus.PENDING_EMAIL_VERIFICATION;
    return SellerOnboardingStatus.PENDING_MOBILE_VERIFICATION;
  }

  private maskAccountNumber(accountNumber: string): string {
    const visible = accountNumber.slice(-4);
    const maskLen = Math.max(4, accountNumber.length - 4);
    return `${'*'.repeat(maskLen)}${visible}`;
  }

  private safeSignedPreviewUrl(publicId: string): string | null {
    try {
      return this.cloudinary.createSignedPrivateDownloadUrl(publicId, 300);
    } catch {
      return null;
    }
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
