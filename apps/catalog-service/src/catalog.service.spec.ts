import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { RequestUserContext, UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import { CatalogService } from './catalog.service';

describe('CatalogService (Dynamic Variants, Vendor Tenant Isolation & Product Rejection)', () => {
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

  it('requires a clear reason on product rejection and publishes product details to rabbitmq', async () => {
    const productModel = {
      findByIdAndUpdate: jest.fn().mockResolvedValue({
        _id: 'prod-101',
        name: 'Wireless Earbuds Pro',
        sku: 'SKU-EAR-101',
        vendorId: 'vendor-101',
        approvalStatus: 'REJECTED',
        moderationReason: 'Missing clear product photos',
      }),
    };
    const redis = { invalidatePrefix: jest.fn().mockResolvedValue(1) } as unknown as RedisService;
    const rabbitmq = { publish: jest.fn().mockResolvedValue(undefined) } as unknown as RabbitmqService;

    const service = new CatalogService(
      {} as never,
      {} as never,
      productModel as never,
      {} as never,
      redis,
      rabbitmq,
    );

    const staffAdmin: RequestUserContext = {
      userId: 'staff-1',
      email: 'staff.admin1@shopixo.com.np',
      role: UserRole.STAFF_ADMIN,
      permissions: ['products.moderate'],
    };

    await expect(
      service.moderateProduct('prod-101', { approvalStatus: 'REJECTED', reason: '   ' }, staffAdmin),
    ).rejects.toThrow(BadRequestException);
    expect(productModel.findByIdAndUpdate).not.toHaveBeenCalled();

    const rejected = await service.moderateProduct(
      'prod-101',
      { approvalStatus: 'REJECTED', reason: '  Missing clear product photos  ' },
      staffAdmin,
    );

    expect(rejected.approvalStatus).toBe('REJECTED');
    expect(productModel.findByIdAndUpdate).toHaveBeenCalledWith(
      'prod-101',
      {
        $set: {
          approvalStatus: 'REJECTED',
          moderationReason: 'Missing clear product photos',
        },
      },
      { new: true },
    );
    expect(rabbitmq.publish).toHaveBeenCalledWith(
      DomainEventName.PRODUCT_REJECTED,
      expect.objectContaining({
        productId: 'prod-101',
        productName: 'Wireless Earbuds Pro',
        sku: 'SKU-EAR-101',
        vendorId: 'vendor-101',
        status: 'REJECTED',
        reason: 'Missing clear product photos',
        actorId: 'staff-1',
        moderatedByRole: UserRole.STAFF_ADMIN,
        actionUrl: '/seller/products/edit/prod-101',
      }),
      { producer: 'catalog-service' },
    );
  });

  it('falls back to Engagement HTTP internal dispatch when RabbitMQ publish returns false', async () => {
    const productModel = {
      findByIdAndUpdate: jest.fn().mockResolvedValue({
        _id: 'prod-202',
        name: 'Mustang Apple Cider',
        sku: 'SKU-MAC-202',
        vendorId: 'vendor-202',
        approvalStatus: 'REJECTED',
        moderationReason: 'Incorrect weight unit in title',
      }),
    };
    const redis = { invalidatePrefix: jest.fn().mockResolvedValue(1) } as unknown as RedisService;
    const rabbitmq = {
      publish: jest.fn().mockResolvedValue(false),
    } as unknown as RabbitmqService;
    const configService = {
      get: jest.fn((key: string, def?: string) => {
        if (key === 'ENGAGEMENT_SERVICE_URL') return 'http://localhost:3010';
        if (key === 'INTERNAL_SERVICE_SECRET') return 'test-internal-secret';
        return def;
      }),
    };
    const originalFetch = global.fetch;
    const mockFetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = mockFetch as unknown as typeof fetch;

    try {
      const service = new CatalogService(
        {} as never,
        {} as never,
        productModel as never,
        {} as never,
        redis,
        rabbitmq,
        configService as never,
      );

      await service.moderateProduct(
        'prod-202',
        { approvalStatus: 'REJECTED', reason: 'Incorrect weight unit in title' },
        {
          userId: 'admin-1',
          email: 'superadmin@shopixo.com.np',
          role: UserRole.SUPER_ADMIN,
          permissions: [],
        },
      );

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('http://localhost:3010/notifications/internal/dispatch');
      expect(init.method).toBe('POST');
      expect((init.headers as Record<string, string>)['x-internal-service-caller']).toBe(
        'catalog-service',
      );
      const body = JSON.parse(String(init.body));
      expect(body.eventName).toBe(DomainEventName.PRODUCT_REJECTED);
      expect(body.payload).toMatchObject({
        productId: 'prod-202',
        productName: 'Mustang Apple Cider',
        vendorId: 'vendor-202',
        reason: 'Incorrect weight unit in title',
      });
    } finally {
      global.fetch = originalFetch;
    }
  });
});
