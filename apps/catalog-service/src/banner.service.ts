import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import type { Model } from 'mongoose';
import { assertVendorTenantIsolation } from '@app/authorization';
import { RequestUserContext } from '@app/common';
import { RedisService } from '@app/redis';
import {
  BannerQueryDto,
  BannerRequestsAdminQueryDto,
  CreateBannerDto,
  CreateBannerListingRequestDto,
  ReviewBannerListingRequestDto,
  UpdateBannerDto,
  UpdateSuperAdminBankDto,
  UpsertBannerPaymentConfigDto,
  UpsertSuperAdminBankDto,
} from './dto/banner.dto';
import {
  Banner,
  BannerDocument,
  BannerListingRequest,
  BannerListingRequestDocument,
  BannerPaymentConfig,
  BannerPaymentConfigDocument,
  BannerPlatform,
  SuperAdminBankAccount,
} from './schemas/banner.schemas';
import { Product, ProductDocument } from './schemas/catalog.schemas';

@Injectable()
export class BannerService implements OnModuleInit {
  private readonly seededPlatforms = new Set<BannerPlatform>();

  constructor(
    @InjectModel(Banner.name) private readonly bannerModel: Model<BannerDocument>,
    @InjectModel(BannerPaymentConfig.name)
    private readonly paymentConfigModel: Model<BannerPaymentConfigDocument>,
    @InjectModel(BannerListingRequest.name)
    private readonly requestModel: Model<BannerListingRequestDocument>,
    @InjectModel(Product.name) private readonly productModel: Model<ProductDocument>,
    private readonly redis: RedisService,
  ) {}

  async onModuleInit() {
    await this.normalizeLegacyBannerDocuments().catch(() => undefined);
  }

  private async normalizeLegacyBannerDocuments() {
    const docs = await this.bannerModel.collection.find({}).toArray();
    for (const raw of docs) {
      const updates: Record<string, unknown> = {};
      if (raw.placement === 'HERO') updates.placement = 'HOME_TOP';
      else if (raw.placement === 'DEALS') updates.placement = 'DEALS_BANNER';
      if (!raw.headline && typeof raw.title === 'string') updates.headline = raw.title;
      if (raw.subline === undefined && typeof raw.subtitle === 'string') updates.subline = raw.subtitle;
      if (!raw.targetType && typeof raw.actionType === 'string') updates.targetType = raw.actionType;
      if (raw.targetId === undefined && raw.actionTargetId !== undefined) updates.targetId = raw.actionTargetId;
      if (raw.bannerImageUrl === undefined && raw.imageUrl !== undefined) updates.bannerImageUrl = raw.imageUrl;
      if (!raw.gradientFrom && typeof raw.gradientStart === 'string') updates.gradientFrom = raw.gradientStart;
      if (!raw.gradientTo && typeof raw.gradientEnd === 'string') updates.gradientTo = raw.gradientEnd;
      if (raw.displayOrder === undefined && typeof raw.sortOrder === 'number') updates.displayOrder = raw.sortOrder;

      if (Object.keys(updates).length > 0) {
        await this.bannerModel.collection.updateOne(
          { _id: raw._id },
          {
            $set: updates,
            $unset: {
              title: '',
              subtitle: '',
              actionType: '',
              actionTargetId: '',
              imageUrl: '',
              gradientStart: '',
              gradientEnd: '',
              sortOrder: '',
            },
          },
        );
      }
    }
  }

