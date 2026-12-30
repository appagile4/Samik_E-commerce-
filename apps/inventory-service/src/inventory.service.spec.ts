import { ConflictException } from '@nestjs/common';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { InventoryService } from './inventory.service';

describe('InventoryService (Atomic Stock Reservation)', () => {
  it('throws INSUFFICIENT_STOCK conflict when concurrent reserve fails conditional update', async () => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(0),
      inventory: { findUniqueOrThrow: jest.fn() },
      inventoryReservation: { upsert: jest.fn() },
      inventoryMovement: { create: jest.fn() },
      transactionalOutbox: { create: jest.fn() },
    };

    const prisma = {
      runInTransaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const rabbitmq = { publish: jest.fn() } as unknown as RabbitmqService;
    const service = new InventoryService(prisma, rabbitmq);

    await expect(
      service.reserveStock({
        orderId: 'ord-1',
        items: [{ storeId: 'store-1', variantId: 'var-1', quantity: 5 }],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('commits atomic reservation when available stock >= requested quantity', async () => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      inventory: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'inv-1',
          vendorId: 'v-1',
          stockQty: 10,
          reservedQty: 3,
          lowStockThreshold: 5,
        }),
      },
      inventoryReservation: {
        upsert: jest.fn().mockResolvedValue({ id: 'res-1' }),
      },
      inventoryMovement: { create: jest.fn() },
      transactionalOutbox: { create: jest.fn() },
    };

    const prisma = {
      runInTransaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const rabbitmq = { publish: jest.fn() } as unknown as RabbitmqService;
    const service = new InventoryService(prisma, rabbitmq);

    const res = await service.reserveStock({
      orderId: 'ord-2',
      items: [{ storeId: 'store-1', variantId: 'var-1', quantity: 3 }],
    });

    expect(res.reservations[0].availableAfter).toBe(7);
  });

  it('settles only the requested items and records the movement', async () => {
    const tx = {
      inventoryReservation: {
        findMany: jest.fn().mockResolvedValue([{ id: 'r1', inventoryId: 'inv-1', quantity: 2 }]),
        update: jest.fn(),
      },
      inventory: { update: jest.fn().mockResolvedValue({ stockQty: 8, reservedQty: 1 }) },
      inventoryMovement: { create: jest.fn() },
      transactionalOutbox: { create: jest.fn() },
    };
    const prisma = {
      runInTransaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;
    const service = new InventoryService(prisma, {} as RabbitmqService);
    const items = [{ storeId: 's1', variantId: 'v1' }];

    await service.releaseReservation('ord-1', 'CANCELLED', items);
    expect(tx.inventoryReservation.findMany).toHaveBeenLastCalledWith({
      where: { orderId: 'ord-1', status: 'RESERVED', inventory: { is: { OR: items } } },
    });
    expect(tx.inventory.update.mock.calls[0][0].data).toMatchObject({
      reservedQty: { decrement: 2 },
    });
    expect(tx.inventory.update.mock.calls[0][0].data.stockQty).toBeUndefined();

    await service.commitReservation('ord-1', items);
    expect(tx.inventory.update.mock.calls[1][0].data).toMatchObject({
      stockQty: { decrement: 2 },
      reservedQty: { decrement: 2 },
    });
  });
});
