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

  const customerPolicySeeds = [
    {
      policyType: 'CUSTOMER_TERMS' as const,
      version: '2.0.0',
      title: 'Samik Shopping Nepal — Customer Terms & Conditions',
      summary:
        'Terms governing customer accounts, NPR pricing, verified payments (eSewa, Khalti, Fonepay, Razorpay, eligible COD), deliveries, and self-service account deletion across all 7 provinces.',
      contentMarkdown: [
        '## 1. Welcome to Samik Shopping Nepal',
        'These Customer Terms & Conditions govern your use of the Samik Shopping website, Samik mobile application, and related marketplace services operated in Nepal. By creating a customer account or placing an order, you agree to provide accurate identity and delivery contact details.',
        '',
        '## 2. Role-Separated Accounts & Eligibility',
        '- Customer accounts are strictly for personal shopping and order management. Seller stores, Samik Delivery partners, support desks, and admin portals maintain separate authentication and access controls.',
        '- You are responsible for safeguarding your password, Email OTP codes, and signed-in sessions.',
        '',
        '## 3. Pricing, Multi-Seller Suborders & Taxes',
        '- All catalog prices and checkout totals are calculated in **Nepalese Rupees (NPR)**, clearly itemizing product subtotal, discounts, packaging or delivery fees, and applicable taxes prior to payment.',
        '- Orders spanning multiple sellers are split into individual seller fulfillment suborders so each seller packs and dispatches according to their prepared readiness window.',
        '',
        '## 4. Payments & Cash on Delivery (COD)',
        '- Samik Shopping supports **eSewa**, **Khalti**, **Fonepay**, supported card/online gateways (**Razorpay**), and **Cash on Delivery (COD)** on eligible addresses (standard hyperlocal threshold up to 10 km and NPR 5,000, subject to current marketplace configuration).',
        '- Digital payments are verified server-side with the payment gateway before an order enters fulfillment.',
        '',
        '## 5. Delivery Assignment, Handover & Inspection',
        '- Orders are dispatched via verified **Samik Delivery** riders using smart packing-aligned assignment and live tracking.',
        '- Please inspect package seals upon arrival and keep unboxing evidence if reporting transit damage or wrong-item issues.',
        '',
        '## 6. Reviews, Fair Use & Account Deletion',
        '- Verified buyers may submit honest ratings and product review photos; reviews may be moderated if abusive or fraudulent.',
        '- You may permanently delete your Customer Account anytime from **Account -> Security & Privacy** (`/account?tab=security` on web or **Account -> Delete Account** in the app) once all active orders, returns, and exchanges are closed.',
      ].join('\n'),
    },
    {
      policyType: 'RETURNS_REFUNDS_POLICY' as const,
      version: '2.0.0',
      title: 'Samik Shopping Nepal — Return, Replacement & Refund Policy',
      summary:
        'Standard 7-day return & size/variant exchange rules, reverse pickup, QC inspection, and gateway/wallet refund timelines.',
      contentMarkdown: [
        '## 1. Eligibility & Return Window',
        '- Most delivered items are eligible for return, replacement, or size/variant exchange within **7 days** of delivery (or the item-specific window displayed on the product page).',
        '- Perishable grocery items, hygiene-sealed cosmetics/innerwear, digital codes, and personalized items are non-returnable unless delivered damaged, expired, defective, or mismatched.',
        '',
        '## 2. Valid Return & Exchange Reasons',
        '- Damaged on arrival, manufacturing defect, wrong SKU/size/color delivered, missing accessories/quantity, expired product, or materially not as described.',
        '- Supporting photo or video proof is requested during submission to speed up verification.',
        '',
        '## 3. Resolution Choices (Refund, Replacement, Exchange)',
        '- **Original-Method Refund:** Credited back to eSewa, Khalti, Fonepay, Razorpay, or Samik Wallet / verified bank details (for COD orders).',
        '- **Direct Replacement:** Identical item replacement sent at zero extra shipping fee when seller stock is available.',
        '- **Variant / Size Exchange:** Select another eligible size or variant on supported products, with automatic settlement of any price difference.',
        '',
        '## 4. Reverse Pickup & Quality Check (QC)',
        '- Approved returns schedule a reverse pickup via **Samik Delivery**. Keep original tags, brand box, accessories, and free gifts intact.',
        '- Refunds are released promptly after returned items pass Quality Check (QC). Wallet refunds credit immediately upon approval; gateway/bank refunds typically reflect in **2–7 business days** depending on the provider.',
      ].join('\n'),
    },
    {
      policyType: 'PRIVACY_POLICY' as const,
      version: '2.0.0',
      title: 'Samik Shopping Nepal — Privacy & Data Protection Policy',
      summary:
        'How we collect, secure, limit, and delete customer identity, Nepal address & GPS pin data, payment references, and push notification tokens.',
      contentMarkdown: [
        '## 1. Information We Collect',
        '- **Identity Data:** Full name, verified email address, `+977` mobile number, optional profile photo, and Google/OTP sign-in metadata.',
        '- **Delivery Address & GPS Pin:** Recipient name, phone number, province/district/municipality/ward/address, landmark, pincode, and GPS coordinates strictly used for delivery routing, distance pricing, and COD eligibility.',
        '- **Order, Return & Review History:** Item details, transaction status references (card numbers/PINs are never stored by Samik), return inspection evidence, and customer product reviews.',
        '- **Device Push Tokens:** Web/Expo push tokens bound strictly to your authenticated account and role so you never receive notifications intended for another user.',
        '',
        '## 2. How We Use & Safeguard Your Data',
        '- We never sell customer personal data to third-party advertisers.',
        '- Only the minimum required delivery recipient details are shared with fulfilling sellers and assigned Samik Delivery riders while your order or return pickup is active.',
        '- Service-to-service traffic is HMAC-authenticated, passwords use cryptographic hashing, and sessions can be revoked across all devices at any time.',
        '',
        '## 3. Account Deletion & Anonymization Rights',
        '- When you initiate **Delete Account**, we verify that no active orders or open returns/replacements remain, permanently anonymize your profile (`name`, `email`, `phone`, saved addresses, cart, wishlist, OAuth links), clear push tokens, and invalidate all active sessions immediately.',
        '- Statutory order and tax/ledger records are retained strictly in anonymized compliance form.',
      ].join('\n'),
    },
    {
      policyType: 'CANCELLATION_POLICY' as const,
      version: '2.0.0',
      title: 'Samik Shopping Nepal — Order Cancellation & Shipping Policy',
      summary:
        'Pre-dispatch order cancellation, automatic inventory & prepaid refund release, hyperlocal dispatch milestones, and all-Nepal delivery tracking.',
      contentMarkdown: [
        '## 1. Pre-Dispatch Order Cancellation',
        '- You may cancel an order or individual seller suborder anytime before the seller hands it over to the rider (**Before Dispatched** stage) directly from **My Orders**.',
        '- COD orders cancel with zero fee. Prepaid orders (**eSewa, Khalti, Fonepay, Razorpay**) automatically trigger full refund initiation and release stock reservations immediately.',
        '',
        '## 2. After Dispatch / In Transit',
        '- Once scanned and handed over to a **Samik Delivery** rider (**Dispatched / Out for Delivery**), instant cancellation is closed. For eligible delivered items, submit a return or exchange request from **Order Details** within the return window.',
        '',
        '## 3. Shipping Charges, ETAs & Failed Assignment Protection',
        '- Delivery fees and estimated arrival windows reflect seller packing time plus distance-aware transit across supported zones.',
        '- If an item becomes unavailable before packing or no rider can be assigned within the dispatch window, Samik automatically cancels the affected suborder and processes a full prepaid refund.',
      ].join('\n'),
    },
  ];

  const existingPublished = await prisma.policyDocumentVersion.findMany({
    where: {
      policyType: { in: customerPolicySeeds.map((p) => p.policyType) },
      status: 'PUBLISHED',
    },
    select: { id: true, policyType: true, version: true },
  });
  const now = new Date();
  for (const policySeed of customerPolicySeeds) {
    const current = existingPublished.find((p) => p.policyType === policySeed.policyType);
    if (!current || current.version === '1.0.0') {
      if (current) {
        await prisma.policyDocumentVersion.updateMany({
          where: { policyType: policySeed.policyType, status: 'PUBLISHED' },
          data: { status: 'RETIRED' },
        });
      }
      await prisma.policyDocumentVersion.create({
        data: {
          policyType: policySeed.policyType,
          version: policySeed.version,
          title: policySeed.title,
          summary: policySeed.summary,
          contentMarkdown: policySeed.contentMarkdown,
          targetRoles: ['CUSTOMER'],
          effectiveDate: now,
          status: 'PUBLISHED',
          requiresReconsent: false,
          publishedBy: 'SEED_SCRIPT',
          publishedAt: now,
          createdBy: 'SEED_SCRIPT',
        },
      });
    }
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