  private round2(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private async ensureDefaultBannersForPlatform(platform: BannerPlatform) {
    if (this.seededPlatforms.has(platform)) return;
    const count = await this.bannerModel.countDocuments({ platform });
    if (count > 0) {
      this.seededPlatforms.add(platform);
      return;
    }

    const popular = await this.productModel
      .find({ isPublished: true, vendorActive: true, approvalStatus: 'APPROVED' })
      .sort({ salesCount: -1, ratingAvg: -1 })
      .limit(9)
      .select('_id basePrice discountPrice')
      .lean();

    const deals = popular.filter(
      (p) => p.discountPrice !== null && p.discountPrice !== undefined && p.discountPrice < p.basePrice,
    );
    const dealIds = (deals.length > 0 ? deals : popular).slice(0, 3).map((p) => String(p._id));
    const trioA = popular.slice(0, 3).map((p) => String(p._id));
    const trioB = (popular.slice(3, 6).length > 0 ? popular.slice(3, 6) : popular.slice(0, 3)).map((p) =>
      String(p._id),
    );
    const trioC = (popular.slice(6, 9).length > 0 ? popular.slice(6, 9) : popular.slice(0, 3)).map((p) =>
      String(p._id),
    );

    const defaults =
      platform === 'WEBSITE'
        ? [
            {
              platform: 'WEBSITE' as const,
              placement: 'HOME_TOP' as const,
              eyebrow: 'THE BIG SHOPPING FESTIVAL',
              headline: 'Up to 60% OFF on Top Brands',
              subline:
                'Exclusive deals on Electronics, Fashion, Groceries & more | Fast Ward Delivery & Easy Returns',
              ctaLabel: 'Explore Deals',
              ctaHref: '/deals',
              targetType: 'DEALS' as const,
              badgeLeft: 'New Launch',
              badgeRight: 'Best Sellers',
              gradientFrom: '#002266',
              gradientTo: '#005BE8',
              accentColor: '#FFEA05',
              featuredProductIds: trioA,
              displayOrder: 0,
              isActive: true,
            },
            {
              platform: 'WEBSITE' as const,
              placement: 'HOME_TOP' as const,
              eyebrow: 'HYPERLOCAL NEPAL EXPRESS',
              headline: 'Fresh Kirana, Pharmacy & Daily Needs',
              subline:
                'Shop verified Nepali stores across 7 provinces with NPR pricing, eSewa, Khalti & COD',
              ctaLabel: 'Browse Shops',
              ctaHref: '/stores',
              targetType: 'STORES' as const,
              badgeLeft: 'Verified KYC',
              badgeRight: 'Same-Day COD',
              gradientFrom: '#0A3B9E',
              gradientTo: '#1253D4',
              accentColor: '#FFEA05',
              featuredProductIds: trioB,
              displayOrder: 1,
              isActive: true,
            },
            {
              platform: 'WEBSITE' as const,
              placement: 'HOME_TOP' as const,
              eyebrow: 'HIMALAYAN GEAR & LIFESTYLE',
              headline: 'Trekking Packs, Pashmina & Craft Essentials',
              subline:
                'Curated local artisans & performance gear delivered straight to your ward with OTP handover',
              ctaLabel: 'Shop Collection',
              ctaHref: '/products?sort=rating',
              targetType: 'PRODUCTS' as const,
              badgeLeft: 'Top Rated',
              badgeRight: '4.8★ Picks',
              gradientFrom: '#0F172A',
              gradientTo: '#0049C9',
              accentColor: '#FFEA05',
              featuredProductIds: trioC,
              displayOrder: 2,
              isActive: true,
            },
            {
              platform: 'WEBSITE' as const,
              placement: 'DEALS_BANNER' as const,
              eyebrow: 'FLASH DEALS SPOTLIGHT',
              headline: 'Mega Price Drops Today Only',
              subline: 'Extra seasonal savings across Electronics, Fashion & Daily Essentials',
              ctaLabel: 'Shop Flash Deals',
              ctaHref: '/deals',
              targetType: 'DEALS' as const,
              badgeLeft: 'Limited Time',
              badgeRight: 'Hot Deals',
              gradientFrom: '#0B4CD4',
              gradientTo: '#1662F0',
              accentColor: '#FFD400',
              featuredProductIds: dealIds,
              displayOrder: 0,
              isActive: true,
            },
          ]
        : [
            {
              platform: 'APP' as const,
              placement: 'HOME_TOP' as const,
              eyebrow: 'BIG SAVINGS EVENT',
              headline: 'UP TO 60% OFF',
              subline: 'Curated deals on trending brands across Nepal',
              ctaLabel: 'Shop Now',
              ctaHref: '/deals',
              targetType: 'DEALS' as const,
              badgeLeft: 'Featured',
              badgeRight: 'Trending',
              gradientFrom: '#0B4CD4',
              gradientTo: '#1662F0',
              accentColor: '#FFD400',
              featuredProductIds: trioA,
              displayOrder: 0,
              isActive: true,
            },
            {
              platform: 'APP' as const,
              placement: 'HOME_TOP' as const,
              eyebrow: 'WEEKLY SPOTLIGHT',
              headline: 'VERIFIED BEST SELLERS',
              subline: 'Top customer picks delivered to your doorstep',
              ctaLabel: 'Explore Now',
              ctaHref: '/products?sort=popular',
              targetType: 'PRODUCTS' as const,
              badgeLeft: 'Best Sellers',
              badgeRight: 'Fast Ship',
              gradientFrom: '#0A3B9E',
              gradientTo: '#1253D4',
              accentColor: '#FFD400',
              featuredProductIds: trioB,
              displayOrder: 1,
              isActive: true,
            },
            {
              platform: 'APP' as const,
              placement: 'HOME_TOP' as const,
              eyebrow: 'NATIONWIDE DELIVERY',
              headline: 'TRUSTED SHOPS ACROSS NEPAL',
              subline: 'Discover verified local merchants near you',
              ctaLabel: 'View Stores',
              ctaHref: '/stores',
              targetType: 'STORES' as const,
              badgeLeft: 'Verified',
              badgeRight: 'Live Tracking',
              gradientFrom: '#0F172A',
              gradientTo: '#1253D4',
              accentColor: '#FFD400',
              featuredProductIds: trioC,
              displayOrder: 2,
              isActive: true,
            },
            {
              platform: 'APP' as const,
              placement: 'DEALS_BANNER' as const,
              eyebrow: 'FLASH SALE · LIMITED TIME',
              headline: 'UP TO 60% OFF TODAY',
              subline: 'Grab discounted items before stock runs out',
              ctaLabel: 'Shop Now',
              ctaHref: '/deals',
              targetType: 'DEALS' as const,
              badgeLeft: 'Selling Fast',
              badgeRight: 'Deal Drop',
              gradientFrom: '#0B4CD4',
              gradientTo: '#1662F0',
              accentColor: '#FFD400',
              featuredProductIds: dealIds,
              displayOrder: 0,
              isActive: true,
            },
          ];

    await this.bannerModel.insertMany(defaults);
    this.seededPlatforms.add(platform);
  }

  private async ensurePaymentConfig(platform: BannerPlatform) {
    let config = await this.paymentConfigModel.findOne({ platform });
    if (!config) {
      config = await this.paymentConfigModel.create({
        platform,
        topBannerDailyFee: platform === 'WEBSITE' ? 1500 : 1800,
        dealsBannerDailyFee: platform === 'WEBSITE' ? 1000 : 1200,
        listingSetupFee: 500,
        taxRatePct: 13,
        maxProductsPerBanner: 3,
        paymentInstructions:
          'Transfer the total banner listing charge to an active SuperAdmin bank account below and enter your UTR/transaction reference and payment slip.',
        bankAccounts: [],
      });
    }
    return config;
  }

  private async hydrateBanners(
    banners: Record<string, unknown>[],
    publicOnlyProducts: boolean,
    nearbyStoreIds: string[] | null = null,
  ) {
    const productIds = new Set<string>();
    for (const b of banners) {
      const ids = Array.isArray(b.featuredProductIds) ? (b.featuredProductIds as string[]) : [];
      for (const id of ids) {
        if (id) productIds.add(String(id));
      }
    }

    const productMap = new Map<string, Record<string, unknown>>();
    if (productIds.size > 0) {
      const prodFilter: Record<string, unknown> = { _id: { $in: Array.from(productIds) } };
      if (publicOnlyProducts) {
        prodFilter.isPublished = true;
        prodFilter.vendorActive = true;
        prodFilter.approvalStatus = 'APPROVED';
      }
      if (nearbyStoreIds) prodFilter.storeId = { $in: nearbyStoreIds };
      const docs = await this.productModel.find(prodFilter).lean();
      for (const doc of docs) {
        productMap.set(String(doc._id), doc as unknown as Record<string, unknown>);
      }
    }

    return banners.map((b) => {
      const ids = Array.isArray(b.featuredProductIds) ? (b.featuredProductIds as string[]) : [];
      const featuredProducts = ids
        .map((id) => productMap.get(String(id)))
        .filter((x): x is Record<string, unknown> => Boolean(x));
      return {
        ...b,
        featuredProducts,
      };
    });
  }

  /** With `nearbyStoreIds`, banners only feature products those stores sell. */
  async listPublicBanners(query: BannerQueryDto, nearbyStoreIds: string[] | null = null) {
    if (query.platform) {
      await this.ensureDefaultBannersForPlatform(query.platform);
    } else {
      await Promise.all([
        this.ensureDefaultBannersForPlatform('WEBSITE'),
        this.ensureDefaultBannersForPlatform('APP'),
      ]);
    }

    const filter: Record<string, unknown> = { isActive: true };
    if (query.platform) filter.platform = query.platform;
    if (query.placement) filter.placement = query.placement;

    const list = await this.bannerModel
      .find(filter)
      .sort({ displayOrder: 1, createdAt: 1 })
      .lean();
    return this.hydrateBanners(
      list as unknown as Record<string, unknown>[],
      true,
      nearbyStoreIds,
    );
  }

  async listAdminBanners(query: BannerQueryDto) {
    if (query.platform) {
      await this.ensureDefaultBannersForPlatform(query.platform);
    } else {
      await Promise.all([
        this.ensureDefaultBannersForPlatform('WEBSITE'),
        this.ensureDefaultBannersForPlatform('APP'),
      ]);
    }

    const filter: Record<string, unknown> = {};
    if (query.platform) filter.platform = query.platform;
    if (query.placement) filter.placement = query.placement;

    const list = await this.bannerModel
      .find(filter)
      .sort({ platform: 1, placement: 1, displayOrder: 1, createdAt: 1 })
      .lean();
    return this.hydrateBanners(list as unknown as Record<string, unknown>[], false);
  }

  async createBanner(admin: RequestUserContext, dto: CreateBannerDto) {
    const productIds = Array.from(new Set((dto.featuredProductIds || []).filter(Boolean)));
    if (productIds.length > 0) {
      const count = await this.productModel.countDocuments({ _id: { $in: productIds } });
      if (count !== productIds.length) {
        throw new BadRequestException('One or more selected featured products do not exist');
      }
    }

    const existingCount = await this.bannerModel.countDocuments({
      platform: dto.platform,
      placement: dto.placement,
    });

    const created = await this.bannerModel.create({
      platform: dto.platform,
      placement: dto.placement,
      eyebrow: dto.eyebrow.trim(),
      headline: dto.headline.trim(),
      subline: dto.subline?.trim() || '',
      ctaLabel: dto.ctaLabel?.trim() || 'Shop Now',
      ctaHref: dto.ctaHref?.trim() || (dto.placement === 'DEALS_BANNER' ? '/deals' : '/products?sort=popular'),
      targetType: dto.targetType || (dto.placement === 'DEALS_BANNER' ? 'DEALS' : 'PRODUCTS'),
      targetId: dto.targetId?.trim() || null,
      badgeLeft: dto.badgeLeft?.trim() || 'Featured',
      badgeRight: dto.badgeRight?.trim() || 'Top Picks',
      bannerImageUrl: dto.bannerImageUrl?.trim() || null,
      gradientFrom: dto.gradientFrom?.trim() || '#0B4CD4',
      gradientTo: dto.gradientTo?.trim() || '#1662F0',
      accentColor: dto.accentColor?.trim() || '#FFD400',
      countdownEndsAt: dto.countdownEndsAt ? new Date(dto.countdownEndsAt) : null,
      featuredProductIds: productIds,
      displayOrder: dto.displayOrder ?? existingCount,
      isActive: dto.isActive ?? true,
      createdBy: admin.userId,
    });

    this.seededPlatforms.add(dto.platform);
    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    const [hydrated] = await this.hydrateBanners([created.toObject() as unknown as Record<string, unknown>], false);
    return hydrated;
  }

  async updateBanner(bannerId: string, dto: UpdateBannerDto) {
    const banner = await this.bannerModel.findById(bannerId);
    if (!banner) throw new NotFoundException('Banner not found');

    if (dto.featuredProductIds !== undefined) {
      const cleanIds = Array.from(new Set(dto.featuredProductIds.filter(Boolean)));
      if (cleanIds.length > 0) {
        const count = await this.productModel.countDocuments({ _id: { $in: cleanIds } });
        if (count !== cleanIds.length) {
          throw new BadRequestException('One or more selected featured products do not exist');
        }
      }
      banner.featuredProductIds = cleanIds;
    }

    if (dto.platform !== undefined) banner.platform = dto.platform;
    if (dto.placement !== undefined) banner.placement = dto.placement;
    if (dto.eyebrow !== undefined) banner.eyebrow = dto.eyebrow.trim();
    if (dto.headline !== undefined) banner.headline = dto.headline.trim();
    if (dto.subline !== undefined) banner.subline = dto.subline.trim();
    if (dto.ctaLabel !== undefined) banner.ctaLabel = dto.ctaLabel.trim();
    if (dto.ctaHref !== undefined) banner.ctaHref = dto.ctaHref.trim();
    if (dto.targetType !== undefined) banner.targetType = dto.targetType;
    if (dto.targetId !== undefined) banner.targetId = dto.targetId?.trim() || null;
    if (dto.badgeLeft !== undefined) banner.badgeLeft = dto.badgeLeft.trim();
    if (dto.badgeRight !== undefined) banner.badgeRight = dto.badgeRight.trim();
    if (dto.bannerImageUrl !== undefined) banner.bannerImageUrl = dto.bannerImageUrl?.trim() || null;
    if (dto.gradientFrom !== undefined) banner.gradientFrom = dto.gradientFrom.trim();
    if (dto.gradientTo !== undefined) banner.gradientTo = dto.gradientTo.trim();
    if (dto.accentColor !== undefined) banner.accentColor = dto.accentColor.trim();
    if (dto.countdownEndsAt !== undefined) {
      banner.countdownEndsAt = dto.countdownEndsAt ? new Date(dto.countdownEndsAt) : null;
    }
    if (dto.displayOrder !== undefined) banner.displayOrder = dto.displayOrder;
    if (dto.isActive !== undefined) banner.isActive = dto.isActive;

    await banner.save();
    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    const [hydrated] = await this.hydrateBanners([banner.toObject() as unknown as Record<string, unknown>], false);
    return hydrated;
  }

  async deleteBanner(bannerId: string) {
    const deleted = await this.bannerModel.findByIdAndDelete(bannerId).lean();
    if (!deleted) throw new NotFoundException('Banner not found');
    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    return { deleted: true, bannerId };
  }

  async getPublicPaymentConfig(platform: BannerPlatform = 'WEBSITE') {
    const config = await this.ensurePaymentConfig(platform);
    const obj = config.toObject();
    return {
      ...obj,
      bankAccounts: (obj.bankAccounts || []).filter((b) => b.isActive !== false),
    };
  }

  async getAdminPaymentConfig(platform: BannerPlatform = 'WEBSITE') {
    const [config, revenueStats] = await Promise.all([
      this.ensurePaymentConfig(platform),
      this.requestModel.aggregate([
        { $match: { platform } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            amount: { $sum: '$totalAmount' },
          },
        },
      ]),
    ]);

    const summary = {
      verifiedRevenue: 0,
      approvedCount: 0,
      pendingAmount: 0,
      pendingCount: 0,
      rejectedCount: 0,
    };

    for (const row of revenueStats as Array<{ _id: string; count: number; amount: number }>) {
      if (row._id === 'APPROVED_LISTED') {
        summary.verifiedRevenue = this.round2(row.amount || 0);
        summary.approvedCount = row.count || 0;
      } else if (row._id === 'PENDING_PAYMENT_VERIFICATION') {
        summary.pendingAmount = this.round2(row.amount || 0);
        summary.pendingCount = row.count || 0;
      } else if (row._id === 'REJECTED') {
        summary.rejectedCount = row.count || 0;
      }
    }

    return {
      config: config.toObject(),
      summary,
    };
  }

