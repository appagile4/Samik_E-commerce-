import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { isValidObjectId, type Model } from 'mongoose';
import { CryptoSecurityUtil } from '@app/authentication';
import { CloudinaryService } from '@app/cloudinary';
import { PaginationQueryDto, VendorApplicationStatus, resolveDistrictCentre } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import {
  CreateStoreBranchDto,
  ReviewVendorApplicationDto,
  UpdateSellerStoreDto,
  WizardStep1OwnerDto,
  WizardStep2BusinessDto,
  WizardStep3ShopLocationDto,
  WizardStep4CategoriesDto,
  WizardStep5BankingDto,
  WizardStep6DocumentDto,
} from './dto/seller.dto';
import {
  Store,
  StoreDocument,
  Vendor,
  VendorApplication,
  VendorApplicationDocument,
  VendorDocument,
} from './schemas/seller.schemas';

@Injectable()
export class SellerService {
  constructor(
    @InjectModel(VendorApplication.name)
    private readonly applicationModel: Model<VendorApplicationDocument>,
    @InjectModel(Vendor.name) private readonly vendorModel: Model<VendorDocument>,
    @InjectModel(Store.name) private readonly storeModel: Model<StoreDocument>,
    private readonly configService: ConfigService,
    private readonly cloudinary: CloudinaryService,
    private readonly rabbitmq: RabbitmqService,
  ) {}

  async getOrStartApplication(ownerUserId: string) {
    const existing = await this.applicationModel.findOne({ ownerUserId }).lean();
    if (existing) return existing;
    const created = await this.applicationModel.create({
      ownerUserId,
      applicationId: `VND-APP-${randomUUID().slice(0, 8).toUpperCase()}`,
      status: VendorApplicationStatus.DRAFT,
      currentStep: 1,
    });
    return created.toObject();
  }

  async saveStep1Owner(ownerUserId: string, dto: WizardStep1OwnerDto) {
    const app = await this.getOrStartApplication(ownerUserId);
    return this.applicationModel.findByIdAndUpdate(
      app._id,
      { $set: { ownerInfo: dto, currentStep: Math.max(app.currentStep, 2) } },
      { new: true },
    );
  }

  async saveStep2Business(ownerUserId: string, dto: WizardStep2BusinessDto) {
    const app = await this.getOrStartApplication(ownerUserId);
    return this.applicationModel.findByIdAndUpdate(
      app._id,
      { $set: { businessInfo: dto, currentStep: Math.max(app.currentStep, 3) } },
      { new: true },
    );
  }

  async saveStep3ShopLocation(ownerUserId: string, dto: WizardStep3ShopLocationDto) {
    const app = await this.getOrStartApplication(ownerUserId);
    return this.applicationModel.findByIdAndUpdate(
      app._id,
      { $set: { shopLocationInfo: dto, currentStep: Math.max(app.currentStep, 4) } },
      { new: true },
    );
  }

  async saveStep4Categories(ownerUserId: string, dto: WizardStep4CategoriesDto) {
    if (dto.selectedCategories.length === 0) {
      throw new BadRequestException('Select at least one business category');
    }
    const app = await this.getOrStartApplication(ownerUserId);
    return this.applicationModel.findByIdAndUpdate(
      app._id,
      {
        $set: {
          selectedCategories: dto.selectedCategories,
          currentStep: Math.max(app.currentStep, 5),
        },
      },
      { new: true },
    );
  }

  async saveStep5Banking(ownerUserId: string, dto: WizardStep5BankingDto) {
    const app = await this.getOrStartApplication(ownerUserId);
    const encKey = this.configService.getOrThrow<string>('ENCRYPTION_KEY');
    const maskedAccount = `****${dto.accountNumber.slice(-4)}`;
    const encryptedBanking = {
      accountHolderName: dto.accountHolderName,
      bankName: dto.bankName,
      branchName: dto.branchName,
      accountType: dto.accountType,
      maskedAccountNumber: maskedAccount,
      encryptedAccountNumber: CryptoSecurityUtil.encryptSensitive(dto.accountNumber, encKey),
    };
    return this.applicationModel.findByIdAndUpdate(
      app._id,
      {
        $set: { bankingInfoEncrypted: encryptedBanking, currentStep: Math.max(app.currentStep, 6) },
      },
      { new: true },
    );
  }

