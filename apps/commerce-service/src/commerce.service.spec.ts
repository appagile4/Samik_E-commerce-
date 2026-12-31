import axios from 'axios';
import { CartPricingService } from './cart-pricing.service';
import { CodEligibilityService } from './cod-eligibility.service';
import { CommerceService } from './commerce.service';

jest.mock('axios');
const http = axios as jest.Mocked<typeof axios>;

const config = {
  get: (_key: string, fallback?: unknown) => fallback,
  getOrThrow: () => 'test-internal-secret',
};
const codRules = {
  globalEnabled: true,
  maxDistanceKm: 10,
  maxOrderAmount: 5000,
  maxItemPrice: 5000,
  restrictedVendorIds: [],
  restrictedCategoryIds: [],
  restrictedCustomerIds: [],
  allowedZones: [],
};
const user = { userId: 'c-1', email: 'c@x.np', role: 'CUSTOMER', permissions: [] } as never;
const spot = { customerLat: 27.7, customerLng: 85.32, paymentMethod: 'ESEWA' } as never;

/** v-1 costs 1000 at shop A, v-2 costs 500 at shop B. */
const catalog: Record<string, Record<string, unknown>> = {
  'v-1': { vendorId: 'A', storeId: 'st-A', categoryId: 'phones', unitSellingPrice: 1000 },
  'v-2': { vendorId: 'B', storeId: 'st-B', categoryId: 'shoes', unitSellingPrice: 500 },
};

function build(
  options: {
    coupon?: Record<string, unknown>;
    used?: object;
    gone?: string;
    distanceKm?: number;
  } = {},
) {
  const tampered = (variantId: string) => ({
    productId: `p-${variantId}`,
    variantId,
    vendorId: 'A',
    storeId: 'st-A',
    unitMrp: 1,
    unitSellingPrice: 1,
    taxRatePct: 0,
    quantity: 1,
    productTitle: variantId,
  });
  const cart = {
    customerId: 'c-1',
    items: [tampered('v-1'), tampered('v-2')],
    save: jest.fn().mockResolvedValue(undefined),
    markModified: jest.fn(),
  };
  http.post.mockImplementation((_url, body) =>
    Promise.resolve({
      data: {
        data: (body as { items: Array<{ variantId: string }> }).items.map((i) => ({
          ...i,
          available: i.variantId !== options.gone && Boolean(catalog[i.variantId]),
          unitMrp: 2000,
          taxClassification: 'STANDARD_VAT',
          ...catalog[i.variantId],
        })),
      },
    }),
  );
  http.get.mockImplementation((url) =>
    Promise.resolve({
      data: {
        data: url.includes('/stores/internal')
          ? ['A', 'B'].map((v) => ({
              storeId: `st-${v}`,
              vendorId: v,
              latitude: 27.7,
              longitude: 85.32,
              isActive: true,
            }))
          : (options.used ?? { total: 0, byCustomer: 0 }),
      },
    }),
  );
  const cartQuery = Object.assign(Promise.resolve(cart), { lean: () => Promise.resolve(cart) });
  const coupon = options.coupon && {
    code: 'SAVE',
    discountType: 'PERCENTAGE',
    value: 10,
    minCartAmount: 0,
    fundingType: 'VENDOR',
    ...options.coupon,
  };
  const cod = new CodEligibilityService(config as never);
  jest
    .spyOn(cod, 'calculateRoadDistanceKm')
    .mockResolvedValue({ distanceKm: options.distanceKm ?? 1, source: 'GEODESIC_FALLBACK' });
  const service = new CommerceService(
    { findOne: () => cartQuery } as never,
    {} as never,
    { findOne: () => Object.assign(Promise.resolve(coupon), { lean: () => coupon }) } as never,
    {
      findOne: () =>
        Promise.resolve({
          checkout: { defaultVatPercent: 13 },
          cod: codRules,
        }),
    } as never,
    cod,
    new CartPricingService(config as never),
    config as never,
  );
  return { service, cart };
}