  async upsertPaymentConfig(admin: RequestUserContext, dto: UpsertBannerPaymentConfigDto) {
    const config = await this.ensurePaymentConfig(dto.platform);
    if (dto.topBannerDailyFee !== undefined) config.topBannerDailyFee = dto.topBannerDailyFee;
    if (dto.dealsBannerDailyFee !== undefined) config.dealsBannerDailyFee = dto.dealsBannerDailyFee;
    if (dto.listingSetupFee !== undefined) config.listingSetupFee = dto.listingSetupFee;
    if (dto.taxRatePct !== undefined) config.taxRatePct = dto.taxRatePct;
    if (dto.maxProductsPerBanner !== undefined) config.maxProductsPerBanner = dto.maxProductsPerBanner;
    if (dto.paymentInstructions !== undefined) config.paymentInstructions = dto.paymentInstructions.trim();
    config.updatedBy = admin.userId;
    await config.save();
    return config.toObject();
  }

  async addBankAccount(admin: RequestUserContext, dto: UpsertSuperAdminBankDto) {
    const config = await this.ensurePaymentConfig(dto.platform);
    const shouldBePrimary = dto.isPrimary || config.bankAccounts.length === 0;
    const nextAccounts: SuperAdminBankAccount[] = (config.bankAccounts || []).map((acc) => ({
      ...acc,
      isPrimary: shouldBePrimary ? false : acc.isPrimary,
    }));

    nextAccounts.push({
      id: randomUUID(),
      accountHolderName: dto.accountHolderName.trim(),
      bankName: dto.bankName.trim(),
      accountNumber: dto.accountNumber.trim(),
      branchOrIfsc: dto.branchOrIfsc.trim(),
      swiftCode: dto.swiftCode?.trim() || null,
      walletId: dto.walletId?.trim() || null,
      qrImageUrl: dto.qrImageUrl?.trim() || null,
      notes: dto.notes?.trim() || null,
      isPrimary: shouldBePrimary,
      isActive: dto.isActive ?? true,
    });

    config.bankAccounts = nextAccounts;
    config.updatedBy = admin.userId;
    config.markModified('bankAccounts');
    await config.save();
    return config.toObject();
  }

