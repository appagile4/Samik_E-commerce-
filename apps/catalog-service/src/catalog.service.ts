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
import { InjectModel } from '@nestjs/mongoose';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { randomUUID } from 'crypto';
import { isValidObjectId, type Model } from 'mongoose';
import {
  CryptoSecurityUtil,
  listStoreLocations,
  lookupStores,
  type StoreLookupRow,
} from '@app/authentication';
import { assertVendorTenantIsolation } from '@app/authorization';
import {
  NEPAL_DEFAULTS,
  Permission,
  RequestUserContext,
  UserRole,
  isWithinDeliveryRange,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import {
  BrandQueryDto,
  CreateBrandDto,
  CreateCategoryDto,
  CreateProductDto,
  CreateVariantDto,
  CustomerPositionQueryDto,
  ModerateProductDto,
  ProductSearchQueryDto,
  UpdateBrandDto,
  UpdateCategoryDto,
  UpdateProductDto,
} from './dto/catalog.dto';
import {
  Brand,
  BrandDocument,
  Category,
  CategoryDocument,
  Product,
  ProductDocument,
  ProductVariant,
  ProductVariantDocument,
} from './schemas/catalog.schemas';

const EDITABLE_PRODUCT_FIELDS = [
  'name',
  'sku',
  'barcode',
  'description',
  'shortDescription',
  'categoryId',
  'subcategoryId',
  'brandId',
  'specifications',
  'tags',
  'mainImageUrl',
  'galleryImageUrls',
  'videoUrl',
  'basePrice',
  'discountPrice',
  'taxClassification',
  'minPurchaseQty',
  'maxPurchaseQty',
  'vendorActive',
  'isPublished',
  'seoTitle',
  'seoDescription',
] as const;

/** These may be cleared with null; every other field must keep a value. */
const CLEARABLE_PRODUCT_FIELDS = new Set<string>([
  'barcode',
  'subcategoryId',
  'brandId',
  'videoUrl',
  'discountPrice',
  'seoTitle',
  'seoDescription',
]);

export interface CatalogPricingRow {
  productId: string;
  variantId: string;
  available: boolean;
  vendorId?: string;
  storeId?: string;
  categoryId?: string;
  subcategoryId?: string | null;
  productTitle?: string;
  variantLabel?: string;
  sku?: string;
  unitMrp?: number;
  unitSellingPrice?: number;
  taxClassification?: string;
}

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    @InjectModel(Category.name) private readonly categoryModel: Model<CategoryDocument>,
    @InjectModel(Brand.name) private readonly brandModel: Model<BrandDocument>,
    @InjectModel(Product.name) private readonly productModel: Model<ProductDocument>,
    @InjectModel(ProductVariant.name)
    private readonly variantModel: Model<ProductVariantDocument>,
    private readonly redis: RedisService,
    private readonly rabbitmq: RabbitmqService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  async createCategory(dto: CreateCategoryDto) {
    const cleanName = dto.name.trim();
    const cleanSlug = this.slugify(dto.slug || cleanName);
    if (!cleanName || !cleanSlug) {
      throw new BadRequestException('Category name and slug are required');
    }

    const existing = await this.categoryModel.findOne({ slug: cleanSlug }).lean();
    if (existing) {
      throw new ConflictException(`Category with slug "${cleanSlug}" already exists`);
    }

    const parentId = dto.parentCategoryId?.trim() || null;
    if (parentId) {
      const parentExists = await this.categoryModel.findById(parentId).select('_id').lean();
      if (!parentExists) {
        throw new BadRequestException('Selected parent category does not exist');
      }
    }

    const created = await this.categoryModel.create({
      name: cleanName,
      slug: cleanSlug,
      parentCategoryId: parentId,
      imageUrl: dto.imageUrl?.trim() || null,
      restrictedLicenseRequired: dto.restrictedLicenseRequired ?? false,
      codAllowed: dto.codAllowed ?? true,
      isActive: dto.isActive ?? true,
    });
    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    return created;
  }

  async listCategories(adminMode = false) {
    if (adminMode) {
      return this.categoryModel.find({}).sort({ name: 1 }).lean();
    }
    const cacheKey = 'catalog:categories:all';
    const cached = await this.redis.getJson<Category[]>(cacheKey).catch(() => null);
    if (cached) return cached;
    const list = await this.categoryModel.find({ isActive: true }).sort({ name: 1 }).lean();
    await this.redis.setJson(cacheKey, list, 300).catch(() => undefined);
    return list;
  }

  async updateCategory(categoryId: string, dto: UpdateCategoryDto) {
    const category = await this.categoryModel.findById(categoryId);
    if (!category) throw new NotFoundException('Category not found');

    if (dto.name !== undefined) {
      const trimmed = dto.name.trim();
      if (!trimmed) throw new BadRequestException('Category name cannot be empty');
      category.name = trimmed;
    }

    if (dto.slug !== undefined) {
      const nextSlug = this.slugify(dto.slug);
      if (!nextSlug) throw new BadRequestException('Category slug cannot be empty');
      const conflict = await this.categoryModel
        .findOne({ slug: nextSlug, _id: { $ne: categoryId } })
        .lean();
      if (conflict) throw new ConflictException('Another category already uses this slug');
      category.slug = nextSlug;
    }

    if (dto.parentCategoryId !== undefined) {
      const nextParent = dto.parentCategoryId?.trim() || null;
      if (nextParent === categoryId) {
        throw new BadRequestException('A category cannot be its own parent');
      }
      if (nextParent) {
        const parentExists = await this.categoryModel.findById(nextParent).lean();
        if (!parentExists) {
          throw new BadRequestException('Selected parent category does not exist');
        }
        if (String(parentExists.parentCategoryId || '') === categoryId) {
          throw new BadRequestException('Circular parent-child category nesting is not allowed');
        }
      }
      category.parentCategoryId = nextParent;
    }

    if (dto.imageUrl !== undefined) {
      category.imageUrl = dto.imageUrl?.trim() || null;
    }
    if (dto.restrictedLicenseRequired !== undefined) {
      category.restrictedLicenseRequired = dto.restrictedLicenseRequired;
    }
    if (dto.codAllowed !== undefined) {
      category.codAllowed = dto.codAllowed;
    }
    if (dto.isActive !== undefined) {
      category.isActive = dto.isActive;
    }

    await category.save();
    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    return category;
  }

  private slugify(raw: string): string {
    return raw
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  private normalizeCategoryIds(categoryIds?: string[], categoryId?: string): string[] {
    const merged = [...(categoryIds || []), ...(categoryId ? [categoryId] : [])];
    return Array.from(new Set(merged.map((id) => id.trim()).filter(Boolean)));
  }

  private async resolveDescendantCategoryIds(categoryId: string): Promise<string[]> {
    const children = await this.categoryModel
      .find({ parentCategoryId: categoryId, isActive: true })
      .select('_id')
      .lean();
    return Array.from(new Set([categoryId, ...children.map((child) => String(child._id))]));
  }

  private async validateBrandForCategory(
    brandId: string,
    categoryId: string,
    subcategoryId?: string | null,
  ) {
    const brand = await this.brandModel.findById(brandId).lean();
    if (!brand || !brand.isActive) {
      throw new BadRequestException('Selected brand does not exist or is inactive');
    }
    if (Array.isArray(brand.categoryIds) && brand.categoryIds.length > 0) {
      const candidateIds = subcategoryId
        ? new Set([categoryId, subcategoryId])
        : new Set(await this.resolveDescendantCategoryIds(categoryId));
      const matches = brand.categoryIds.some((cid) => candidateIds.has(String(cid)));
      if (!matches) {
        throw new BadRequestException(
          'Selected brand does not belong to the chosen product category or subcategory',
        );
      }
    }
    return brand;
  }

  async createBrand(dto: CreateBrandDto) {
    const categoryIds = this.normalizeCategoryIds(dto.categoryIds, dto.categoryId);
    if (categoryIds.length === 0) {
      throw new BadRequestException('Select at least one category for this brand');
    }

    const categories = await this.categoryModel
      .find({ _id: { $in: categoryIds } })
      .select('_id slug')
      .lean();
    if (categories.length !== categoryIds.length) {
      throw new BadRequestException('One or more selected categories do not exist');
    }

    const baseSlug = this.slugify(dto.slug || dto.name);
    if (!baseSlug) {
      throw new BadRequestException('Brand name or slug is invalid');
    }

    const duplicateInCategory = await this.brandModel
      .findOne({
        categoryIds: { $in: categoryIds },
        $or: [{ slug: baseSlug }, { name: { $regex: `^${dto.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } }],
      })
      .lean();
    if (duplicateInCategory) {
      throw new ConflictException('This brand already exists in one of the selected categories.');
    }

    let finalSlug = baseSlug;
    const slugTaken = await this.brandModel.findOne({ slug: finalSlug }).lean();
    if (slugTaken) {
      const firstCatSlug = categories[0]?.slug || randomUUID().slice(0, 4);
      finalSlug = `${baseSlug}-${firstCatSlug}`;
      const suffixedTaken = await this.brandModel.findOne({ slug: finalSlug }).lean();
      if (suffixedTaken) {
        finalSlug = `${finalSlug}-${randomUUID().slice(0, 4)}`;
      }
    }

    const created = await this.brandModel.create({
      name: dto.name.trim(),
      slug: finalSlug,
      categoryIds,
      logoUrl: dto.logoUrl?.trim() || null,
      isActive: dto.isActive ?? true,
    });
    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    return created;
  }

  async listBrands(query?: BrandQueryDto, adminMode = false) {
    const andConditions: Record<string, unknown>[] = [];
    if (!adminMode || query?.includeInactive === 'false') {
      andConditions.push({ isActive: true });
    }
    if (query?.categoryId?.trim()) {
      const candidateIds = await this.resolveDescendantCategoryIds(query.categoryId.trim());
      andConditions.push({ categoryIds: { $in: candidateIds } });
    }
    if (query?.search?.trim()) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      andConditions.push({
        $or: [{ name: { $regex: escaped, $options: 'i' } }, { slug: { $regex: escaped, $options: 'i' } }],
      });
    }

    const filter = andConditions.length > 0 ? { $and: andConditions } : {};
    return this.brandModel.find(filter).sort({ name: 1 }).lean();
  }

  async updateBrand(brandId: string, dto: UpdateBrandDto) {
    const brand = await this.brandModel.findById(brandId);
    if (!brand) throw new NotFoundException('Brand not found');

    if (dto.name !== undefined) {
      const trimmed = dto.name.trim();
      if (!trimmed) throw new BadRequestException('Brand name cannot be empty');
      brand.name = trimmed;
    }

    if (dto.categoryIds !== undefined || dto.categoryId !== undefined) {
      const nextCatIds = this.normalizeCategoryIds(dto.categoryIds, dto.categoryId);
      if (nextCatIds.length === 0) {
        throw new BadRequestException('Select at least one category for this brand');
      }
      const catCount = await this.categoryModel.countDocuments({ _id: { $in: nextCatIds } });
      if (catCount !== nextCatIds.length) {
        throw new BadRequestException('One or more selected categories do not exist');
      }
      brand.categoryIds = nextCatIds;
    }

    if (dto.slug !== undefined) {
      const nextSlug = this.slugify(dto.slug);
      if (!nextSlug) throw new BadRequestException('Brand slug cannot be empty');
      const conflict = await this.brandModel.findOne({ slug: nextSlug, _id: { $ne: brandId } }).lean();
      if (conflict) throw new ConflictException('Another brand already uses this slug');
      brand.slug = nextSlug;
    }

    if (dto.logoUrl !== undefined) {
      brand.logoUrl = dto.logoUrl?.trim() || null;
    }
    if (dto.isActive !== undefined) {
      brand.isActive = dto.isActive;
    }

    await brand.save();
    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    return brand;
  }

  async deleteBrand(brandId: string) {
    const deleted = await this.brandModel.findByIdAndDelete(brandId).lean();
    if (!deleted) throw new NotFoundException('Brand not found');
    await this.productModel.updateMany({ brandId }, { $set: { brandId: null } });
    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    return { deleted: true, brandId };
  }

  private async assertStoreBelongsToVendor(storeId: string, vendorId: string): Promise<void> {
    const store = (await lookupStores(this.configService, [storeId])).get(storeId);
    if (!store || store.vendorId !== vendorId) {
      throw new ForbiddenException({
        message: 'Please choose one of your own stores for this product.',
        errorCode: 'STORE_NOT_OWNED',
      });
    }
  }

  async createProduct(user: RequestUserContext, dto: CreateProductDto) {
    if (!user.vendorId) {
      throw new ForbiddenException({
        message: 'Only approved active vendors can create products',
        errorCode: 'VENDOR_APPROVAL_REQUIRED',
      });
    }

    await this.assertStoreBelongsToVendor(dto.storeId, user.vendorId);

    const normalizedSku = dto.sku.trim().toUpperCase();
    if (
      dto.discountPrice !== undefined &&
      dto.discountPrice !== null &&
      Number(dto.discountPrice) > Number(dto.basePrice)
    ) {
      throw new BadRequestException('Selling price cannot exceed the Maximum Retail Price (MRP).');
    }
    if (
      dto.minPurchaseQty !== undefined &&
      dto.maxPurchaseQty !== undefined &&
      Number(dto.maxPurchaseQty) < Number(dto.minPurchaseQty)
    ) {
      throw new BadRequestException(
        'Maximum order quantity cannot be less than minimum purchase quantity.',
      );
    }

    const [existingProductSku, existingVariantSku] = await Promise.all([
      this.productModel.exists({ sku: normalizedSku }),
      this.variantModel.exists({ sku: normalizedSku }),
    ]);
    if (existingProductSku || existingVariantSku) {
      throw new ConflictException({
        message: `SKU "${normalizedSku}" is already in use. Please enter a unique SKU.`,
        errorCode: 'DUPLICATE_SKU',
      });
    }

    let nextSpecs = dto.specifications ? { ...dto.specifications } : undefined;
    if (dto.brandId) {
      const brand = await this.validateBrandForCategory(
        dto.brandId,
        dto.categoryId,
        dto.subcategoryId,
      );
      if (!nextSpecs?.brand && !nextSpecs?.Brand) {
        nextSpecs = { ...(nextSpecs || {}), brand: brand.name };
      }
    }

    const slugBase = this.slugify(dto.name) || 'product';
    const product = await this.productModel.create({
      ...dto,
      name: dto.name.trim(),
      sku: normalizedSku,
      description: dto.description.trim(),
      shortDescription: dto.shortDescription?.trim() || '',
      specifications: nextSpecs,
      vendorId: user.vendorId,
      slug: `${slugBase}-${randomUUID().slice(0, 6)}`,
      approvalStatus: 'PENDING',
    });

    await this.rabbitmq.publish(
      DomainEventName.PRODUCT_CREATED,
      { productId: product.id, vendorId: user.vendorId, storeId: dto.storeId, name: dto.name },
      { producer: 'catalog-service' },
    );
    await this.redis.invalidatePrefix('catalog:products').catch(() => undefined);
    return product;
  }

  async addVariant(user: RequestUserContext, productId: string, dto: CreateVariantDto) {
    const product = await this.productModel.findById(productId);
    if (!product) throw new NotFoundException('Product not found');
    assertVendorTenantIsolation(user, product.vendorId, false);

    const normalizedSku = dto.sku.trim().toUpperCase();
    const existingSku = await this.variantModel.exists({ sku: normalizedSku });
    if (existingSku) {
      throw new ConflictException({
        message: `Variant SKU "${normalizedSku}" is already in use. Please enter a unique variant SKU.`,
        errorCode: 'DUPLICATE_SKU',
      });
    }

    const variant = await this.variantModel.create({
      ...dto,
      sku: normalizedSku,
      variantName: dto.variantName.trim(),
      productId: product.id,
      vendorId: product.vendorId,
      storeId: product.storeId,
    });
    await this.redis.invalidatePrefix(`catalog:product:${productId}`).catch(() => undefined);
    return variant;
  }

  async updateProduct(user: RequestUserContext, productId: string, dto: Record<string, unknown>) {
    const product = await this.productModel.findById(productId);
    if (!product) throw new NotFoundException('Product not found');
    assertVendorTenantIsolation(user, product.vendorId, false);

    // Prevent privilege escalation: sellers can never self-approve or reassign vendor ownership
    const changes = this.validateProductChanges(dto);
    const nextSku = changes.sku as string | undefined;
    if (nextSku && nextSku !== product.sku) {
      const [usedByProduct, usedByVariant] = await Promise.all([
        this.productModel.exists({ sku: nextSku, _id: { $ne: product._id } }),
        this.variantModel.exists({ sku: nextSku, productId: { $ne: product.id } }),
      ]);
      if (usedByProduct || usedByVariant) {
        throw new ConflictException({
          message: `SKU "${nextSku}" is already in use. Please enter a unique SKU.`,
          errorCode: 'DUPLICATE_SKU',
        });
      }
    }
    Object.assign(product, changes);

    if (Number(product.maxPurchaseQty) < Number(product.minPurchaseQty)) {
      throw new BadRequestException(
        'Maximum order quantity cannot be less than minimum purchase quantity.',
      );
    }

    if (
      product.discountPrice !== null &&
      product.discountPrice !== undefined &&
      Number(product.discountPrice) > Number(product.basePrice)
    ) {
      throw new BadRequestException('Discount price cannot exceed the Maximum Retail Price (MRP).');
    }

    if (product.brandId) {
      await this.validateBrandForCategory(
        product.brandId,
        product.categoryId,
        product.subcategoryId,
      );
    }

    await product.save();
    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    return product;
  }

  private validateProductChanges(dto: Record<string, unknown>): Record<string, unknown> {
    const picked: Record<string, unknown> = {};
    for (const field of EDITABLE_PRODUCT_FIELDS) {
      if (dto[field] !== undefined) picked[field] = dto[field];
    }
    const errors = Object.keys(picked)
      .filter((field) => picked[field] === null && !CLEARABLE_PRODUCT_FIELDS.has(field))
      .map((field) => ({ field, constraints: [`${field} cannot be empty`] }));
    const instance = plainToInstance(UpdateProductDto, picked);
    for (const err of validateSync(instance)) {
      errors.push({ field: err.property, constraints: Object.values(err.constraints ?? {}) });
    }
    if (errors.length > 0) {
      throw new BadRequestException({
        message: errors[0].constraints[0] || 'Validation failed',
        errorCode: 'VALIDATION_ERROR',
        errors,
      });
    }
    if (typeof picked.sku === 'string') picked.sku = picked.sku.trim().toUpperCase();
    if (typeof picked.name === 'string') picked.name = picked.name.trim();
    return picked;
  }

  async moderateProduct(
    productId: string,
    dto: ModerateProductDto,
    actor?: RequestUserContext,
  ) {
    const trimmedReason = typeof dto.reason === 'string' ? dto.reason.trim() : '';
    const requiresReason =
      dto.approvalStatus === 'REJECTED' || dto.approvalStatus === 'SUSPENDED';

    if (requiresReason && trimmedReason.length < 3) {
      throw new BadRequestException(
        'Please provide a clear rejection reason (at least 3 characters) to notify the seller.',
      );
    }

    const moderationReason = dto.approvalStatus === 'APPROVED' ? null : trimmedReason || null;
    const product = await this.productModel.findByIdAndUpdate(
      productId,
      {
        $set: {
          approvalStatus: dto.approvalStatus,
          moderationReason,
        },
      },
      { new: true },
    );
    if (!product) throw new NotFoundException('Product not found');
    const resolvedProductId = String(
      (product as { _id?: unknown; id?: string })._id ??
        (product as { id?: string }).id ??
        productId,
    );
    const eventName =
      dto.approvalStatus === 'APPROVED'
        ? DomainEventName.PRODUCT_APPROVED
        : DomainEventName.PRODUCT_REJECTED;
    await this.dispatchDomainNotification(eventName, {
      productId: resolvedProductId,
      productName: product.name,
      sku: product.sku,
      vendorId: product.vendorId,
      status: dto.approvalStatus,
      reason: moderationReason,
      actorId: actor?.userId ?? null,
      moderatedByRole: actor?.role ?? null,
      actionUrl: `/seller/products/edit/${resolvedProductId}`,
      priority: dto.approvalStatus === 'APPROVED' ? 'NORMAL' : 'HIGH',
    });
    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    return product;
  }

  private async dispatchDomainNotification(
    eventName: DomainEventName,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const published = await this.rabbitmq
      .publish(eventName, payload, { producer: 'catalog-service' })
      .catch(() => false);
    if (published) return;

    if (!this.configService) return;
    const engagementUrl = this.configService.get<string>(
      'ENGAGEMENT_SERVICE_URL',
      'http://localhost:3010',
    );
    const internalSecret = this.configService.get<string>('INTERNAL_SERVICE_SECRET', '');
    if (!internalSecret) {
      this.logger.warn(
        `RabbitMQ offline and INTERNAL_SERVICE_SECRET missing; ${eventName} notification skipped`,
      );
      return;
    }

    const systemContext: RequestUserContext = {
      userId: 'system-catalog-service',
      email: 'catalog@shopixo.internal',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    };
    const encoded = Buffer.from(JSON.stringify(systemContext), 'utf8').toString('base64');
    const signature = CryptoSecurityUtil.hmacHash(encoded, internalSecret);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(`${engagementUrl}/notifications/internal/dispatch`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-user-context': encoded,
          'x-internal-signature': signature,
          'x-internal-service-caller': 'catalog-service',
        },
        body: JSON.stringify({ eventName, payload }),
        signal: controller.signal,
      });
      if (!response.ok) {
        this.logger.warn(
          `Engagement HTTP fallback for ${eventName} returned status ${response.status}`,
        );
      }
    } catch (err) {
      this.logger.warn(
        `Engagement HTTP fallback for ${eventName} failed: ${(err as Error).message}`,
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private storeLocations: { at: number; rows: StoreLookupRow[] } | null = null;

  /**
   * Stores that deliver to the customer, or null when everything may be shown: no position was
   * sent, no limit is set, or the stores could not be read (checkout still refuses far ones).
   */
  async findNearbyStoreIds(position: CustomerPositionQueryDto): Promise<string[] | null> {
    const maxKm = Number(
      this.configService?.get(
        'MAX_DELIVERY_DISTANCE_KM',
        NEPAL_DEFAULTS.DEFAULT_MAX_DELIVERY_DISTANCE_KM,
      ) ?? 0,
    );
    if (position.lat === undefined || position.lng === undefined || !(maxKm > 0)) return null;
    if (!this.storeLocations || Date.now() - this.storeLocations.at > 60_000) {
      try {
        this.storeLocations = {
          at: Date.now(),
          rows: await listStoreLocations(this.configService),
        };
      } catch (err) {
        this.logger.warn(`Store positions not refreshed: ${(err as Error).message}`);
        if (!this.storeLocations) return null;
      }
    }
    const customer = { latitude: position.lat, longitude: position.lng };
    return this.storeLocations.rows
      .filter((store) => isWithinDeliveryRange(store, customer, maxKm))
      .map((store) => store.storeId);
  }

  async searchPublicProducts(query: ProductSearchQueryDto) {
    const andConditions: Record<string, unknown>[] = [
      {
        isPublished: true,
        vendorActive: true,
        approvalStatus: 'APPROVED',
      },
    ];

    if (query.subcategoryId) {
      andConditions.push({
        $or: [{ subcategoryId: query.subcategoryId }, { categoryId: query.subcategoryId }],
      });
    } else if (query.categoryId) {
      const descendantIds = await this.resolveDescendantCategoryIds(query.categoryId);
      andConditions.push({
        $or: [{ categoryId: { $in: descendantIds } }, { subcategoryId: { $in: descendantIds } }],
      });
    }
    if (query.brandId) andConditions.push({ brandId: query.brandId });
    if (query.vendorId) andConditions.push({ vendorId: query.vendorId });
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      const priceCond: Record<string, number> = {};
      if (query.minPrice !== undefined) priceCond.$gte = query.minPrice;
      if (query.maxPrice !== undefined) priceCond.$lte = query.maxPrice;
      andConditions.push({ basePrice: priceCond });
    }
    if (query.q) {
      const escaped = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      andConditions.push({
        $or: [
          { name: { $regex: escaped, $options: 'i' } },
          { tags: { $regex: escaped, $options: 'i' } },
          { sku: { $regex: escaped, $options: 'i' } },
        ],
      });
    }

    const nearby = await this.findNearbyStoreIds(query);
    if (nearby) andConditions.push({ storeId: { $in: nearby } });

    const filter = { $and: andConditions };

    const sortMap: Record<string, Record<string, 1 | -1>> = {
      newest: { createdAt: -1 },
      price_asc: { basePrice: 1 },
      price_desc: { basePrice: -1 },
      popular: { salesCount: -1 },
      rating: { ratingAvg: -1 },
    };
    const sortBy = sortMap[query.sort || 'newest'] ?? { createdAt: -1 };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      this.productModel.find(filter).sort(sortBy).skip(skip).limit(query.limit).lean(),
      this.productModel.countDocuments(filter),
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

  /** Product detail; with a position it also says whether the shop delivers there. */
  async getPublicProductDetailFor(productId: string, position: CustomerPositionQueryDto) {
    const [detail, nearby] = await Promise.all([
      this.getPublicProductDetail(productId),
      this.findNearbyStoreIds(position),
    ]);
    const { storeId } = detail.product as { storeId: string };
    return { ...detail, deliverable: !nearby || nearby.includes(storeId) };
  }

  async getPublicProductDetail(productId: string) {
    const cacheKey = `catalog:product:${productId}`;
    const cached = await this.redis.getJson<Record<string, unknown>>(cacheKey).catch(() => null);
    if (cached) return cached;

    const product = await this.productModel
      .findOne({
        _id: productId,
        isPublished: true,
        approvalStatus: 'APPROVED',
        vendorActive: true,
      })
      .lean();
    if (!product) throw new NotFoundException('Product not found or unavailable');

    const variants = await this.variantModel.find({ productId, status: 'ACTIVE' }).lean();
    const payload = { product, variants };
    await this.redis.setJson(cacheKey, payload, 120).catch(() => undefined);
    return payload;
  }

  /** The only prices an order may be based on. Read from the database, never from the cache. */
  async getPricingInternal(
    items: Array<{ productId: string; variantId: string }>,
  ): Promise<CatalogPricingRow[]> {
    const productIds = [...new Set(items.map((i) => i.productId).filter((id) => isValidObjectId(id)))];
    const [products, variants] = await Promise.all([
      this.productModel
        .find({
          _id: { $in: productIds },
          isPublished: true,
          approvalStatus: 'APPROVED',
          vendorActive: true,
        })
        .lean(),
      this.variantModel.find({ productId: { $in: productIds } }).lean(),
    ]);
    const productById = new Map(products.map((p) => [String(p._id), p]));

    return items.map(({ productId, variantId }) => {
      const product = productById.get(productId);
      const ownVariants = variants.filter((v) => v.productId === productId && v.status === 'ACTIVE');
      const variant = ownVariants.find((v) => String(v._id) === variantId);
      // A product without variants is sold under its own id
      const soldAsProduct = ownVariants.length === 0 && variantId === productId;
      if (!product || (!variant && !soldAsProduct) || variant?.isAvailable === false) {
        return { productId, variantId, available: false, productTitle: product?.name };
      }
      return {
        productId,
        variantId,
        available: true,
        vendorId: product.vendorId,
        storeId: product.storeId,
        categoryId: product.categoryId,
        subcategoryId: product.subcategoryId ?? null,
        productTitle: product.name,
        variantLabel: variant?.variantName ?? 'Standard',
        sku: variant?.sku ?? product.sku,
        unitMrp: variant?.originalPrice ?? product.basePrice,
        unitSellingPrice: variant
          ? (variant.discountPrice ?? variant.sellingPrice)
          : (product.discountPrice ?? product.basePrice),
        taxClassification: product.taxClassification,
      };
    });
  }

  async listProductsAdmin(query: {
    approvalStatus?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    const filter: Record<string, unknown> = {};

    if (query.approvalStatus && query.approvalStatus !== 'ALL') {
      filter.approvalStatus = query.approvalStatus;
    }
    if (query.search?.trim()) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { sku: { $regex: escaped, $options: 'i' } },
        { vendorId: { $regex: escaped, $options: 'i' } },
      ];
    }

    const [items, total, buckets] = await Promise.all([
      this.productModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.productModel.countDocuments(filter),
      this.productModel.aggregate([{ $group: { _id: '$approvalStatus', count: { $sum: 1 } } }]),
    ]);

    const countsByStatus: Record<string, number> = {};
    for (const b of buckets as Array<{ _id: string; count: number }>) {
      countsByStatus[b._id] = b.count;
    }

    return {
      items,
      countsByStatus,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async listVendorProducts(
    user: RequestUserContext,
    query: { approvalStatus?: string; search?: string },
  ): Promise<{ items: Record<string, unknown>[]; countsByStatus: Record<string, number> }> {
    if (!user.vendorId) {
      throw new ForbiddenException({
        message: 'Only approved active vendors can view seller product catalog',
        errorCode: 'VENDOR_APPROVAL_REQUIRED',
      });
    }

    const filter: Record<string, unknown> = { vendorId: user.vendorId };
    if (query.approvalStatus && query.approvalStatus !== 'ALL') {
      filter.approvalStatus = query.approvalStatus;
    }
    if (query.search?.trim()) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { sku: { $regex: escaped, $options: 'i' } },
      ];
    }

    const [items, variants, buckets] = await Promise.all([
      this.productModel.find(filter).sort({ createdAt: -1 }).lean(),
      this.variantModel.find({ vendorId: user.vendorId }).lean(),
      this.productModel.aggregate([
        { $match: { vendorId: user.vendorId } },
        { $group: { _id: '$approvalStatus', count: { $sum: 1 } } },
      ]),
    ]);

    const variantsByProduct = new Map<string, typeof variants>();
    for (const v of variants) {
      const pid = String(v.productId);
      const list = variantsByProduct.get(pid) ?? [];
      list.push(v);
      variantsByProduct.set(pid, list);
    }

    const countsByStatus: Record<string, number> = {};
    for (const b of buckets as Array<{ _id: string; count: number }>) {
      countsByStatus[b._id] = b.count;
    }

    return {
      items: items.map((p) => ({
        ...p,
        variants: variantsByProduct.get(String(p._id)) ?? [],
      })),
      countsByStatus,
    };
  }

  async getVendorProductDetail(
    user: RequestUserContext,
    productId: string,
  ): Promise<{ product: Record<string, unknown>; variants: Record<string, unknown>[] }> {
    const product = await this.productModel.findById(productId).lean();
    if (!product) throw new NotFoundException('Product not found');
    assertVendorTenantIsolation(user, product.vendorId, false);
    const variants = await this.variantModel.find({ productId }).lean();
    return {
      product: product as unknown as Record<string, unknown>,
      variants: variants as unknown as Record<string, unknown>[],
    };
  }

  async duplicateVendorProduct(user: RequestUserContext, productId: string) {
    const source = await this.productModel.findById(productId).lean();
    if (!source) throw new NotFoundException('Source product not found');
    assertVendorTenantIsolation(user, source.vendorId, false);

    const suffix = randomUUID().slice(0, 6).toUpperCase();
    const { _id: _omitId, slug: _omitSlug, ...rest } = source as unknown as Record<string, unknown>;
    const created = await this.productModel.create({
      ...rest,
      name: `${source.name} (Copy)`,
      slug: `${source.slug}-copy-${suffix.toLowerCase()}`,
      sku: `${source.sku}-${suffix}`,
      isPublished: false,
      vendorActive: true,
      approvalStatus: 'PENDING',
      moderationReason: null,
      isFeatured: false,
      salesCount: 0,
      ratingAvg: 0,
    });

    const variants = await this.variantModel.find({ productId }).lean();
    if (variants.length > 0) {
      await this.variantModel.insertMany(
        variants.map((v, idx) => {
          const { _id: _vid, ...vRest } = v as unknown as Record<string, unknown>;
          return {
            ...vRest,
            productId: created.id,
            sku: `${v.sku}-${suffix}-${idx + 1}`,
          };
        }),
      );
    }

    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    return created;
  }

  async deleteVendorProduct(user: RequestUserContext, productId: string) {
    const product = await this.productModel.findById(productId);
    if (!product) throw new NotFoundException('Product not found');
    assertVendorTenantIsolation(user, product.vendorId, false);

    if (product.approvalStatus === 'APPROVED' && product.isPublished) {
      product.isPublished = false;
      product.vendorActive = false;
      await product.save();
      await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
      return { deleted: false, archived: true, productId };
    }

    await this.variantModel.deleteMany({ productId });
    await this.productModel.deleteOne({ _id: productId });
    await this.redis.invalidatePrefix('catalog:').catch(() => undefined);
    return { deleted: true, archived: false, productId };
  }
}
