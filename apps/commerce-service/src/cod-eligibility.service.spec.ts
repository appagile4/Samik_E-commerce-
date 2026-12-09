import { ConfigService } from '@nestjs/config';
import Decimal from 'decimal.js';
import { CodEligibilityService, CodRulesConfig } from './cod-eligibility.service';

describe('CodEligibilityService (Nepal COD Rules)', () => {
  const configService = {
    get: jest.fn((_k: string, fallback: string) => fallback),
  } as unknown as ConfigService;

  const service = new CodEligibilityService(configService);

  const defaultRules: CodRulesConfig = {
    globalEnabled: true,
    temporarySuspended: false,
    maxDistanceKm: 10,
    maxOrderAmount: 5000,
    maxItemPrice: 5000,
    restrictedVendorIds: [],
    restrictedCategoryIds: [],
    restrictedCustomerIds: [],
    allowedZones: [],
  };

  beforeEach(() => {
    process.env.SKIP_INFRA_CONNECT = 'true';
  });

  it('allows COD when all stores are within 10 km and order <= NPR 5,000', async () => {
    const result = await service.evaluateCartCodEligibility({
      customerId: 'cust-1',
      customerLat: 27.705,
      customerLng: 85.324,
      totalPayableWithoutCodFee: new Decimal(2450),
      shipments: [
        {
          vendorId: 'v-1',
          storeId: 's-1',
          storeLat: 27.69,
          storeLng: 85.31,
          items: [{ categoryId: 'grocery', unitSellingPrice: 1200 }],
        },
      ],
      rules: defaultRules,
    });

    expect(result.codEligible).toBe(true);
    expect(result.reasons).toHaveLength(0);
    expect(result.userMessage).toBeNull();
  });

  it('disables COD (not delivery) when store distance exceeds 10 km', async () => {
    // Kathmandu center to Dhulikhel (~24 km)
    const result = await service.evaluateCartCodEligibility({
      customerId: 'cust-1',
      customerLat: 27.6253,
      customerLng: 85.5561,
      totalPayableWithoutCodFee: new Decimal(1500),
      shipments: [
        {
          vendorId: 'v-1',
          storeId: 's-ktm',
          storeLat: 27.7172,
          storeLng: 85.324,
          items: [{ categoryId: 'grocery', unitSellingPrice: 1500 }],
        },
      ],
      rules: defaultRules,
    });

    expect(result.codEligible).toBe(false);
    expect(result.userMessage).toContain('Cash on Delivery is not available');
    expect(result.reasons.some((r) => r.includes('10 km COD limit'))).toBe(true);
  });

  it('disables COD when order amount exceeds NPR 5,000 or single item exceeds NPR 5,000', async () => {
    const result = await service.evaluateCartCodEligibility({
      customerId: 'cust-1',
      customerLat: 27.7172,
      customerLng: 85.324,
      totalPayableWithoutCodFee: new Decimal(6200),
      shipments: [
        {
          vendorId: 'v-1',
          storeId: 's-1',
          storeLat: 27.715,
          storeLng: 85.32,
          items: [{ categoryId: 'electronics', unitSellingPrice: 6000 }],
        },
      ],
      rules: defaultRules,
    });

    expect(result.codEligible).toBe(false);
    expect(result.reasons.some((r) => r.includes('maximum COD limit of NPR 5000'))).toBe(true);
    expect(result.reasons.some((r) => r.includes('single-item COD limit of NPR 5000'))).toBe(true);
  });

  it('disables COD when any vendor in a multi-vendor cart exceeds distance or is restricted', async () => {
    const result = await service.evaluateCartCodEligibility({
      customerId: 'cust-1',
      customerLat: 27.7172,
      customerLng: 85.324,
      totalPayableWithoutCodFee: new Decimal(1800),
      shipments: [
        {
          vendorId: 'v-near',
          storeId: 's-near',
          storeLat: 27.71,
          storeLng: 85.32,
          items: [{ categoryId: 'grocery', unitSellingPrice: 900 }],
        },
        {
          vendorId: 'v-restricted',
          storeId: 's-restricted',
          storeLat: 27.712,
          storeLng: 85.322,
          items: [{ categoryId: 'pharmacy', unitSellingPrice: 900 }],
        },
      ],
      rules: {
        ...defaultRules,
        restrictedVendorIds: ['v-restricted'],
      },
    });

    expect(result.codEligible).toBe(false);
    expect(result.reasons.some((r) => r.includes('does not support Cash on Delivery'))).toBe(true);
  });
});