  async updateBankAccount(
    admin: RequestUserContext,
    bankId: string,
    dto: UpdateSuperAdminBankDto,
  ) {
    const config = await this.ensurePaymentConfig(dto.platform);
    const exists = (config.bankAccounts || []).some((acc) => acc.id === bankId);
    if (!exists) throw new NotFoundException('Bank account not found');

    const makePrimary = dto.isPrimary === true;
    config.bankAccounts = (config.bankAccounts || []).map((acc) => {
      if (acc.id !== bankId) {
        return makePrimary ? { ...acc, isPrimary: false } : acc;
      }
      return {
        ...acc,
        accountHolderName: dto.accountHolderName?.trim() ?? acc.accountHolderName,
        bankName: dto.bankName?.trim() ?? acc.bankName,
        accountNumber: dto.accountNumber?.trim() ?? acc.accountNumber,
        branchOrIfsc: dto.branchOrIfsc?.trim() ?? acc.branchOrIfsc,
        swiftCode: dto.swiftCode !== undefined ? dto.swiftCode?.trim() || null : acc.swiftCode,
        walletId: dto.walletId !== undefined ? dto.walletId?.trim() || null : acc.walletId,
        qrImageUrl: dto.qrImageUrl !== undefined ? dto.qrImageUrl?.trim() || null : acc.qrImageUrl,
        notes: dto.notes !== undefined ? dto.notes?.trim() || null : acc.notes,
        isPrimary: dto.isPrimary !== undefined ? dto.isPrimary : acc.isPrimary,
        isActive: dto.isActive !== undefined ? dto.isActive : acc.isActive,
      };
    });

    config.updatedBy = admin.userId;
    config.markModified('bankAccounts');
    await config.save();
    return config.toObject();
  }

