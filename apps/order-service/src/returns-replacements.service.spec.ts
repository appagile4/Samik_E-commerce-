import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, SuborderStatusType } from '@prisma/client';
import { RequestUserContext, UserRole } from '@app/common';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { ReturnsReplacementsService } from './returns-replacements.service';

describe('ReturnsReplacementsService (Policies, Authoritative Quotes & Warehouse QC)', () => {
  const customer: RequestUserContext = {
    userId: 'cust-1',
    email: 'buyer@example.com',
    role: UserRole.CUSTOMER,
    permissions: [],
  };

  it('rejects returns submitted after configured return window expires', async () => {
    const tenDaysAgo = new Date(Date.now() - 10 * 86400_000);
    const prisma = {
      vendorSuborder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'sub-1',
          vendorId: 'v-1',
          status: SuborderStatusType.DELIVERED,
          deliveredAt: tenDaysAgo,
          subtotalAmount: new Prisma.Decimal(1000),
          order: { customerId: customer.userId, addressSnapshot: null },
          items: [
            {
              id: 'item-1',
              productId: 'prod-1',
              categoryId: 'cat-1',
              variantId: 'var-1',
              quantity: 1,
              unitSellingPrice: new Prisma.Decimal(1000),
            },
          ],
        }),
      },
      returnPolicyConfig: {
        findMany: jest.fn().mockResolvedValue([
          {
            scopeType: 'GLOBAL',
            scopeId: null,
            returnWindowDays: 7,
            isReturnable: true,
            replacementAllowed: true,
            exchangeAllowed: true,
            evidenceRequired: false,
            restockingFeePct: new Prisma.Decimal(0),
            allowedReasons: ['DAMAGED_ON_ARRIVAL'],
          },
        ]),
      },
    } as unknown as PrismaService;

    const svc = new ReturnsReplacementsService(
      prisma,
      { get: jest.fn(), getOrThrow: jest.fn() } as unknown as ConfigService,
      { publish: jest.fn() } as unknown as RabbitmqService,
    );

    await expect(
      svc.submitReturnOrReplacement(customer, {
        suborderId: 'sub-1',
        orderItemId: 'item-1',
        quantity: 1,
        reason: 'DAMAGED_ON_ARRIVAL',
        refundPreference: 'ORIGINAL_METHOD',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('caps client-requested refund amount at server-calculated net item value minus restocking fee', async () => {
    const yesterday = new Date(Date.now() - 86400_000);
    const existingReturns: Array<{ quantity: number }> = [];
    const createdMock = jest
      .fn()
      .mockImplementation((args: { data: Record<string, unknown> }) => args.data);
    const prisma = {
      vendorSuborder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'sub-2',
          vendorId: 'v-1',
          status: SuborderStatusType.DELIVERED,
          deliveredAt: yesterday,
          subtotalAmount: new Prisma.Decimal(1000),
          order: { customerId: customer.userId, addressSnapshot: null },
          items: [
            {
              id: 'item-2',
              productId: 'prod-2',
              categoryId: 'cat-2',
              variantId: 'var-2',
              quantity: 1,
              unitSellingPrice: new Prisma.Decimal(1000),
            },
          ],
        }),
      },
      returnPolicyConfig: {
        findMany: jest.fn().mockResolvedValue([
          {
            scopeType: 'GLOBAL',
            scopeId: null,
            returnWindowDays: 7,
            isReturnable: true,
            replacementAllowed: true,
            exchangeAllowed: true,
            evidenceRequired: false,
            restockingFeePct: new Prisma.Decimal(10),
            allowedReasons: ['SIZE_FIT_ISSUE'],
          },
        ]),
      },
      returnRequest: { create: createdMock, findMany: jest.fn(async () => existingReturns) },
      replacementExchangeRequest: { findMany: jest.fn().mockResolvedValue([]) },
      runInTransaction: jest.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
    } as unknown as PrismaService;

    const svc = new ReturnsReplacementsService(
      prisma,
      { get: jest.fn(), getOrThrow: jest.fn() } as unknown as ConfigService,
      { publish: jest.fn() } as unknown as RabbitmqService,
    );

    const out = await svc.submitReturnOrReplacement(customer, {
      suborderId: 'sub-2',
      orderItemId: 'item-2',
      quantity: 1,
      reason: 'SIZE_FIT_ISSUE',
      refundPreference: 'ORIGINAL_METHOD',
      requestedAmount: 999999,
    });

    const ret = out.returnRequest as { requestedAmount: Prisma.Decimal };
    // Authoritative cap: 1000 - 10% restocking fee = 900.00
    expect(Number(ret.requestedAmount)).toBe(900);

    // The only piece is already being returned, so a second request must be refused
    existingReturns.push({ quantity: 1 });
    await expect(
      svc.submitReturnOrReplacement(customer, {
        suborderId: 'sub-2',
        orderItemId: 'item-2',
        quantity: 1,
        reason: 'SIZE_FIT_ISSUE',
        refundPreference: 'ORIGINAL_METHOD',
      }),
    ).rejects.toMatchObject({ response: { errorCode: 'RETURN_ALREADY_REQUESTED' } });
    expect(createdMock).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid return window days (0, negative, or > 365) on policy upsert', async () => {
    const prisma = {
      returnPolicyConfig: {
        updateMany: jest.fn(),
        create: jest.fn(),
      },
    } as unknown as PrismaService;
    const svc = new ReturnsReplacementsService(
      prisma,
      { get: jest.fn(), getOrThrow: jest.fn() } as unknown as ConfigService,
      { publish: jest.fn() } as unknown as RabbitmqService,
    );
    const staffAdmin = {
      userId: 'staff-1',
      email: 'staff.admin1@shopixo.com.np',
      role: UserRole.STAFF_ADMIN,
      permissions: ['returns.manage'],
    };

    for (const invalidDays of [0, -1, 1000]) {
      await expect(
        svc.upsertReturnPolicy(staffAdmin, { scopeType: 'GLOBAL', returnWindowDays: invalidDays }),
      ).rejects.toThrow();
    }
    expect(prisma.returnPolicyConfig.create).not.toHaveBeenCalled();
  });
});