  async addStep6Document(ownerUserId: string, dto: WizardStep6DocumentDto) {
    const app = await this.getOrStartApplication(ownerUserId);
    return this.applicationModel.findByIdAndUpdate(
      app._id,
      {
        $push: {
          documents: {
            docType: dto.docType,
            cloudinaryPublicId: dto.cloudinaryPublicId,
            originalFileName: dto.originalFileName,
            verified: false,
            uploadedAt: new Date().toISOString(),
          },
        },
        $set: { currentStep: 7 },
      },
      { new: true },
    );
  }

  async submitStep7Application(ownerUserId: string) {
    const app = await this.applicationModel.findOne({ ownerUserId });
    if (!app) throw new NotFoundException('Vendor application draft not found');

    const regulatedCategories = ['pharmacy', 'medical'];
    const needsSpecialLicense = app.selectedCategories.some((c) =>
      regulatedCategories.includes(c.toLowerCase()),
    );
    if (
      needsSpecialLicense &&
      !app.documents.some((d) => d.docType === 'SPECIAL_CATEGORY_LICENSE')
    ) {
      throw new BadRequestException({
        message: 'Regulated categories (e.g. pharmacy) require SPECIAL_CATEGORY_LICENSE upload',
        errorCode: 'CATEGORY_LICENSE_REQUIRED',
      });
    }

    if (
      !Object.keys(app.ownerInfo || {}).length ||
      !Object.keys(app.businessInfo || {}).length ||
      !Object.keys(app.shopLocationInfo || {}).length ||
      !Object.keys(app.bankingInfoEncrypted || {}).length ||
      app.documents.length === 0
    ) {
      throw new BadRequestException({
        message:
          'Complete all registration steps (owner, business, shop, banking, documents) before submission',
        errorCode: 'INCOMPLETE_VENDOR_APPLICATION',
      });
    }

    const nextStatus =
      app.status === VendorApplicationStatus.DOCUMENTS_REQUIRED
        ? VendorApplicationStatus.RESUBMITTED
        : VendorApplicationStatus.SUBMITTED;

    app.status = nextStatus;
    app.submittedAt = new Date();
    await app.save();

    await this.rabbitmq.publish(
      DomainEventName.VENDOR_APPLICATION_SUBMITTED,
      {
        applicationId: app.applicationId,
        ownerUserId,
        businessName: app.businessInfo['businessName'],
        status: app.status,
      },
      { producer: 'seller-service' },
    );

    return app;
  }

  async getSignedDocumentAccessUrl(ownerUserId: string, publicId: string, isAdmin = false) {
    const filter = isAdmin
      ? { 'documents.cloudinaryPublicId': publicId }
      : { ownerUserId, 'documents.cloudinaryPublicId': publicId };
    const app = await this.applicationModel.findOne(filter).lean();
    if (!app) {
      throw new ForbiddenException('You are not authorized to access this KYC document');
    }
    return {
      publicId,
      signedUrl: this.cloudinary.createSignedPrivateDownloadUrl(publicId, 300),
      expiresInSeconds: 300,
    };
  }