  async deleteBankAccount(admin: RequestUserContext, bankId: string, platform: BannerPlatform) {
    const config = await this.ensurePaymentConfig(platform);
    const filtered = (config.bankAccounts || []).filter((acc) => acc.id !== bankId);
    if (filtered.length === (config.bankAccounts || []).length) {
      throw new NotFoundException('Bank account not found');
    }
    if (filtered.length > 0 && !filtered.some((acc) => acc.isPrimary)) {
      filtered[0] = { ...filtered[0], isPrimary: true };
    }
    config.bankAccounts = filtered;
    config.updatedBy = admin.userId;
    config.markModified('bankAccounts');
    await config.save();
    return config.toObject();
  }

  async submitSellerRequest(user: RequestUserContext, dto: CreateBannerListingRequestDto) {
    if (!user.vendorId) {
      throw new ForbiddenException('Only approved active sellers can submit banner listing requests');
    }

    const product = await this.productModel.findById(dto.productId).lean();
    if (!product) throw new NotFoundException('Selected product not found');
    assertVendorTenantIsolation(user, product.vendorId, false);

    if (product.approvalStatus !== 'APPROVED' || !product.isPublished || !product.vendorActive) {
      throw new BadRequestException(
        'Only approved, published, and active products can be featured in marketplace banners',
      );
    }

    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      throw new BadRequestException('End date must be cleanly after start date');
    }