describe('CommerceService prices and coupons', () => {
  it('charges the catalog price, whatever the saved cart says', async () => {
    const quote = await build().service.calculateCheckoutQuote(user, spot);
    expect(quote.breakdown.productSubtotal).toBe('1500.00');
    expect(quote.suborders.map((s) => s.vendorId)).toEqual(['A', 'B']);
  });

  it('ignores the price sent when adding to the cart', async () => {
    const { service, cart } = build();
    await service.addItemToCart('c-1', {
      productId: 'p-v-1',
      variantId: 'v-1',
      quantity: 2,
      unitSellingPrice: 1,
      vendorId: 'someone-else',
    });
    expect(cart.items[0]).toMatchObject({ unitSellingPrice: 1000, vendorId: 'A', quantity: 3 });
  });

  it('stops checkout when an item is no longer sold', async () => {
    await expect(
      build({ gone: 'v-2' }).service.calculateCheckoutQuote(user, spot),
    ).rejects.toMatchObject({ response: { errorCode: 'CART_ITEM_UNAVAILABLE' } });
  });

  it.each([
    [1, '72.00'],
    [11.5, '198.00'],
    [376, '200.00'],
  ])('charges each shop at most NPR 200 for delivery (%p km)', async (distanceKm, fee) => {
    const quote = await build({ distanceKm }).service.calculateCheckoutQuote(user, spot);
    expect(quote.suborders.map((s) => s.deliveryFee)).toEqual([fee, fee]);
    expect(quote.breakdown.deliveryFee).toBe((Number(fee) * 2).toFixed(2));
  });

  it('refuses shops beyond the delivery distance limit', async () => {
    const pokhara = { ...(spot as object), customerLat: 28.21, customerLng: 83.99 } as never;
    await expect(build().service.calculateCheckoutQuote(user, pokhara)).rejects.toMatchObject({
      response: { errorCode: 'DELIVERY_TOO_FAR' },
    });
    const bhaktapur = { ...(spot as object), customerLat: 27.67, customerLng: 85.43 } as never;
    await expect(build().service.calculateCheckoutQuote(user, bhaktapur)).resolves.toBeDefined();
  });

  const withCoupon = { ...(spot as object), couponCode: 'SAVE' } as never;

  it("takes a seller's coupon off that seller's items only", async () => {
    const quote = await build({ coupon: { vendorId: 'B' } }).service.calculateCheckoutQuote(
      user,
      withCoupon,
    );
    expect(quote.breakdown.couponDiscount).toBe('50.00');
    expect(quote.suborders.map((s) => s.couponDiscount)).toEqual(['0.00', '50.00']);
  });

  it('applies the category and the minimum to matching items', async () => {
    const byCategory = build({ coupon: { categoryId: 'shoes', minCartAmount: 600 } });
    await expect(byCategory.service.calculateCheckoutQuote(user, withCoupon)).rejects.toMatchObject(
      { response: { errorCode: 'COUPON_MIN_CART_NOT_MET' } },
    );
    const none = build({ coupon: { categoryId: 'toys' } });
    await expect(none.service.calculateCheckoutQuote(user, withCoupon)).rejects.toMatchObject({
      response: { errorCode: 'COUPON_NOT_APPLICABLE' },
    });
  });

  it.each([
    [{ usageLimit: 5 }, 'COUPON_USAGE_LIMIT_REACHED'],
    [{ perCustomerLimit: 1 }, 'COUPON_CUSTOMER_LIMIT_REACHED'],
  ])('respects %p', async (coupon, errorCode) => {
    const { service } = build({ coupon, used: { total: 5, byCustomer: 1 } });
    await expect(service.calculateCheckoutQuote(user, withCoupon)).rejects.toMatchObject({
      response: { errorCode },
    });
  });
});
