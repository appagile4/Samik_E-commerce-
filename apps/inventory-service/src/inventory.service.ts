import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ReservationStatusType } from '@prisma/client';
import { randomUUID } from 'crypto';
import { assertVendorTenantIsolation } from '@app/authorization';
import { RequestUserContext } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import {
  AdjustStockDto,
  BulkAdjustStockDto,
  ReserveStockDto,
  UpsertInventoryDto,
} from './dto/inventory.dto';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitmqService,
  ) {}

  async upsertInventory(user: RequestUserContext, dto: UpsertInventoryDto) {
    if (!user.vendorId) {
      throw new ForbiddenException('Seller identity required to manage inventory');
    }
    const existing = await this.prisma.inventory.findUnique({
      where: { storeId_variantId: { storeId: dto.storeId, variantId: dto.variantId } },
    });
    if (existing) {
      assertVendorTenantIsolation(user, existing.vendorId, false);
      if (dto.stockQty < existing.reservedQty) {
        throw new BadRequestException({
          message: `Cannot lower stock below active reserved quantity (${existing.reservedQty})`,
          errorCode: 'STOCK_BELOW_RESERVED',
        });
      }
    }
    return this.prisma.inventory.upsert({
      where: { storeId_variantId: { storeId: dto.storeId, variantId: dto.variantId } },
      create: {
        vendorId: user.vendorId,
        storeId: dto.storeId,
        productId: dto.productId,
        variantId: dto.variantId,
        sku: dto.sku,
        stockQty: dto.stockQty,
        lowStockThreshold: dto.lowStockThreshold ?? 5,
      },
      update: {
        stockQty: dto.stockQty,
        lowStockThreshold: dto.lowStockThreshold ?? 5,
        version: { increment: 1 },
      },
    });
  }

  async adjustStock(user: RequestUserContext, dto: AdjustStockDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const record = await tx.inventory.findUnique({
        where: { storeId_variantId: { storeId: dto.storeId, variantId: dto.variantId } },
      });
      if (!record) throw new NotFoundException('Inventory SKU not found');
      assertVendorTenantIsolation(user, record.vendorId, false);

      if (dto.newStockQty < record.reservedQty) {
        throw new BadRequestException({
          message: `Cannot lower stock below active reserved quantity (${record.reservedQty})`,
          errorCode: 'STOCK_BELOW_RESERVED',
        });
      }

      const updated = await tx.inventory.update({
        where: { id: record.id },
        data: { stockQty: dto.newStockQty, version: { increment: 1 } },
      });

      await tx.stockAdjustment.create({
        data: {
          inventoryId: record.id,
          previousQty: record.stockQty,
          newQty: dto.newStockQty,
          reason: dto.reason,
          adjustedBy: user.userId,
        },
      });

      await tx.inventoryMovement.create({
        data: {
          inventoryId: record.id,
          delta: dto.newStockQty - record.stockQty,
          balanceAfter: dto.newStockQty,
          reservedAfter: record.reservedQty,
          movementType: 'MANUAL_ADJUSTMENT',
          actorId: user.userId,
          note: dto.reason,
        },
      });

      return updated;
    });
  }

  /**
   * Atomic conditional stock reservation inside Serializable transaction.
   * Prevents overselling under concurrent checkout attempts.
   */
  async reserveStock(dto: ReserveStockDto) {
    const expiresAt = new Date(Date.now() + (dto.ttlSeconds ?? 900) * 1000);

    const reserved = await this.prisma.runInTransaction(async (tx) => {
      const results = [];
      for (const item of dto.items) {
        const affectedRows = await tx.$executeRaw`
          UPDATE "Inventory"
          SET "reservedQty" = "reservedQty" + ${item.quantity},
              "version" = "version" + 1,
              "updatedAt" = NOW()
          WHERE "storeId" = ${item.storeId}
            AND "variantId" = ${item.variantId}
            AND ("stockQty" - "reservedQty") >= ${item.quantity}
        `;

        if (affectedRows === 0) {
          throw new ConflictException({
            message: `Insufficient available stock for variant ${item.variantId} in store ${item.storeId}`,
            errorCode: 'INSUFFICIENT_STOCK',
          });
        }

        const inv = await tx.inventory.findUniqueOrThrow({
          where: { storeId_variantId: { storeId: item.storeId, variantId: item.variantId } },
        });

        const reservation = await tx.inventoryReservation.upsert({
          where: { inventoryId_orderId: { inventoryId: inv.id, orderId: dto.orderId } },
          create: {
            inventoryId: inv.id,
            orderId: dto.orderId,
            quantity: item.quantity,
            status: ReservationStatusType.RESERVED,
            expiresAt,
          },
          update: {
            quantity: item.quantity,
            status: ReservationStatusType.RESERVED,
            expiresAt,
          },
        });

        await tx.inventoryMovement.create({
          data: {
            inventoryId: inv.id,
            delta: 0,
            balanceAfter: inv.stockQty,
            reservedAfter: inv.reservedQty,
            movementType: 'RESERVE',
            referenceId: dto.orderId,
          },
        });

        results.push({
          reservationId: reservation.id,
          variantId: item.variantId,
          availableAfter: inv.stockQty - inv.reservedQty,
          lowStock: inv.stockQty - inv.reservedQty <= inv.lowStockThreshold,
          vendorId: inv.vendorId,
        });
      }

      await tx.transactionalOutbox.create({
        data: {
          eventId: randomUUID(),
          aggregateType: 'OrderInventory',
          aggregateId: dto.orderId,
          eventName: DomainEventName.INVENTORY_RESERVED,
          payload: { orderId: dto.orderId, items: results },
        },
      });

      return results;
    });

    for (const r of reserved) {
      if (r.lowStock) {
        await this.rabbitmq.publish(
          DomainEventName.INVENTORY_LOW_STOCK,
          { vendorId: r.vendorId, variantId: r.variantId, availableAfter: r.availableAfter },
          { producer: 'inventory-service' },
        );
      }
    }

    return { orderId: dto.orderId, reservations: reserved };
  }

  async commitReservation(orderId: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const reservations = await tx.inventoryReservation.findMany({
        where: { orderId, status: ReservationStatusType.RESERVED },
      });

      for (const res of reservations) {
        await tx.inventory.update({
          where: { id: res.inventoryId },
          data: {
            stockQty: { decrement: res.quantity },
            reservedQty: { decrement: res.quantity },
            version: { increment: 1 },
          },
        });
        await tx.inventoryReservation.update({
          where: { id: res.id },
          data: { status: ReservationStatusType.COMMITTED },
        });
      }
      return { orderId, committedCount: reservations.length };
    });
  }

  async releaseReservation(orderId: string, reason = 'ORDER_CANCELLED_OR_FAILED') {
    return this.prisma.runInTransaction(async (tx) => {
      const reservations = await tx.inventoryReservation.findMany({
        where: { orderId, status: ReservationStatusType.RESERVED },
      });

      for (const res of reservations) {
        const updated = await tx.inventory.update({
          where: { id: res.inventoryId },
          data: {
            reservedQty: { decrement: res.quantity },
            version: { increment: 1 },
          },
        });
        await tx.inventoryReservation.update({
          where: { id: res.id },
          data: { status: ReservationStatusType.RELEASED },
        });
        await tx.inventoryMovement.create({
          data: {
            inventoryId: res.inventoryId,
            delta: res.quantity,
            balanceAfter: updated.stockQty,
            reservedAfter: updated.reservedQty,
            movementType: 'RELEASE',
            referenceId: orderId,
            note: reason,
          },
        });
      }

      if (reservations.length > 0) {
        await tx.transactionalOutbox.create({
          data: {
            eventId: randomUUID(),
            aggregateType: 'OrderInventory',
            aggregateId: orderId,
            eventName: DomainEventName.INVENTORY_RELEASED,
            payload: { orderId, reason, releasedCount: reservations.length },
          },
        });
      }

      return { orderId, releasedCount: reservations.length };
    });
  }

  async getVendorInventory(user: RequestUserContext) {
    if (!user.vendorId) throw new ForbiddenException('Seller context required');
    const items = await this.prisma.inventory.findMany({
      where: { vendorId: user.vendorId },
      orderBy: { updatedAt: 'desc' },
    });
    return items.map((item) => ({
      ...item,
      availableQty: Math.max(0, item.stockQty - item.reservedQty),
    }));
  }

  async getVendorInventoryHistory(user: RequestUserContext, limit = 100) {
    if (!user.vendorId) throw new ForbiddenException('Seller context required');
    const [movements, adjustments] = await Promise.all([
      this.prisma.inventoryMovement.findMany({
        where: { inventory: { vendorId: user.vendorId } },
        include: {
          inventory: { select: { sku: true, variantId: true, productId: true, storeId: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: Math.min(200, Math.max(1, limit)),
      }),
      this.prisma.stockAdjustment.findMany({
        where: { inventory: { vendorId: user.vendorId } },
        include: {
          inventory: { select: { sku: true, variantId: true, productId: true, storeId: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: Math.min(200, Math.max(1, limit)),
      }),
    ]);
    return { movements, adjustments };
  }

  async bulkAdjustStock(user: RequestUserContext, dto: BulkAdjustStockDto) {
    if (!user.vendorId) throw new ForbiddenException('Seller context required');
    return this.prisma.runInTransaction(async (tx) => {
      const updatedItems = [];
      for (const item of dto.items) {
        const record = await tx.inventory.findUnique({
          where: { storeId_variantId: { storeId: item.storeId, variantId: item.variantId } },
        });
        if (!record) {
          throw new NotFoundException(`Inventory SKU not found for variant ${item.variantId}`);
        }
        assertVendorTenantIsolation(user, record.vendorId, false);
        if (item.newStockQty < record.reservedQty) {
          throw new BadRequestException({
            message: `Cannot lower SKU ${record.sku} stock below active reserved quantity (${record.reservedQty})`,
            errorCode: 'STOCK_BELOW_RESERVED',
          });
        }
        const updated = await tx.inventory.update({
          where: { id: record.id },
          data: { stockQty: item.newStockQty, version: { increment: 1 } },
        });
        await tx.stockAdjustment.create({
          data: {
            inventoryId: record.id,
            previousQty: record.stockQty,
            newQty: item.newStockQty,
            reason: item.reason,
            adjustedBy: user.userId,
          },
        });
        await tx.inventoryMovement.create({
          data: {
            inventoryId: record.id,
            delta: item.newStockQty - record.stockQty,
            balanceAfter: item.newStockQty,
            reservedAfter: record.reservedQty,
            movementType: 'BULK_ADJUSTMENT',
            actorId: user.userId,
            note: item.reason,
          },
        });
        updatedItems.push(updated);
      }
      return { updatedCount: updatedItems.length, items: updatedItems };
    });
  }
}