    const config = await this.ensurePaymentConfig(dto.platform);
    const bank = (config.bankAccounts || []).find(
      (b) => b.id === dto.bankAccountId && b.isActive !== false,
    );
    if (!bank) {
      throw new BadRequestException(
        'Selected SuperAdmin bank account is not available. Please refresh payment details.',
      );
    }

    if (dto.targetBannerId) {
      const targetBanner = await this.bannerModel.findById(dto.targetBannerId).lean();
      if (!targetBanner || targetBanner.platform !== dto.platform) {
        throw new BadRequestException('Selected target banner does not match chosen platform');
      }
    }

    const durationDays = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400_000));
    const dailyFee =
      dto.placement === 'HOME_TOP' ? config.topBannerDailyFee : config.dealsBannerDailyFee;
    const setupFee = config.listingSetupFee || 0;
    const subTotal = durationDays * dailyFee + setupFee;
    const taxAmount = this.round2((subTotal * (config.taxRatePct || 0)) / 100);
    const totalAmount = this.round2(subTotal + taxAmount);

    const effectivePrice =
      product.discountPrice && product.discountPrice > 0 && product.discountPrice < product.basePrice
        ? product.discountPrice
        : product.basePrice;

    return this.requestModel.create({
      platform: dto.platform,
      placement: dto.placement,
      targetBannerId: dto.targetBannerId?.trim() || null,
      vendorId: user.vendorId,
      storeId: product.storeId,
      storeName: dto.storeName?.trim() || `Store ${String(product.storeId).slice(-6)}`,
      productId: String(product._id),
      productName: product.name,
      productImageUrl: product.mainImageUrl || null,
      productPrice: effectivePrice,
      startDate: start,
      endDate: end,
      durationDays,
      dailyFeeSnapshot: dailyFee,
      setupFeeSnapshot: setupFee,
      taxRatePctSnapshot: config.taxRatePct || 0,
      taxAmount,
      totalAmount,
      paymentMethod: dto.paymentMethod || 'BANK_TRANSFER',
      bankAccountId: bank.id,
      bankAccountSummary: `${bank.bankName} · A/C ${bank.accountNumber}`,
      transactionRef: dto.transactionRef.trim(),
      payerAccountName: dto.payerAccountName?.trim() || '',
      paymentProofUrl: dto.paymentProofUrl?.trim() || null,
      sellerNotes: dto.sellerNotes?.trim() || '',
      status: 'PENDING_PAYMENT_VERIFICATION',
    });
  }

  async listSellerRequests(user: RequestUserContext, platform?: BannerPlatform) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const filter: Record<string, unknown> = { vendorId: user.vendorId };
    if (platform) filter.platform = platform;
    return this.requestModel.find(filter).sort({ createdAt: -1 }).lean();
  }

  async listAdminRequests(query: BannerRequestsAdminQueryDto) {
    const filter: Record<string, unknown> = {};
    if (query.platform) filter.platform = query.platform;
    if (query.status && query.status !== 'ALL') filter.status = query.status;

    const [items, counts] = await Promise.all([
      this.requestModel.find(filter).sort({ createdAt: -1 }).lean(),
      this.requestModel.aggregate([
        ...(query.platform ? [{ $match: { platform: query.platform } }] : []),
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const countsByStatus: Record<string, number> = {};
    for (const c of counts as Array<{ _id: string; count: number }>) {
      countsByStatus[c._id] = c.count;
    }

    return { items, countsByStatus };
  }

  async reviewSellerRequest(
    admin: RequestUserContext,
    requestId: string,
    dto: ReviewBannerListingRequestDto,
  ) {
    const req = await this.requestModel.findById(requestId);
    if (!req) throw new NotFoundException('Banner listing request not found');
    if (req.status === 'APPROVED_LISTED') {
      throw new ConflictException('This banner listing payment is already verified & listed');
    }

    if (dto.decision === 'REJECTED') {
      req.status = 'REJECTED';
      req.adminReviewNote = dto.reviewNote?.trim() || 'Payment proof could not be verified';
      req.reviewedBy = admin.userId;
      req.reviewedAt = new Date();
      await req.save();
      return { request: req.toObject(), banner: null };
    }

    const config = await this.ensurePaymentConfig(req.platform);
    const maxSlots = Math.max(1, config.maxProductsPerBanner || 3);

    const chosenBannerId = dto.targetBannerId?.trim() || req.targetBannerId;
    let banner = chosenBannerId ? await this.bannerModel.findById(chosenBannerId) : null;
    if (!banner) {
      banner = await this.bannerModel
        .findOne({ platform: req.platform, placement: req.placement, isActive: true })
        .sort({ displayOrder: 1 });
    }
    if (!banner) {
      banner = await this.bannerModel
        .findOne({ platform: req.platform, placement: req.placement })
        .sort({ displayOrder: 1 });
    }
    if (!banner) {
      banner = await this.bannerModel.create({
        platform: req.platform,
        placement: req.placement,
        eyebrow: 'FEATURED SPOTLIGHT',
        headline: req.placement === 'HOME_TOP' ? 'Sponsored Top Banner Picks' : 'Top Featured Deals',
        subline: 'Curated featured marketplace showcase',
        ctaLabel: 'Shop Now',
        ctaHref: req.placement === 'DEALS_BANNER' ? '/deals' : '/products?sort=popular',
        targetType: req.placement === 'DEALS_BANNER' ? 'DEALS' : 'PRODUCTS',
        featuredProductIds: [],
        displayOrder: 0,
        isActive: true,
        createdBy: admin.userId,
      });
    }

    const currentIds = (banner.featuredProductIds || []).filter((id) => id !== req.productId);
    let assignedSlot = 0;

    if (dto.slotIndex !== undefined && dto.slotIndex >= 0 && dto.slotIndex < maxSlots) {
      assignedSlot = dto.slotIndex;
      while (currentIds.length < assignedSlot) {
        currentIds.push(req.productId);
      }
      if (assignedSlot < currentIds.length) {
        currentIds[assignedSlot] = req.productId;
      } else {
        currentIds.push(req.productId);
      }
    } else {
      currentIds.unshift(req.productId);
      assignedSlot = 0;
    }

    banner.featuredProductIds = Array.from(new Set(currentIds)).slice(0, maxSlots);
    banner.isActive = true;
    await banner.save();

    req.status = 'APPROVED_LISTED';
    req.targetBannerId = String(banner._id);
    req.assignedSlotIndex = assignedSlot;
    req.adminReviewNote = dto.reviewNote?.trim() || 'Payment verified and product listed in banner';
    req.reviewedBy = admin.userId;
    req.reviewedAt = new Date();
    await req.save();

    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    const [hydratedBanner] = await this.hydrateBanners(
      [banner.toObject() as unknown as Record<string, unknown>],
      false,
    );
    return { request: req.toObject(), banner: hydratedBanner };
  }
}
