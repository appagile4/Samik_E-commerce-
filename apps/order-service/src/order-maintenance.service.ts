import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrderStatusType, PaymentStatusType, Prisma } from '@prisma/client';
import axios from 'axios';
import { CryptoSecurityUtil } from '@app/authentication';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { OUTBOX_EVENT_ID_PREFIX, RabbitmqService } from '@app/rabbitmq';
import { OrderService } from './order.service';

const TICK_MS = 60_000;
const DAY_MS = 86_400_000;
const EXPIRY_BATCH = 25;
/** Long enough for the normal request to finish before the repair job looks at it. */
const SETTLE_GRACE_MS = 5 * 60_000;

interface UnsettledStockRow {
  orderId: string;
  storeId: string;
  variantId: string;
  shipped: boolean;
}

type PaymentCheck = 'PAID' | 'UNPAID' | 'UNKNOWN' | 'UNAVAILABLE';

/**
 * Background housekeeping for orders:
 *  - cancels online orders that were never paid, so their stock is not held forever
 *  - repairs stock holds that a failed call left behind
 *  - delivers events that could not be sent while RabbitMQ was down
 * Every step is safe to run twice, so several instances may run at once.
 */
@Injectable()
export class OrderMaintenanceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderMaintenanceService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly rabbitmq: RabbitmqService,
    private readonly orderService: OrderService,
  ) {}

  onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const steps: Array<[string, () => Promise<unknown>]> = [
        ['confirm paid orders', () => this.confirmPaidOrders()],
        ['expire unpaid orders', () => this.expireUnpaidOrders()],
        ['settle reserved stock', () => this.settleLeftoverStock()],
        ['relay outbox', () => this.relayOutbox()],
      ];
      for (const [name, run] of steps) {
        try {
          await run();
        } catch (err) {
          this.logger.warn(`Order maintenance "${name}" failed: ${(err as Error).message}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** Orders paid before the fix kept the status "pending payment". */
  async confirmPaidOrders(): Promise<number> {
    const res = await this.prisma.order.updateMany({
      where: { status: OrderStatusType.PENDING_PAYMENT, paymentStatus: PaymentStatusType.PAID },
      data: { status: OrderStatusType.CONFIRMED },
    });
    return res.count;
  }

  async expireUnpaidOrders(now = new Date()): Promise<number> {
    const timeoutMs = this.minutes('ORDER_PAYMENT_TIMEOUT_MINUTES', 30);
    // When the gateway cannot tell us whether the customer paid, wait longer before giving up
    const unknownTimeoutMs = Math.max(
      timeoutMs,
      this.minutes('ORDER_PAYMENT_UNKNOWN_TIMEOUT_MINUTES', 120),
    );
    const candidates = await this.prisma.order.findMany({
      where: {
        status: OrderStatusType.PENDING_PAYMENT,
        paymentStatus: { not: PaymentStatusType.PAID },
        createdAt: { lt: new Date(now.getTime() - timeoutMs) },
      },
      select: { id: true, createdAt: true },
      // Newest first: an order waiting on an unclear payment must not block the others
      orderBy: { createdAt: 'desc' },
      take: EXPIRY_BATCH,
    });

    let cancelled = 0;
    for (const order of candidates) {
      const ageMs = now.getTime() - order.createdAt.getTime();
      const payment = await this.checkPaymentWithGateway(order.id);
      // Never cancel while finance is down: the customer may have paid
      if (payment === 'UNAVAILABLE') break;
      if (payment === 'PAID') continue;
      if (payment === 'UNKNOWN' && ageMs < unknownTimeoutMs) continue;
      // Old backlog is cleaned up silently
      if (await this.orderService.cancelUnpaidOrder(order.id, ageMs < DAY_MS)) cancelled += 1;
    }
    if (cancelled > 0) this.logger.log(`Cancelled ${cancelled} unpaid order(s)`);
    return cancelled;
  }

  private async checkPaymentWithGateway(orderId: string): Promise<PaymentCheck> {
    const financeUrl = this.configService.get<string>(
      'FINANCE_SERVICE_URL',
      'http://localhost:3008',
    );
    try {
      const res = await axios.post<{ data?: { result?: PaymentCheck } }>(
        `${financeUrl}/payments/internal/orders/${orderId}/reconcile`,
        {},
        { headers: this.systemHeaders(), timeout: 30_000 },
      );
      return res.data?.data?.result ?? 'UNAVAILABLE';
    } catch (err) {
      this.logger.warn(`Payment check failed for order ${orderId}: ${(err as Error).message}`);
      return 'UNAVAILABLE';
    }
  }

  /** Shipped items whose stock was never deducted, and cancelled items whose stock is still held. */
  async settleLeftoverStock(now = new Date()): Promise<number> {
    const before = new Date(now.getTime() - SETTLE_GRACE_MS);
    const rows = await this.prisma.$queryRaw<UnsettledStockRow[]>(Prisma.sql`
      SELECT DISTINCT r."orderId", i."storeId", i."variantId",
        (s."status"::text NOT IN ('CANCELLED')
          AND (s."status"::text <> 'REFUNDED'
            OR s."dispatchedAt" IS NOT NULL
            OR s."deliveredAt" IS NOT NULL)) AS "shipped"
      FROM "InventoryReservation" r
      JOIN "Inventory" i ON i."id" = r."inventoryId"
      JOIN "VendorSuborder" s ON s."orderId"::text = r."orderId" AND s."storeId" = i."storeId"
      JOIN "OrderItem" oi ON oi."suborderId" = s."id" AND oi."variantId" = i."variantId"
      WHERE r."status"::text = 'RESERVED'
        AND s."updatedAt" < ${before}
        AND s."status"::text IN
          ('DISPATCHED', 'DELIVERED', 'CANCELLED', 'RETURN_REQUESTED', 'RETURNED', 'REFUNDED')
      LIMIT 200
    `);

    // Replacements hold stock under their own request number
    const replacements = await this.prisma.$queryRaw<UnsettledStockRow[]>(Prisma.sql`
      SELECT DISTINCT r."orderId", i."storeId", i."variantId",
        (p."status"::text IN ('DISPATCHED', 'COMPLETED')) AS "shipped"
      FROM "InventoryReservation" r
      JOIN "Inventory" i ON i."id" = r."inventoryId"
      JOIN "ReplacementExchangeRequest" p ON p."requestNumber" = r."orderId"
      WHERE r."status"::text = 'RESERVED'
        AND p."updatedAt" < ${before}
        AND p."status"::text IN ('DISPATCHED', 'COMPLETED', 'REJECTED', 'CANCELLED')
      LIMIT 200
    `);
    rows.push(...replacements);

    const groups = new Map<string, { orderId: string; shipped: boolean; items: UnsettledStockRow[] }>();
    for (const row of rows) {
      const key = `${row.orderId}:${row.shipped}`;
      const group = groups.get(key) ?? { orderId: row.orderId, shipped: row.shipped, items: [] };
      group.items.push(row);
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      const done = await this.orderService.settleReservedStock(
        group.shipped ? 'commit' : 'release',
        group.orderId,
        group.items.map(({ storeId, variantId }) => ({ storeId, variantId })),
        group.shipped ? undefined : 'ORDER_CANCELLED',
      );
      if (!done) break; // inventory is down, try again next time
    }
    return groups.size;
  }

  /** Sends events that were saved with an order/payment/stock change but never left the service. */
  async relayOutbox(now = new Date()): Promise<number> {
    if (!(await this.rabbitmq.isHealthy())) return 0;
    const rows = await this.prisma.transactionalOutbox.findMany({
      where: {
        published: false,
        eventId: { startsWith: OUTBOX_EVENT_ID_PREFIX },
        createdAt: { gt: new Date(now.getTime() - DAY_MS), lt: new Date(now.getTime() - TICK_MS) },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    let sent = 0;
    for (const row of rows) {
      const ok = await this.rabbitmq.publish(row.eventName as DomainEventName, row.payload, {
        producer: 'outbox-relay',
        eventId: row.eventId,
      });
      if (!ok) break;
      await this.prisma.transactionalOutbox.updateMany({
        where: { id: row.id },
        data: { published: true, publishedAt: new Date() },
      });
      sent += 1;
    }
    return sent;
  }

  private minutes(key: string, fallback: number): number {
    const value = Number(this.configService.get<string | number>(key, fallback));
    return (Number.isFinite(value) && value > 0 ? value : fallback) * 60_000;
  }

  private systemHeaders(): Record<string, string> {
    const ctx: RequestUserContext = {
      userId: 'order-service',
      email: 'orders@shopixo.internal',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    };
    const encoded = Buffer.from(JSON.stringify(ctx), 'utf8').toString('base64');
    const secret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
    return {
      'x-internal-user-context': encoded,
      'x-internal-signature': CryptoSecurityUtil.hmacHash(encoded, secret),
      'x-internal-service-caller': 'order-service',
    };
  }
}