  async reviewApplication(
    applicationId: string,
    dto: ReviewVendorApplicationDto,
    adminUserId: string,
  ) {
    const app = await this.applicationModel.findOne({ applicationId });
    if (!app) throw new NotFoundException('Vendor application not found');

    if (
      (dto.decision === 'REJECT' || dto.decision === 'REQUEST_DOCUMENTS') &&
      !dto.reason?.trim()
    ) {
      throw new BadRequestException(
        'A reason/message is mandatory when rejecting or requesting documents',
      );
    }

    if (dto.decision === 'REJECT') {
      app.status = VendorApplicationStatus.REJECTED;
      app.rejectionReason = dto.reason!.trim();
      app.reviewedBy = adminUserId;
      await app.save();
      await this.rabbitmq.publish(
        DomainEventName.VENDOR_REJECTED,
        { applicationId, ownerUserId: app.ownerUserId, reason: app.rejectionReason },
        { producer: 'seller-service' },
      );
      return app;
    }

    if (dto.decision === 'REQUEST_DOCUMENTS') {
      app.status = VendorApplicationStatus.DOCUMENTS_REQUIRED;
      app.verificationMessages.push({
        senderId: adminUserId,
        senderRole: 'ADMIN',
        message: dto.reason!.trim(),
        createdAt: new Date().toISOString(),
      });
      await app.save();
      await this.rabbitmq.publish(
        DomainEventName.VENDOR_DOCUMENTS_REQUIRED,
        { applicationId, ownerUserId: app.ownerUserId, message: dto.reason!.trim() },
        { producer: 'seller-service' },
      );
      return app;
    }

    app.status = VendorApplicationStatus.APPROVED;
    app.rejectionReason = null;
    app.reviewedBy = adminUserId;
    app.approvedAt = new Date();
    await app.save();

    const vendor = await this.vendorModel.findOneAndUpdate(
      { ownerUserId: app.ownerUserId },
      {
        $set: {
          businessName: String(app.businessInfo['businessName'] || ''),
          legalBusinessName: String(app.businessInfo['legalBusinessName'] || ''),
          panNumber: String(app.businessInfo['panNumber'] || ''),
          vatNumber: (app.businessInfo['vatNumber'] as string) || null,
          approvedCategories: app.selectedCategories,
          isApproved: true,
          isActive: true,
          isSuspended: false,
        },
      },
      { upsert: true, new: true },
    );

    const loc = app.shopLocationInfo;
    const shopName = String(loc['shopName'] || vendor.businessName);
    const slugBase = shopName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    await this.storeModel.findOneAndUpdate(
      { vendorId: vendor.id, isPrimaryBranch: true },
      {
        $set: {
          vendorId: vendor.id,
          shopName,
          slug: `${slugBase}-${vendor.id.slice(-6)}`,
          province: String(loc['province'] || 'Bagmati'),
          district: String(loc['district'] || 'Kathmandu'),
          municipality: String(loc['municipality'] || 'Kathmandu'),
          wardNumber: Number(loc['wardNumber'] || 1),
          street: String(loc['street'] || ''),
          landmark: (loc['landmark'] as string) || null,
          latitude: Number(loc['latitude'] || 27.7172),
          longitude: Number(loc['longitude'] || 85.324),
          openingTime: String(loc['openingTime'] || '08:00'),
          closingTime: String(loc['closingTime'] || '21:00'),
          weeklyClosingDays: (loc['weeklyClosingDays'] as string[]) || [],
          isActive: true,
          isPrimaryBranch: true,
        },
      },
      { upsert: true, new: true },
    );

    await this.rabbitmq.publish(
      DomainEventName.VENDOR_APPROVED,
      { applicationId, vendorId: vendor.id, ownerUserId: app.ownerUserId },
      { producer: 'seller-service' },
    );

    return { application: app, vendor };
  }

  async ensureVendorApproved(ownerUserId: string): Promise<VendorDocument> {
    const vendor = await this.vendorModel.findOne({ ownerUserId });
    if (!vendor || !vendor.isApproved || !vendor.isActive || vendor.isSuspended) {
      throw new ForbiddenException({
        message: 'Operational vendor access is restricted until Superadmin approval is active',
        errorCode: 'VENDOR_NOT_APPROVED',
      });
    }
    return vendor;
  }

  async createBranch(ownerUserId: string, dto: CreateStoreBranchDto) {
    const vendor = await this.ensureVendorApproved(ownerUserId);
    const slugBase = dto.shopName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return this.storeModel.create({
      vendorId: vendor.id,
      ...dto,
      ...(dto.latitude !== undefined && dto.longitude !== undefined
        ? { latitude: dto.latitude, longitude: dto.longitude }
        : resolveDistrictCentre(dto.district, dto.municipality)),
      slug: `${slugBase}-${randomUUID().slice(0, 6)}`,
      isActive: true,
    });
  }

  async getMyVendorDashboardOverview(ownerUserId: string) {
    const vendor = await this.ensureVendorApproved(ownerUserId);
    const [stores, application] = await Promise.all([
      this.storeModel.find({ vendorId: vendor.id }).lean(),
      this.applicationModel
        .findOne({ ownerUserId })
        .select(
          'applicationId status currentStep selectedCategories submittedAt approvedAt verificationMessages',
        )
        .lean(),
    ]);
    return { vendor, stores, application };
  }

  async getMyStore(ownerUserId: string) {
    const vendor = await this.ensureVendorApproved(ownerUserId);
    const stores = await this.storeModel
      .find({ vendorId: vendor.id })
      .sort({ isPrimaryBranch: -1 })
      .lean();
    return {
      vendor,
      primaryStore: stores.find((s) => s.isPrimaryBranch) ?? stores[0] ?? null,
      stores,
    };
  }

