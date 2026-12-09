import { ForbiddenException } from '@nestjs/common';
import { RequestUserContext, UserRole } from '@app/common';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import { CatalogService } from './catalog.service';

describe('CatalogService (Dynamic Variants & Vendor Tenant Isolation)', () => {
  it('blocks Vendor B from adding variants or modifying Vendor A products', async () => {
    const productModel = {
      findById: jest.fn().mockResolvedValue({
        id: 'prod-a',
        vendorId: 'vendor-a',
        storeId: 'store-a',
      }),
    };
    const variantModel = { create: jest.fn() };
    const redis = { invalidatePrefix: jest.fn().mockResolvedValue(1) } as unknown as RedisService;
    const rabbitmq = { publish: jest.fn() } as unknown as RabbitmqService;

    const service = new CatalogService(
      {} as never,
      {} as never,
      productModel as never,
      variantModel as never,
      redis,
      rabbitmq,
    );

    const vendorB: RequestUserContext = {
      userId: 'u-b',
      email: 'b@vendor.np',
      role: UserRole.VENDOR,
      permissions: [],
      vendorId: 'vendor-b',
    };

    await expect(
      service.addVariant(vendorB, 'prod-a', {
        sku: 'SKU-B',
        variantName: 'Blue XL',
        attributes: { color: 'Blue', size: 'XL' },
        originalPrice: 1200,
        sellingPrice: 999,
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
