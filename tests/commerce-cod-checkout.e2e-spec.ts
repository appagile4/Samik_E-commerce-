import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuthenticationModule, JwtAuthGuard } from '@app/authentication';
import { AuthorizationModule, RbacGuard } from '@app/authorization';
import { UserRole } from '@app/common';
import { AllExceptionsFilter } from '@app/exception-handling';
import { createGlobalValidationPipe } from '@app/validation';
import { CartPricingService } from '../apps/commerce-service/src/cart-pricing.service';
import { CodEligibilityService } from '../apps/commerce-service/src/cod-eligibility.service';
import { CommerceController } from '../apps/commerce-service/src/commerce.controller';
import { CommerceService } from '../apps/commerce-service/src/commerce.service';
import {
  Cart,
  Coupon,
  PlatformSettings,
  Wishlist,
} from '../apps/commerce-service/src/schemas/commerce.schemas';

describe('Multi-Vendor Cart & Nepal COD Checkout Quote (E2E)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const mockCartDoc = {
    customerId: 'cust-np-1',
    appliedCouponCode: null,
    items: [
      {
        productId: 'prod-1',
        variantId: 'var-1',
        vendorId: 'vendor-grocery',
        storeId: 'store-patan',
        categoryId: 'groceries',
        productTitle: 'Mustang Apples 1kg',
        variantLabel: '1kg Pack',
        sku: 'APL-1KG',
        quantity: 2,
        unitMrp: 400,
        unitSellingPrice: 350,
        taxRatePct: 0,
        storeLat: 27.671,
        storeLng: 85.318,
      },
      {
        productId: 'prod-2',
        variantId: 'var-2',
        vendorId: 'vendor-electronics',
        storeId: 'store-newroad',
        categoryId: 'electronics',
        productTitle: 'USB-C Cable',
        variantLabel: '1m Black',
        sku: 'CBL-1M',
        quantity: 1,
        unitMrp: 600,
        unitSellingPrice: 500,
        taxRatePct: 13,
        storeLat: 27.703,
        storeLng: 85.311,
      },
    ],
  };

  const mockSettings = {
    key: 'GLOBAL_SETTINGS',
    general: { platformName: 'Shopixo Nepal', currency: 'NPR', timezone: 'Asia/Kathmandu' },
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
      maxDistanceKm: 10,
      maxOrderAmount: 5000,
      maxItemPrice: 5000,
      restrictedVendorIds: [],
      restrictedCategoryIds: [],
      restrictedCustomerIds: [],
      allowedZones: [],
    },
  };

  beforeAll(async () => {
    process.env.SKIP_INFRA_CONNECT = 'true';

    const modRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: 'test-jwt-access-secret-min-32-characters',
              JWT_ACCESS_EXPIRY: '15m',
              INTERNAL_SERVICE_SECRET: 'test-internal-hmac-secret-123456',
              ROUTING_OSRM_BASE_URL: '',
            }),
          ],
        }),
        AuthenticationModule,
        AuthorizationModule,
      ],
      controllers: [CommerceController],
      providers: [
        CodEligibilityService,
        CommerceService,
        {
          provide: CartPricingService,
          useValue: { price: jest.fn((items: unknown[]) => Promise.resolve(items)) },
        },
        {
          provide: getModelToken(Cart.name),
          useValue: {
            findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(mockCartDoc) }),
          },
        },
        { provide: getModelToken(Wishlist.name), useValue: {} },
        { provide: getModelToken(Coupon.name), useValue: { findOne: jest.fn() } },
        {
          provide: getModelToken(PlatformSettings.name),
          useValue: { findOne: jest.fn().mockResolvedValue(mockSettings) },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RbacGuard },
      ],
    }).compile();

    app = modRef.createNestApplication();
    app.useGlobalPipes(createGlobalValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    jwtService = modRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('groups multi-vendor cart by vendor+store and allows COD inside 10km & <=NPR 5000', async () => {
    const token = await jwtService.signAsync(
      { userId: 'cust-np-1', email: 'c@shopixo.com.np', role: UserRole.CUSTOMER, permissions: [] },
      { secret: 'test-jwt-access-secret-min-32-characters' },
    );

    const cartRes = await request(app.getHttpServer())
      .get('/cart')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(cartRes.body.vendorGroups).toHaveLength(2);

    const quoteRes = await request(app.getHttpServer())
      .post('/checkout/quote')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerLat: 27.69,
        customerLng: 85.315,
        deliveryZone: 'Kathmandu',
        paymentMethod: 'COD',
      })
      .expect(201);

    expect(quoteRes.body.codEligibility.codEligible).toBe(true);
    expect(quoteRes.body.availablePaymentMethods).toContain('COD');
    expect(quoteRes.body.suborders).toHaveLength(2);
    expect(quoteRes.body.currency).toBe('NPR');
  });

  it('blocks COD checkout when customer is beyond 10km while keeping online methods available', async () => {
    const token = await jwtService.signAsync(
      { userId: 'cust-np-1', email: 'c@shopixo.com.np', role: UserRole.CUSTOMER, permissions: [] },
      { secret: 'test-jwt-access-secret-min-32-characters' },
    );

    // Bhaktapur (beyond 10 km, inside the 25 km delivery limit) with COD selected -> 400 COD_NOT_ELIGIBLE
    const codDenied = await request(app.getHttpServer())
      .post('/checkout/quote')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerLat: 27.671,
        customerLng: 85.44,
        paymentMethod: 'COD',
      })
      .expect(400);
    expect(codDenied.body.errorCode).toBe('COD_NOT_ELIGIBLE');

    // Selecting ESEWA for same distant address succeeds cleanly (delivery NOT blocked)
    const prepaidQuote = await request(app.getHttpServer())
      .post('/checkout/quote')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerLat: 27.671,
        customerLng: 85.44,
        paymentMethod: 'ESEWA',
      })
      .expect(201);
    expect(prepaidQuote.body.codEligibility.codEligible).toBe(false);
    expect(prepaidQuote.body.availablePaymentMethods).toEqual(['ESEWA', 'KHALTI', 'FONEPAY']);
  });
});