  async updateMyStore(ownerUserId: string, dto: UpdateSellerStoreDto) {
    const vendor = await this.ensureVendorApproved(ownerUserId);
    if (dto.codAllowed !== undefined) {
      vendor.codAllowed = dto.codAllowed;
      await vendor.save();
    }

    const storeFilter = dto.storeId
      ? { _id: dto.storeId, vendorId: vendor.id }
      : { vendorId: vendor.id, isPrimaryBranch: true };

    const updateSet: Record<string, unknown> = {};
    if (dto.shopName !== undefined) updateSet.shopName = dto.shopName.trim();
    if (dto.openingTime !== undefined) updateSet.openingTime = dto.openingTime;
    if (dto.closingTime !== undefined) updateSet.closingTime = dto.closingTime;
    if (dto.weeklyClosingDays !== undefined) updateSet.weeklyClosingDays = dto.weeklyClosingDays;
    if (dto.storeImages !== undefined) updateSet.storeImages = dto.storeImages;
    if (dto.landmark !== undefined) updateSet.landmark = dto.landmark;
    if (dto.street !== undefined) updateSet.street = dto.street;
    if (dto.isActive !== undefined) updateSet.isActive = dto.isActive;
    if (dto.latitude !== undefined) {
      updateSet.latitude = dto.latitude;
      updateSet.longitude = dto.longitude;
    }

    const updatedStore = await this.storeModel
      .findOneAndUpdate(storeFilter, { $set: updateSet }, { new: true })
      .lean();
    if (!updatedStore) {
      throw new NotFoundException('Seller store not found');
    }
    return { vendor, store: updatedStore };
  }

  async lookupStoresInternal(ids: string[]) {
    const validIds = [...new Set(ids)].filter((id) => isValidObjectId(id)).slice(0, 500);
    const stores = await this.storeModel
      .find({ _id: { $in: validIds } })
      .select('vendorId latitude longitude isActive')
      .lean();
    return stores.map((s) => ({
      storeId: String(s._id),
      vendorId: s.vendorId,
      latitude: s.latitude,
      longitude: s.longitude,
      isActive: s.isActive,
    }));
  }

  async listStoreLocationsInternal() {
    const stores = await this.storeModel
      .find({ isActive: true })
      .select('vendorId latitude longitude isActive')
      .lean();
    return stores.map((s) => ({
      storeId: String(s._id),
      vendorId: s.vendorId,
      latitude: s.latitude,
      longitude: s.longitude,
      isActive: s.isActive,
    }));
  }

  async listPublicStores(query: PaginationQueryDto & { province?: string; search?: string }) {
    const activeVendors = await this.vendorModel
      .find({ isApproved: true, isActive: true, isSuspended: false })
      .select('_id')
      .lean();
    const vendorIds = activeVendors.map((v) => String(v._id));
    const filter: Record<string, unknown> = {
      vendorId: { $in: vendorIds },
      isActive: true,
    };
    if (query.province) filter.province = query.province;
    if (query.search) {
      const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.shopName = { $regex: escaped, $options: 'i' };
    }
    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      this.storeModel.find(filter).skip(skip).limit(query.limit).lean(),
      this.storeModel.countDocuments(filter),
    ]);
    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
  }

  async suspendOrReactivateVendor(vendorId: string, suspended: boolean, reason?: string) {
    const updated = await this.vendorModel.findByIdAndUpdate(
      vendorId,
      {
        $set: {
          isSuspended: suspended,
          isActive: !suspended,
          suspensionReason: suspended ? reason || 'Suspended by Superadmin' : null,
        },
      },
      { new: true },
    );
    if (!updated) throw new NotFoundException('Vendor not found');
    await this.storeModel.updateMany({ vendorId }, { $set: { isActive: !suspended } });
    if (suspended) {
      await this.rabbitmq.publish(
        DomainEventName.VENDOR_SUSPENDED,
        { vendorId, reason: updated.suspensionReason },
        { producer: 'seller-service' },
      );
    }
    return updated;
  }

  async listApplicationsAdmin(status?: VendorApplicationStatus) {
    const filter = status ? { status } : {};
    return this.applicationModel.find(filter).sort({ createdAt: -1 }).lean();
  }
}
