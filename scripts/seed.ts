import 'dotenv/config';
import { Prisma, PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import Redis from 'ioredis';
import mongoose from 'mongoose';
import { NEPAL_DEFAULTS, ROLE_DEFAULT_PERMISSIONS, UserRole } from '../libs/common/src';
import {
  CATEGORY_IMAGES,
  SEED_BRANDS,
  SEED_CATEGORIES,
  SEED_PRODUCTS,
  SEED_SHOPS,
  SEED_SUBCATEGORIES,
} from './seed-marketplace-data';

interface SeededVariantRef {
  vendorId: string;
  storeId: string;
  productId: string;
  variantId: string;
  sku: string;
}

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function inferSubcategorySlug(categorySlug: string, name: string, tags: string[]): string | null {
  const joined = `${name} ${tags.join(' ')}`.toLowerCase();
  switch (categorySlug) {
    case 'electronics':
      if (/phone|smartphone|5g|mobile|charger|power bank|powerbank/.test(joined)) {
        return 'mobiles-smartphones';
      }
      if (/watch|earbud|headphone|speaker|audio|anc/.test(joined)) {
        return 'audio-smartwatches';
      }
      return 'laptops-accessories';
    case 'clothing':
      if (/shoe|boot|sneaker|bag|backpack|sandal|belt/.test(joined)) {
        return 'footwear-bags';
      }
      if (/kurta|saree|pashmina|shawl|women|dress|scarp/.test(joined)) {
        return 'womens-fashion';
      }
      return 'mens-fashion';
    case 'sports-outdoors':
      return /trek|tent|camp|backpack|mountain|pole|jacket|hiking/.test(joined)
        ? 'trekking-camping'
        : 'fitness-sportswear';
    case 'cosmetics':
      return /lip|makeup|perfume|fragrance|mascara|foundation/.test(joined)
        ? 'makeup-fragrance'
        : 'skincare-serums';
    case 'home-kitchen':
      return /wood|lamp|decor|rug|cushion|table|chair/.test(joined)
        ? 'furniture-decor'
        : 'kitchen-appliances';
    case 'groceries':
      return /tea|coffee|matcha/.test(joined) ? 'organic-tea-coffee' : 'pantry-dry-fruits';
    case 'pharmacy':
      return /thermometer|oximeter|monitor|device|bp|aid/.test(joined)
        ? 'medical-devices-care'
        : 'vitamins-immunity';
    case 'books-stationery':
      return /pen|marker|notebook|paint|art|office|journal/.test(joined)
        ? 'office-art-supplies'
        : 'literature-academic';
    default:
      return null;
  }
}

async function seedPostgresDefaults(prisma: PrismaClient): Promise<boolean> {
  try {
    await prisma.$connect();
  } catch (err) {
    console.warn(
      `[seed] PostgreSQL unavailable (${(err as Error).message.split('\n')[0]}); skipping SQL defaults & inventory`,
    );
    return false;
  }

  console.log('==> Seeding PostgreSQL financial & rule defaults...');

  const existingCommission = await prisma.commissionConfig.findFirst({
    where: { scopeType: 'GLOBAL', isActive: true },
  });
  if (!existingCommission) {
    await prisma.commissionConfig.create({
      data: {
        scopeType: 'GLOBAL',
        commissionType: 'PERCENTAGE',
        rateValue: new Prisma.Decimal(process.env.DEFAULT_PLATFORM_COMMISSION_PERCENT || '10'),
        isActive: true,
        updatedBy: 'SEED_SCRIPT',
      },
    });
  }

  const existingFareRule = await prisma.deliveryFareRule.findFirst({ where: { isActive: true } });
  if (!existingFareRule) {
    await prisma.deliveryFareRule.create({
      data: {
        name: 'Kathmandu Valley Default Nepal Fare Rule',
        isActive: true,
        baseEarning: new Prisma.Decimal(40),
        minGuaranteedEarning: new Prisma.Decimal(50),
        pickupAllowance: new Prisma.Decimal(10),
        completionIncentive: new Prisma.Decimal(10),
        waitingPerMinRate: new Prisma.Decimal(2),
        multiOrderBonus: new Prisma.Decimal(20),
        dayStartTime: '06:00',
        dayEndTime: '21:00',
        nightStartTime: '21:00',
        nightEndTime: '06:00',
        nightBonus: new Prisma.Decimal(35),
        nightMultiplier: new Prisma.Decimal(1.25),
        weekendBonus: new Prisma.Decimal(20),
        holidayBonus: new Prisma.Decimal(40),
        peakHourBonus: new Prisma.Decimal(15),
        distanceSlabsJson: [
          { minKm: 0, maxKm: 2, perKmRate: 10, flatBonus: 0 },
          { minKm: 2, maxKm: 5, perKmRate: 15, flatBonus: 10 },
          { minKm: 5, maxKm: 10, perKmRate: 22, flatBonus: 25 },
          { minKm: 10, maxKm: 999, perKmRate: 30, flatBonus: 40 },
        ],
        createdBy: 'SEED_SCRIPT',
      },
    });
  }

  const existingReturnPolicy = await prisma.returnPolicyConfig.findFirst({
    where: { scopeType: 'GLOBAL', isActive: true },
  });
  if (!existingReturnPolicy) {
    await prisma.returnPolicyConfig.create({
      data: {
        scopeType: 'GLOBAL',
        scopeId: null,
        returnWindowDays: 7,
        isReturnable: true,
        replacementAllowed: true,
        exchangeAllowed: true,
        evidenceRequired: false,
        restockingFeePct: new Prisma.Decimal(0),
        allowedReasons: [
          'DAMAGED_ON_ARRIVAL',
          'DEFECTIVE_PRODUCT',
          'WRONG_ITEM_DELIVERED',
          'SIZE_FIT_ISSUE',
          'NOT_AS_DESCRIBED',
        ],
        exclusionsNote: 'Consumables and hygiene seals must remain unopened for hygiene returns.',
        isActive: true,
        updatedBy: 'SEED_SCRIPT',
      },
    });
  }

  const publishedCount = await prisma.policyDocumentVersion.count({
    where: { status: 'PUBLISHED' },
  });
  if (publishedCount === 0) {
    const now = new Date();
    await prisma.policyDocumentVersion.createMany({
      data: [
        {
          policyType: 'CUSTOMER_TERMS',
          version: '1.0.0',
          title: 'Customer Terms & Conditions',
          summary: 'Marketplace terms governing customer orders, payments, and Nepal deliveries.',
          contentMarkdown:
            'By placing orders on Samik Shopping / Shopixo Nepal, you agree to accurate delivery contact details, verified payment completion (eSewa, Khalti, Fonepay, Razorpay, or eligible COD up to NPR 5,000 within 10km), and standard 7-day inspection protections.',
          targetRoles: ['CUSTOMER'],
          effectiveDate: now,
          status: 'PUBLISHED',
          requiresReconsent: false,
          publishedBy: 'SEED_SCRIPT',
          publishedAt: now,
          createdBy: 'SEED_SCRIPT',
        },
        {
          policyType: 'RETURNS_REFUNDS_POLICY',
          version: '1.0.0',
          title: 'Returns, Replacements & Refund Policy',
          summary: '7-day return, variant exchange, and original-method or wallet refund rules.',
          contentMarkdown:
            'Delivered items may be requested for return, replacement, or size/variant exchange within 7 days of delivery unless marked non-returnable. Approved requests schedule reverse pickup and process refunds to original gateway or wallet upon QC verification.',
          targetRoles: ['CUSTOMER'],
          effectiveDate: now,
          status: 'PUBLISHED',
          requiresReconsent: false,
          publishedBy: 'SEED_SCRIPT',
          publishedAt: now,
          createdBy: 'SEED_SCRIPT',
        },
        {
          policyType: 'PRIVACY_POLICY',
          version: '1.0.0',
          title: 'Privacy & Data Protection Policy',
          summary: 'How customer profile, address GPS coordinates, and order records are secured.',
          contentMarkdown:
            'Customer profile details, ward-level delivery addresses, and GPS pins are encrypted in transit and shared strictly with assigned sellers and verified delivery partners solely to fulfill orders and returns.',
          targetRoles: ['CUSTOMER'],
          effectiveDate: now,
          status: 'PUBLISHED',
          requiresReconsent: false,
          publishedBy: 'SEED_SCRIPT',
          publishedAt: now,
          createdBy: 'SEED_SCRIPT',
        },
      ],
    });
  }

  return true;
}

async function seedPostgresInventory(
  prisma: PrismaClient,
  variants: SeededVariantRef[],
): Promise<void> {
  console.log(`==> Syncing ${variants.length} variant inventory rows to PostgreSQL...`);
  for (const item of variants) {
    await prisma.inventory.upsert({
      where: {
        storeId_variantId: {
          storeId: item.storeId,
          variantId: item.variantId,
        },
      },
      create: {
        vendorId: item.vendorId,
        storeId: item.storeId,
        productId: item.productId,
        variantId: item.variantId,
        sku: item.sku,
        stockQty: 50,
        reservedQty: 0,
        lowStockThreshold: 5,
      },
      update: {
        sku: item.sku,
      },
    });
  }
}

async function clearCatalogCache(): Promise<void> {
  const host = process.env.REDIS_HOST || '127.0.0.1';
  const port = Number(process.env.REDIS_PORT || 6379);
  const password = process.env.REDIS_PASSWORD || undefined;
  const db = Number(process.env.REDIS_DB || 0);

  const redis = new Redis({
    host,
    port,
    password,
    db,
    lazyConnect: true,
    connectTimeout: 2000,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
  });
  redis.on('error', () => undefined);

  try {
    await redis.connect();
    const keys = await redis.keys('catalog:*');
    if (keys.length > 0) {
      await redis.del(...keys);
      console.log(`==> Cleared ${keys.length} cached catalog Redis key(s)`);
    }
  } catch {
    // Non-fatal if Redis is offline during offline seed
  } finally {
    await redis.quit().catch(() => redis.disconnect());
  }
}

async function runSeed() {
  const prisma = new PrismaClient();
  const pgReady = await seedPostgresDefaults(prisma);

  console.log('==> Connecting to MongoDB for Shopixo Nepal marketplace seed...');
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) throw new Error('MONGODB_URI must be set');
  await mongoose.connect(mongoUri);
  const db = mongoose.connection.db;
  if (!db) throw new Error('MongoDB connection missing db handle');

  const now = new Date();
  const superAdminEmail = process.env.SEED_SUPERADMIN_EMAIL || 'superadmin@shopixo.com.np';
  const superAdminPass = process.env.SEED_SUPERADMIN_PASSWORD || 'ChangeMe!SuperAdmin2026';
  const superAdminHash = await bcrypt.hash(superAdminPass, 12);
  const vendorHash = await bcrypt.hash(
    process.env.SEED_VENDOR_PASSWORD || 'ShopixoVendor!2026',
    10,
  );
  const customerHash = await bcrypt.hash(
    process.env.SEED_CUSTOMER_PASSWORD || 'ShopixoCustomer!2026',
    10,
  );

  await db.collection('identity_users').updateOne(
    { email: superAdminEmail },
    {
      $setOnInsert: {
        email: superAdminEmail,
        passwordHash: superAdminHash,
        fullName: 'Shopixo Nepal Superadmin',
        phone: '+9779800000001',
        role: UserRole.SUPER_ADMIN,
        permissions: ROLE_DEFAULT_PERMISSIONS[UserRole.SUPER_ADMIN],
        emailVerified: true,
        phoneVerified: true,
        isActive: true,
        isSuspended: false,
        failedLoginAttempts: 0,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true },
  );

  await db.collection('identity_users').updateOne(
    { email: 'customer@shopixo.com.np' },
    {
      $setOnInsert: {
        email: 'customer@shopixo.com.np',
        passwordHash: customerHash,
        fullName: 'Aarav Adhikari',
        phone: '+9779800000099',
        role: UserRole.CUSTOMER,
        permissions: ROLE_DEFAULT_PERMISSIONS[UserRole.CUSTOMER],
        emailVerified: true,
        phoneVerified: true,
        isActive: true,
        isSuspended: false,
        failedLoginAttempts: 0,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true },
  );

  await db.collection('commerce_platform_settings').updateOne(
    { key: 'GLOBAL_SETTINGS' },
    {
      $setOnInsert: {
        key: 'GLOBAL_SETTINGS',
        general: {
          platformName: 'Shopixo Nepal',
          currency: NEPAL_DEFAULTS.CURRENCY,
          timezone: NEPAL_DEFAULTS.TIMEZONE,
          country: NEPAL_DEFAULTS.COUNTRY,
          callingCode: NEPAL_DEFAULTS.CALLING_CODE,
          maintenanceMode: false,
        },
        checkout: {
          baseDeliveryFee: 60,
          perKmDeliveryFee: 12,
          packagingFee: 10,
          platformServiceFee: 15,
          defaultVatPercent: 13,
          codFee: 20,
        },
        cod: {
          globalEnabled: true,
          temporarySuspended: false,
          maxDistanceKm: NEPAL_DEFAULTS.DEFAULT_COD_MAX_DISTANCE_KM,
          maxOrderAmount: NEPAL_DEFAULTS.DEFAULT_COD_MAX_ORDER_AMOUNT,
          maxItemPrice: NEPAL_DEFAULTS.DEFAULT_COD_MAX_ITEM_AMOUNT,
          restrictedVendorIds: [],
          restrictedCategoryIds: [],
          restrictedCustomerIds: [],
          allowedZones: [],
        },
        updatedBy: 'SEED_SCRIPT',
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true },
  );

  console.log(
    `==> Seeding ${SEED_CATEGORIES.length} categories, ${SEED_SUBCATEGORIES.length} subcategories & ${SEED_BRANDS.length} brands...`,
  );
  const categoryIdBySlug = new Map<string, string>();
  const categoryNameBySlug = new Map<string, string>();
  for (const cat of SEED_CATEGORIES) {
    const doc = await db.collection('catalog_categories').findOneAndUpdate(
      { slug: cat.slug },
      {
        $set: {
          name: cat.name,
          restrictedLicenseRequired: cat.restrictedLicenseRequired,
          codAllowed: cat.codAllowed,
          isActive: true,
          updatedAt: now,
        },
        $setOnInsert: {
          slug: cat.slug,
          parentCategoryId: null,
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (!doc) throw new Error(`Failed to upsert category ${cat.slug}`);
    categoryIdBySlug.set(cat.slug, String(doc._id));
    categoryNameBySlug.set(cat.slug, cat.name);
  }

  for (const sub of SEED_SUBCATEGORIES) {
    const parentId = categoryIdBySlug.get(sub.parentSlug);
    if (!parentId) throw new Error(`Missing parent category slug ${sub.parentSlug}`);
    const doc = await db.collection('catalog_categories').findOneAndUpdate(
      { slug: sub.slug },
      {
        $set: {
          name: sub.name,
          parentCategoryId: parentId,
          restrictedLicenseRequired: sub.parentSlug === 'pharmacy',
          codAllowed: sub.codAllowed,
          isActive: true,
          updatedAt: now,
        },
        $setOnInsert: {
          slug: sub.slug,
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (!doc) throw new Error(`Failed to upsert subcategory ${sub.slug}`);
    categoryIdBySlug.set(sub.slug, String(doc._id));
    categoryNameBySlug.set(sub.slug, sub.name);
  }

  const brandIdBySlug = new Map<string, string>();
  const brandNameBySlug = new Map<string, string>();
  for (const brand of SEED_BRANDS) {
    const mappedCategoryIds = (brand.categorySlugs || [])
      .map((cSlug) => categoryIdBySlug.get(cSlug))
      .filter((id): id is string => Boolean(id));
    const doc = await db.collection('catalog_brands').findOneAndUpdate(
      { slug: brand.slug },
      {
        $set: {
          name: brand.name,
          categoryIds: mappedCategoryIds,
          logoUrl: brand.logoUrl ?? null,
          isActive: true,
          updatedAt: now,
        },
        $setOnInsert: { slug: brand.slug, createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (!doc) throw new Error(`Failed to upsert brand ${brand.slug}`);
    brandIdBySlug.set(brand.slug, String(doc._id));
    brandNameBySlug.set(brand.slug, brand.name);
  }

  console.log(`==> Seeding ${SEED_SHOPS.length} verified Nepali vendors & stores...`);
  const shopContextByKey = new Map<string, { vendorId: string; storeId: string }>();
  for (const shop of SEED_SHOPS) {
    const ownerDoc = await db.collection('identity_users').findOneAndUpdate(
      { email: shop.email },
      {
        $set: {
          fullName: shop.ownerName,
          phone: shop.phone,
          role: UserRole.VENDOR,
          permissions: ROLE_DEFAULT_PERMISSIONS[UserRole.VENDOR],
          emailVerified: true,
          phoneVerified: true,
          isActive: true,
          isSuspended: false,
          updatedAt: now,
        },
        $setOnInsert: {
          email: shop.email,
          passwordHash: vendorHash,
          failedLoginAttempts: 0,
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (!ownerDoc) throw new Error(`Failed to upsert vendor user ${shop.email}`);
    const ownerUserId = String(ownerDoc._id);

    const vendorDoc = await db.collection('vendors').findOneAndUpdate(
      { ownerUserId },
      {
        $set: {
          businessName: shop.businessName,
          legalBusinessName: shop.legalBusinessName,
          panNumber: shop.panNumber,
          vatNumber: shop.vatNumber,
          approvedCategories: shop.approvedCategories,
          isApproved: true,
          isActive: true,
          isSuspended: false,
          suspensionReason: null,
          codAllowed: shop.codAllowed,
          ratingAvg: shop.ratingAvg,
          ratingCount: shop.ratingCount,
          updatedAt: now,
        },
        $setOnInsert: { ownerUserId, createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (!vendorDoc) throw new Error(`Failed to upsert vendor ${shop.businessName}`);
    const vendorId = String(vendorDoc._id);

    await db
      .collection('identity_users')
      .updateOne({ _id: ownerDoc._id }, { $set: { vendorId, updatedAt: now } });

    const primaryCat = shop.approvedCategories[0] || 'groceries';
    const storeHero = (CATEGORY_IMAGES[primaryCat] || CATEGORY_IMAGES.groceries)[0];

    const storeDoc = await db.collection('vendor_stores').findOneAndUpdate(
      { slug: shop.slug },
      {
        $set: {
          vendorId,
          shopName: shop.shopName,
          province: shop.province,
          district: shop.district,
          municipality: shop.municipality,
          wardNumber: shop.wardNumber,
          street: shop.street,
          landmark: shop.landmark,
          latitude: shop.latitude,
          longitude: shop.longitude,
          openingTime: shop.openingTime,
          closingTime: shop.closingTime,
          weeklyClosingDays: [],
          storeImages: [storeHero],
          isActive: true,
          isPrimaryBranch: true,
          updatedAt: now,
        },
        $setOnInsert: { slug: shop.slug, createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (!storeDoc) throw new Error(`Failed to upsert store ${shop.shopName}`);
    shopContextByKey.set(shop.key, { vendorId, storeId: String(storeDoc._id) });
  }

  console.log(`==> Seeding ${SEED_PRODUCTS.length} marketplace products & 200 variants...`);
  const seededVariants: SeededVariantRef[] = [];

  for (let i = 0; i < SEED_PRODUCTS.length; i += 1) {
    const p = SEED_PRODUCTS[i];
    const shopCtx = shopContextByKey.get(p.shopKey);
    const categoryId = categoryIdBySlug.get(p.categorySlug);
    const brandId = brandIdBySlug.get(p.brandSlug) ?? null;
    if (!shopCtx || !categoryId) {
      throw new Error(`Invalid shopKey (${p.shopKey}) or categorySlug (${p.categorySlug})`);
    }

    const catImgs = CATEGORY_IMAGES[p.categorySlug] || CATEGORY_IMAGES.groceries;
    const mainImageUrl = catImgs[i % catImgs.length];
    const altImageUrl = catImgs[(i + 1) % catImgs.length];
    const galleryImageUrls =
      mainImageUrl === altImageUrl ? [mainImageUrl] : [mainImageUrl, altImageUrl];
    const slug = `${toSlug(p.name)}-${p.sku.toLowerCase()}`;
    const brandName = brandNameBySlug.get(p.brandSlug) || 'Shopixo Partner';
    const categoryName = categoryNameBySlug.get(p.categorySlug) || p.categorySlug;
    const subSlug = inferSubcategorySlug(p.categorySlug, p.name, p.tags);
    const subcategoryId = subSlug ? (categoryIdBySlug.get(subSlug) ?? null) : null;

    const productDoc = await db.collection('catalog_products').findOneAndUpdate(
      { slug },
      {
        $set: {
          vendorId: shopCtx.vendorId,
          storeId: shopCtx.storeId,
          name: p.name,
          sku: p.sku,
          barcode: null,
          description: `${p.shortDescription} Supplied directly by an approved Shopixo Nepal merchant with verified quality packaging and fast ward-level delivery across Nepal.`,
          shortDescription: p.shortDescription,
          categoryId,
          subcategoryId,
          brandId,
          specifications: {
            Brand: brandName,
            Category: categoryName,
            Weight: `${p.weightGrams} g`,
            Warranty:
              p.categorySlug === 'electronics'
                ? '1 Year Official Nepal Warranty'
                : 'Authentic Sealed Pack',
          },
          tags: p.tags,
          mainImageUrl,
          galleryImageUrls,
          videoUrl: null,
          basePrice: p.basePrice,
          discountPrice: p.discountPrice,
          taxClassification: 'STANDARD_VAT',
          minPurchaseQty: 1,
          maxPurchaseQty: 20,
          isPublished: true,
          vendorActive: true,
          approvalStatus: 'APPROVED',
          moderationReason: null,
          isFeatured: p.isFeatured,
          ratingAvg: p.ratingAvg,
          salesCount: p.salesCount,
          seoTitle: `${p.name} | Shopixo Nepal`,
          seoDescription: p.shortDescription,
          updatedAt: now,
        },
        $setOnInsert: { slug, createdAt: now },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (!productDoc) throw new Error(`Failed to upsert product ${p.sku}`);
    const productId = String(productDoc._id);

    const variantSpecs = [
      {
        suffix: 'A',
        label: p.variantValues[0],
        originalPrice: p.basePrice,
        sellingPrice: p.discountPrice ?? p.basePrice,
        discountPrice: p.discountPrice,
        weightGrams: p.weightGrams,
      },
      {
        suffix: 'B',
        label: p.variantValues[1],
        originalPrice: Math.round(p.basePrice * 1.35),
        sellingPrice: p.discountPrice
          ? Math.round(p.discountPrice * 1.35)
          : Math.round(p.basePrice * 1.35),
        discountPrice: p.discountPrice ? Math.round(p.discountPrice * 1.35) : null,
        weightGrams: Math.round(p.weightGrams * 1.4),
      },
    ];

    for (const v of variantSpecs) {
      const variantSku = `${p.sku}-${v.suffix}`;
      const variantDoc = await db.collection('catalog_product_variants').findOneAndUpdate(
        { sku: variantSku },
        {
          $set: {
            productId,
            vendorId: shopCtx.vendorId,
            storeId: shopCtx.storeId,
            variantName: v.label,
            attributes: { [p.variantAxis]: v.label },
            originalPrice: v.originalPrice,
            sellingPrice: v.sellingPrice,
            discountPrice: v.discountPrice,
            images: galleryImageUrls,
            barcode: null,
            weightGrams: v.weightGrams,
            dimensionsCm: { length: 18, width: 12, height: 8 },
            isAvailable: true,
            status: 'ACTIVE',
            updatedAt: now,
          },
          $setOnInsert: { sku: variantSku, createdAt: now },
        },
        { upsert: true, returnDocument: 'after' },
      );
      if (variantDoc) {
        seededVariants.push({
          vendorId: shopCtx.vendorId,
          storeId: shopCtx.storeId,
          productId,
          variantId: String(variantDoc._id),
          sku: variantSku,
        });
      }
    }
  }

  if (pgReady) {
    await seedPostgresInventory(prisma, seededVariants);
  }

  await clearCatalogCache();

  const [storeCount, productCount, variantCount, categoryCount, brandCount] = await Promise.all([
    db.collection('vendor_stores').countDocuments({ isActive: true }),
    db
      .collection('catalog_products')
      .countDocuments({ approvalStatus: 'APPROVED', isPublished: true }),
    db.collection('catalog_product_variants').countDocuments({ status: 'ACTIVE' }),
    db.collection('catalog_categories').countDocuments({ isActive: true }),
    db.collection('catalog_brands').countDocuments({ isActive: true }),
  ]);

  console.log(
    `==> Seed completed cleanly! Categories=${categoryCount}, Brands=${brandCount}, ActiveStores=${storeCount}, ApprovedProducts=${productCount}, ActiveVariants=${variantCount}`,
  );

  await mongoose.disconnect();
  await prisma.$disconnect();
}

runSeed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
