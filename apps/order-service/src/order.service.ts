import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ConfigService } from '@nestjs/config';
import {
  OrderStatusType,
  PaymentMethodType,
  PaymentStatusType,
  Prisma,
  ReturnStatusType,
  SuborderStatusType,
} from '@prisma/client';
import axios from 'axios';
import { randomUUID } from 'crypto';
import Decimal from 'decimal.js';
import { CryptoSecurityUtil, lookupStores } from '@app/authentication';
import { assertResourceOwnership, assertVendorTenantIsolation } from '@app/authorization';
import {
  allocateOrderPayable,
  Permission,
  RequestUserContext,
  resolveDeliveryAddressDefaults,
  resolveSuborderPayables,
  UserRole,
} from '@app/common';
import { DomainEventName, type OrderCreatedPayload } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { createOutboxEventId, RabbitmqService } from '@app/rabbitmq';
import {
  CancelOrderDto,
  PlaceOrderDto,
  ReviewReturnRequestDto,
  UpdateSuborderStatusDto,
} from './dto/order.dto';

export const ALLOWED_SUBORDER_TRANSITIONS: Record<SuborderStatusType, SuborderStatusType[]> = {
  [SuborderStatusType.PENDING_PAYMENT]: [SuborderStatusType.PLACED, SuborderStatusType.CANCELLED],
  [SuborderStatusType.PLACED]: [SuborderStatusType.ACCEPTED, SuborderStatusType.CANCELLED],
  [SuborderStatusType.ACCEPTED]: [SuborderStatusType.PROCESSING, SuborderStatusType.CANCELLED],
  [SuborderStatusType.PROCESSING]: [
    SuborderStatusType.READY_FOR_PICKUP,
    SuborderStatusType.CANCELLED,
  ],
  [SuborderStatusType.READY_FOR_PICKUP]: [
    SuborderStatusType.DISPATCHED,
    SuborderStatusType.CANCELLED,
  ],
  [SuborderStatusType.DISPATCHED]: [
    SuborderStatusType.DELIVERED,
    SuborderStatusType.RETURN_REQUESTED,
  ],
  [SuborderStatusType.DELIVERED]: [SuborderStatusType.RETURN_REQUESTED],
  [SuborderStatusType.CANCELLED]: [SuborderStatusType.REFUNDED],
  [SuborderStatusType.RETURN_REQUESTED]: [SuborderStatusType.RETURNED, SuborderStatusType.REFUNDED],
  [SuborderStatusType.RETURNED]: [SuborderStatusType.REFUNDED],
  [SuborderStatusType.REFUNDED]: [],
};

/** Suborders that have not left the shop yet and can still be cancelled. */
export const CANCELLABLE_SUBORDER_STATUSES: SuborderStatusType[] = [
  SuborderStatusType.PENDING_PAYMENT,
  SuborderStatusType.PLACED,
  SuborderStatusType.ACCEPTED,
  SuborderStatusType.PROCESSING,
  SuborderStatusType.READY_FOR_PICKUP,
];

/** Cancelled before shipping. A refund moves CANCELLED to REFUNDED, so both must count. */
export function wasCancelledBeforeShipping(sub: {
  status: SuborderStatusType;
  dispatchedAt: Date | null;
  deliveredAt: Date | null;
}): boolean {
  return (
    sub.status === SuborderStatusType.CANCELLED ||
    (sub.status === SuborderStatusType.REFUNDED && !sub.dispatchedAt && !sub.deliveredAt)
  );
}

interface CancellationActor {
  id: string;
  role: string;
}

interface CommerceQuoteResponse {
  data?: {
    breakdown: {
      productSubtotal: string;
      productDiscount: string;
      couponDiscount: string;
      couponCode: string | null;
      discountFundingType: string | null;
      deliveryFee: string;
      packagingFee: string;
      platformServiceFee: string;
      taxAmount: string;
      codFee: string;
      finalPayableAmount: string;
    };
    codEligibility: {
      codEligible: boolean;
      userMessage: string | null;
    };
    couponLimits?: { usageLimit: number | null; perCustomerLimit: number | null } | null;
    suborders: Array<{
      vendorId: string;
      storeId: string;
      couponDiscount?: string;
      distanceKm: number;
      subtotalAmount: string;
      deliveryFee: string;
      packagingFee: string;
      taxAmount: string;
      items: Array<{
        productId: string;
        variantId: string;
        sku: string;
        productTitle: string;
        variantLabel: string;
        categoryId: string;
        quantity: number;
        unitMrp: number;
        unitSellingPrice: number;
      }>;
    }>;
  };
}

@Injectable()
export class OrderService {
  private readonly logger = new Logger(OrderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly rabbitmq: RabbitmqService,
  ) {}

  private buildInternalHeaders(user: RequestUserContext): Record<string, string> {
    const encoded = Buffer.from(JSON.stringify(user), 'utf8').toString('base64');
    const secret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
    return {
      'x-internal-user-context': encoded,
      'x-internal-signature': CryptoSecurityUtil.hmacHash(encoded, secret),
      'x-internal-service-caller': 'order-service',
    };
  }

  private systemHeaders(): Record<string, string> {
    return this.buildInternalHeaders({
      userId: 'order-service',
      email: 'orders@shopixo.internal',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    });
  }

  /**
   * Commits (shipped) or releases (cancelled) the stock held for an order. With `items` only those
   * items are touched. A failed call is only logged: OrderMaintenanceService retries it later.
   */
  async settleReservedStock(
    action: 'commit' | 'release',
    orderId: string,
    items?: Array<{ storeId: string; variantId: string }>,
    reason?: string,
  ): Promise<boolean> {
    const inventoryUrl = this.configService.get<string>(
      'INVENTORY_SERVICE_URL',
      'http://localhost:3007',
    );
    try {
      await axios.post(
        `${inventoryUrl}/inventory/reservations/${orderId}/${action}`,
        { ...(reason ? { reason } : {}), ...(items ? { items } : {}) },
        { headers: this.systemHeaders(), timeout: 6000 },
      );
      return true;
    } catch (err) {
      this.logger.warn(
        `Inventory ${action} failed for order ${orderId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  /** The parcel has left the shop, so its reserved stock becomes sold stock. */
  async commitSuborderStock(suborderId: string): Promise<void> {
    const sub = await this.prisma.vendorSuborder.findUnique({
      where: { id: suborderId },
      select: { orderId: true, storeId: true, items: { select: { variantId: true } } },
    });
    if (!sub) return;
    await this.settleReservedStock(
      'commit',
      sub.orderId,
      sub.items.map((i) => ({ storeId: sub.storeId, variantId: i.variantId })),
    );
  }

  private async markOutboxPublished(eventId: string): Promise<void> {
    await this.prisma.transactionalOutbox
      .updateMany({ where: { eventId }, data: { published: true, publishedAt: new Date() } })
      .catch(() => undefined);
  }

  private rethrowUpstreamAxiosError(err: unknown, fallbackMessage: string): never {
    if (axios.isAxiosError(err) && err.response) {
      const status =
        err.response.status >= 400 && err.response.status < 500 ? err.response.status : 502;
      const body =
        err.response.data && typeof err.response.data === 'object'
          ? err.response.data
          : { message: fallbackMessage, errorCode: 'UPSTREAM_ERROR' };
      throw new HttpException(body, status);
    }
    throw new BadRequestException(fallbackMessage);
  }

  async placeOrder(user: RequestUserContext, dto: PlaceOrderDto, headerIdempotency?: string) {
    const idempotencyKey = dto.idempotencyKey || headerIdempotency || randomUUID();
    const existing = await this.prisma.order.findUnique({
      where: { idempotencyKey },
      include: { suborders: { include: { items: true } }, addressSnapshot: true },
    });
    if (existing) {
      return existing;
    }

    const commerceUrl = this.configService.get<string>(
      'COMMERCE_SERVICE_URL',
      'http://localhost:3005',
    );
    const inventoryUrl = this.configService.get<string>(
      'INVENTORY_SERVICE_URL',
      'http://localhost:3007',
    );
    const internalHeaders = this.buildInternalHeaders(user);

    const resolvedAddress = resolveDeliveryAddressDefaults(dto.shippingAddress);

    // 1. Authoritative backend checkout pricing + Nepal COD validation
    let quoteRes: { data?: CommerceQuoteResponse };
    try {
      quoteRes = await axios.post<CommerceQuoteResponse>(
        `${commerceUrl}/checkout/quote`,
        {
          customerLat: resolvedAddress.latitude,
          customerLng: resolvedAddress.longitude,
          deliveryZone: resolvedAddress.district,
          couponCode: dto.couponCode,
          paymentMethod: dto.paymentMethod,
        },
        { headers: internalHeaders, timeout: 8000 },
      );
    } catch (err) {
      this.rethrowUpstreamAxiosError(err, 'Unable to compute authoritative checkout quote');
    }

    const quote = quoteRes.data?.data;
    if (!quote || !quote.suborders?.length) {
      throw new BadRequestException('Unable to compute authoritative checkout quote');
    }

    const orderId = randomUUID();
    const orderNumber = `SHP-${Date.now().toString(36).toUpperCase()}-${orderId.slice(0, 4).toUpperCase()}`;

    // 2. Atomic inventory reservation across all items before creating order
    const reserveItems = quote.suborders.flatMap((s) =>
      s.items.map((item) => ({
        storeId: s.storeId,
        variantId: item.variantId,
        quantity: item.quantity,
      })),
    );

    try {
      await axios.post(
        `${inventoryUrl}/inventory/reserve`,
        { orderId, items: reserveItems, ttlSeconds: 900 },
        { headers: internalHeaders, timeout: 8000 },
      );
    } catch (err) {
      this.rethrowUpstreamAxiosError(err, 'Requested quantity is not available in stock');
    }

    const commissionDefaultPct = new Decimal(
      this.configService.get<number>('DEFAULT_PLATFORM_COMMISSION_PERCENT', 10),
    );
    const activeCommissionRules =
      (await this.prisma.commissionConfig
        ?.findMany({
          where: { isActive: true },
          orderBy: { createdAt: 'desc' },
        })
        .catch(() => [])) ?? [];

    const resolveRatePct = (params: {
      vendorId: string;
      categoryId?: string;
      productId?: string;
      orderValue: number;
    }): Decimal => {
      const priority = [
        { type: 'PRODUCT', id: params.productId },
        { type: 'VENDOR', id: params.vendorId },
        { type: 'CATEGORY', id: params.categoryId },
        { type: 'ORDER_VALUE', id: undefined },
        { type: 'GLOBAL', id: undefined },
      ];
      for (const p of priority) {
        const hit = activeCommissionRules.find((r) => {
          if (r.scopeType !== p.type) return false;
          if (p.id && r.scopeId !== p.id) return false;
          if (r.minOrderValue && params.orderValue < Number(r.minOrderValue)) return false;
          if (r.maxOrderValue && params.orderValue > Number(r.maxOrderValue)) return false;
          return true;
        });
        if (hit && hit.commissionType === 'PERCENTAGE') {
          return new Decimal(hit.rateValue.toString());
        }
      }
      return commissionDefaultPct;
    };

    // What the customer really pays, split per seller (coupon and platform/COD fees included)
    const suborderPayables = allocateOrderPayable(
      quote.breakdown.finalPayableAmount,
      quote.suborders.map((sub) =>
        new Decimal(sub.subtotalAmount)
          .plus(sub.deliveryFee)
          .plus(sub.packagingFee)
          .plus(sub.taxAmount)
          .minus(sub.couponDiscount ?? 0)
          .toFixed(2),
      ),
    );
    const createdEventId = createOutboxEventId();

    let createdOrder;
    try {
      // 3. Persist Parent Order + Vendor Suborders + Address Snapshot + Outbox in 1 ACID tx
      createdOrder = await this.prisma.runInTransaction(async (tx) => {
        await this.assertCouponUsesLeft(
          tx,
          quote.breakdown.couponCode,
          user.userId,
          quote.couponLimits,
        );
        const isCod = dto.paymentMethod === 'COD';
        const initialSubStatus = isCod
          ? SuborderStatusType.PLACED
          : SuborderStatusType.PENDING_PAYMENT;

        const order = await tx.order.create({
          data: {
            id: orderId,
            orderNumber,
            customerId: user.userId,
            currency: 'NPR',
            paymentMethod: dto.paymentMethod as unknown as PaymentMethodType,
            paymentStatus: PaymentStatusType.PENDING,
            status: isCod ? OrderStatusType.CONFIRMED : OrderStatusType.PENDING_PAYMENT,
            productSubtotal: new Prisma.Decimal(quote.breakdown.productSubtotal),
            productDiscount: new Prisma.Decimal(quote.breakdown.productDiscount),
            couponDiscount: new Prisma.Decimal(quote.breakdown.couponDiscount),
            couponCode: quote.breakdown.couponCode,
            discountFundingType: quote.breakdown.discountFundingType,
            deliveryFee: new Prisma.Decimal(quote.breakdown.deliveryFee),
            packagingFee: new Prisma.Decimal(quote.breakdown.packagingFee),
            platformServiceFee: new Prisma.Decimal(quote.breakdown.platformServiceFee),
            taxAmount: new Prisma.Decimal(quote.breakdown.taxAmount),
            codFee: new Prisma.Decimal(quote.breakdown.codFee),
            finalPayableAmount: new Prisma.Decimal(quote.breakdown.finalPayableAmount),
            codEligible: quote.codEligibility.codEligible,
            codIneligibleReason: quote.codEligibility.userMessage,
            pricingSnapshotJson: quote.breakdown as unknown as Prisma.InputJsonValue,
            idempotencyKey,
            placedAt: isCod ? new Date() : null,
            addressSnapshot: {
              create: {
                fullName: dto.shippingAddress.fullName.trim(),
                phone: dto.shippingAddress.phone.trim(),
                province: resolvedAddress.province,
                district: resolvedAddress.district,
                municipality: resolvedAddress.municipality,
                wardNumber: resolvedAddress.wardNumber,
                street: dto.shippingAddress.street.trim(),
                houseNumber: resolvedAddress.houseNumber,
                landmark: resolvedAddress.landmark,
                latitude: new Prisma.Decimal(resolvedAddress.latitude),
                longitude: new Prisma.Decimal(resolvedAddress.longitude),
                deliveryInstructions: resolvedAddress.deliveryInstructions,
              },
            },
            suborders: {
              create: quote.suborders.map((sub, idx) => {
                const subAmount = new Decimal(sub.subtotalAmount);
                let totalSubCommission = new Decimal(0);
                const resolvedItems = sub.items.map((item) => {
                  const lineTotal = new Decimal(item.unitSellingPrice).mul(item.quantity);
                  const ratePct = resolveRatePct({
                    vendorId: sub.vendorId,
                    categoryId: item.categoryId,
                    productId: item.productId,
                    orderValue: Number(quote.breakdown.productSubtotal),
                  });
                  const itemCommission = lineTotal.mul(ratePct).div(100);
                  totalSubCommission = totalSubCommission.plus(itemCommission);
                  return {
                    productId: item.productId,
                    variantId: item.variantId,
                    sku: item.sku,
                    productTitle: item.productTitle,
                    variantLabel: item.variantLabel,
                    categoryId: item.categoryId,
                    quantity: item.quantity,
                    unitMrp: new Prisma.Decimal(item.unitMrp),
                    unitSellingPrice: new Prisma.Decimal(item.unitSellingPrice),
                    lineTotal: new Prisma.Decimal(lineTotal.toFixed(2)),
                    commissionRatePct: new Prisma.Decimal(ratePct.toFixed(3)),
                    commissionAmount: new Prisma.Decimal(itemCommission.toFixed(2)),
                  };
                });
                const effectiveRatePct = subAmount.gt(0)
                  ? totalSubCommission.div(subAmount).mul(100)
                  : commissionDefaultPct;
                const vendorNet = subAmount.minus(totalSubCommission);

                return {
                  suborderNumber: `${orderNumber}-V${idx + 1}`,
                  vendorId: sub.vendorId,
                  storeId: sub.storeId,
                  status: initialSubStatus,
                  subtotalAmount: new Prisma.Decimal(sub.subtotalAmount),
                  deliveryFee: new Prisma.Decimal(sub.deliveryFee),
                  packagingFee: new Prisma.Decimal(sub.packagingFee),
                  taxAmount: new Prisma.Decimal(sub.taxAmount),
                  commissionRatePct: new Prisma.Decimal(effectiveRatePct.toFixed(3)),
                  commissionAmount: new Prisma.Decimal(totalSubCommission.toFixed(2)),
                  vendorNetPayable: new Prisma.Decimal(vendorNet.toFixed(2)),
                  payableAmount: new Prisma.Decimal(suborderPayables[idx]),
                  distanceKm: new Prisma.Decimal(sub.distanceKm),
                  items: {
                    create: resolvedItems,
                  },
                  statusHistory: {
                    create: {
                      fromStatus: null,
                      toStatus: initialSubStatus,
                      actorId: user.userId,
                      actorRole: user.role,
                      reason: 'Order created at checkout',
                    },
                  },
                };
              }),
            },
          },
          include: { suborders: { include: { items: true } }, addressSnapshot: true },
        });

        await tx.transactionalOutbox.create({
          data: {
            eventId: createdEventId,
            aggregateType: 'Order',
            aggregateId: order.id,
            eventName: DomainEventName.ORDER_CREATED,
            payload: this.orderCreatedPayload(order) as unknown as Prisma.InputJsonValue,
          },
        });

        return order;
      });
    } catch (err) {
      // Saga compensation: release atomic inventory reservation if order creation failed
      await this.settleReservedStock('release', orderId, undefined, 'ORDER_CREATION_FAILED');
      throw err;
    }

    // The order exists from here on; nothing below may fail it or give its stock back
    await axios
      .delete(`${commerceUrl}/cart`, { headers: internalHeaders, timeout: 3000 })
      .catch(() => undefined);

    const published = await this.rabbitmq.publish(
      DomainEventName.ORDER_CREATED,
      this.orderCreatedPayload(createdOrder),
      { producer: 'order-service', eventId: createdEventId },
    );
    if (published) await this.markOutboxPublished(createdEventId);

    return createdOrder;
  }

  private orderCreatedPayload(order: {
    id: string;
    orderNumber: string;
    customerId: string;
    paymentMethod: string;
    finalPayableAmount: Prisma.Decimal;
    currency: string;
    suborders: Array<{ id: string; vendorId: string; storeId: string; payableAmount: Prisma.Decimal }>;
  }): OrderCreatedPayload {
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      paymentMethod: order.paymentMethod,
      totalAmount: order.finalPayableAmount.toFixed(2),
      currency: order.currency,
      suborders: order.suborders.map((s) => ({
        suborderId: s.id,
        vendorId: s.vendorId,
        storeId: s.storeId,
        payableAmount: s.payableAmount.toFixed(2),
      })),
    };
  }

  async getMyOrders(customerId: string) {
    return this.prisma.order.findMany({
      where: { customerId },
      include: { suborders: { include: { items: true } }, addressSnapshot: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOrderDetail(user: RequestUserContext, orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        suborders: { include: { items: true, statusHistory: true } },
        addressSnapshot: true,
        payments: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    assertResourceOwnership(user, order.customerId);
    return order;
  }

  async getVendorSuborders(user: RequestUserContext, status?: string) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const where: Prisma.VendorSuborderWhereInput = { vendorId: user.vendorId };
    if (status && status !== 'ALL') {
      where.status = status as SuborderStatusType;
    }
    return this.prisma.vendorSuborder.findMany({
      where,
      include: {
        items: true,
        order: {
          select: {
            id: true,
            orderNumber: true,
            paymentMethod: true,
            paymentStatus: true,
            status: true,
            currency: true,
            placedAt: true,
            addressSnapshot: true,
          },
        },
        returnRequests: { select: { id: true, status: true, requestedAmount: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getVendorSuborderDetail(user: RequestUserContext, suborderId: string) {
    const suborder = await this.prisma.vendorSuborder.findUnique({
      where: { id: suborderId },
      include: {
        items: true,
        statusHistory: { orderBy: { createdAt: 'desc' } },
        cancellations: true,
        returnRequests: true,
        settlements: true,
        order: {
          select: {
            id: true,
            orderNumber: true,
            paymentMethod: true,
            paymentStatus: true,
            status: true,
            currency: true,
            placedAt: true,
            addressSnapshot: true,
          },
        },
      },
    });
    if (!suborder) throw new NotFoundException('Seller suborder not found');
    assertVendorTenantIsolation(user, suborder.vendorId, false);
    return suborder;
  }

  async transitionSuborderStatus(
    user: RequestUserContext,
    suborderId: string,
    dto: UpdateSuborderStatusDto,
    allowAdmin = true,
  ) {
    const suborder = await this.prisma.vendorSuborder.findUnique({
      where: { id: suborderId },
      include: {
        items: true,
        order: {
          include: {
            addressSnapshot: true,
            suborders: { select: { id: true, payableAmount: true } },
          },
        },
      },
    });
    if (!suborder) throw new NotFoundException('Seller suborder not found');
    assertVendorTenantIsolation(user, suborder.vendorId, allowAdmin);

    const targetStatus = dto.status as unknown as SuborderStatusType;
    if (!allowAdmin) {
      const sellerAllowedTargets: SuborderStatusType[] = [
        SuborderStatusType.ACCEPTED,
        SuborderStatusType.PROCESSING,
        SuborderStatusType.READY_FOR_PICKUP,
        SuborderStatusType.CANCELLED,
      ];
      if (!sellerAllowedTargets.includes(targetStatus)) {
        throw new ForbiddenException({
          message: `Sellers cannot directly transition suborders to ${targetStatus}`,
          errorCode: 'SELLER_TRANSITION_RESTRICTED',
        });
      }
      if (targetStatus === SuborderStatusType.CANCELLED && !dto.reason?.trim()) {
        throw new BadRequestException('A cancellation reason is required');
      }
    }

    const allowed = ALLOWED_SUBORDER_TRANSITIONS[suborder.status] ?? [];
    if (!allowed.includes(targetStatus)) {
      throw new ConflictException({
        message: `Invalid suborder status transition from ${suborder.status} to ${targetStatus}`,
        errorCode: 'INVALID_ORDER_TRANSITION',
      });
    }

    const payable = resolveSuborderPayables(suborder.order).get(suborder.id) ?? '0.00';
    const snap = suborder.order.addressSnapshot;
    const store = await lookupStores(this.configService, [suborder.storeId])
      .then((stores) => stores.get(suborder.storeId))
      .catch(() => undefined);
    const dispatchPayload = {
      // logistics-service looks the shop up itself when it only gets these defaults
      pickupLat: store?.latitude ?? 27.7172,
      pickupLng: store?.longitude ?? 85.324,
      orderId: suborder.orderId,
      suborderId: suborder.id,
      vendorId: suborder.vendorId,
      storeId: suborder.storeId,
      customerId: suborder.order.customerId,
      preparationStatus:
        targetStatus === SuborderStatusType.READY_FOR_PICKUP ? 'READY_FOR_PICKUP' : 'PACKING',
      productIds: suborder.items.map((item) => item.productId),
      distanceKm: Number(suborder.distanceKm),
      dropLat: Number(snap?.latitude ?? 27.7172),
      dropLng: Number(snap?.longitude ?? 85.324),
      dropAddress: snap ? `${snap.street}, ${snap.municipality}, ${snap.district}` : null,
      customerName: snap?.fullName || null,
      customerPhone: snap?.phone || null,
      codAmountToCollect:
        suborder.order.paymentMethod === PaymentMethodType.COD ? payable : '0.00',
    };
    const readyEventId = createOutboxEventId();

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const timestamps: Prisma.VendorSuborderUpdateInput = {};
      if (targetStatus === SuborderStatusType.ACCEPTED) timestamps.acceptedAt = new Date();
      if (targetStatus === SuborderStatusType.READY_FOR_PICKUP)
        timestamps.readyForPickupAt = new Date();
      if (targetStatus === SuborderStatusType.DISPATCHED) timestamps.dispatchedAt = new Date();
      if (targetStatus === SuborderStatusType.DELIVERED) timestamps.deliveredAt = new Date();

      const res = await tx.vendorSuborder.update({
        where: { id: suborderId },
        data: { status: targetStatus, ...timestamps },
      });

      await tx.orderStatusHistory.create({
        data: {
          suborderId,
          fromStatus: suborder.status,
          toStatus: targetStatus,
          actorId: user.userId,
          actorRole: user.role,
          reason: dto.reason,
        },
      });

      if (targetStatus === SuborderStatusType.CANCELLED) {
        await tx.orderCancellation.create({
          data: {
            orderId: suborder.orderId,
            suborderId: suborder.id,
            requestedBy: user.userId,
            requesterRole: user.role,
            reason: dto.reason?.trim() || 'Cancelled by seller',
            refundAmount: new Prisma.Decimal(payable),
          },
        });
      }

      if (targetStatus === SuborderStatusType.READY_FOR_PICKUP) {
        await tx.transactionalOutbox.create({
          data: {
            eventId: readyEventId,
            aggregateType: 'VendorSuborder',
            aggregateId: suborderId,
            eventName: DomainEventName.ORDER_READY_FOR_PICKUP,
            payload: dispatchPayload,
          },
        });
      }

      return res;
    });

    if (
      targetStatus === SuborderStatusType.ACCEPTED ||
      targetStatus === SuborderStatusType.PROCESSING ||
      targetStatus === SuborderStatusType.READY_FOR_PICKUP
    ) {
      const published =
        targetStatus === SuborderStatusType.READY_FOR_PICKUP
          ? await this.rabbitmq.publish(DomainEventName.ORDER_READY_FOR_PICKUP, dispatchPayload, {
              producer: 'order-service',
              eventId: readyEventId,
            })
          : false;
      if (published) await this.markOutboxPublished(readyEventId);

      if (!published) {
        const logisticsUrl = this.configService.get<string>(
          'LOGISTICS_SERVICE_URL',
          'http://localhost:3009',
        );
        await axios
          .post(
            `${logisticsUrl}/dispatch/request`,
            {
              orderId: dispatchPayload.orderId,
              suborderId: dispatchPayload.suborderId,
              vendorId: dispatchPayload.vendorId,
              storeId: dispatchPayload.storeId,
              customerId: dispatchPayload.customerId,
              preparationStatus: dispatchPayload.preparationStatus,
              productIds: dispatchPayload.productIds,
              pickupLat: dispatchPayload.pickupLat,
              pickupLng: dispatchPayload.pickupLng,
              dropLat: dispatchPayload.dropLat,
              dropLng: dispatchPayload.dropLng,
              distanceKm: dispatchPayload.distanceKm,
              codAmountToCollect: dispatchPayload.codAmountToCollect,
              dropAddress: dispatchPayload.dropAddress || undefined,
              customerName: dispatchPayload.customerName || undefined,
              customerPhone: dispatchPayload.customerPhone || undefined,
            },
            { headers: this.systemHeaders(), timeout: 8000 },
          )
          .catch((err: unknown) => {
            this.logger.warn(
              `Direct logistics dispatch fallback failed: ${err instanceof Error ? err.message : String(err)}`,
            );
          });
      }
    }

    if (
      targetStatus === SuborderStatusType.DISPATCHED ||
      targetStatus === SuborderStatusType.DELIVERED
    ) {
      await this.commitSuborderStock(suborder.id);
    }

    if (targetStatus === SuborderStatusType.CANCELLED) {
      await this.compensateCancelledSuborders(
        suborder.orderId,
        [suborder.id],
        dto.reason?.trim() || 'Cancelled by seller',
      );
    }

    return updated;
  }

  /** Cancels the given suborders that are still cancellable and returns the ids it cancelled. */
  private async cancelSubordersInTx(
    tx: Prisma.TransactionClient,
    order: {
      id: string;
      finalPayableAmount: Prisma.Decimal;
      suborders: Array<{ id: string; status: SuborderStatusType; payableAmount: Prisma.Decimal }>;
    },
    suborderIds: string[],
    actor: CancellationActor,
    reason: string,
  ): Promise<string[]> {
    const payables = resolveSuborderPayables(order);
    const cancelled: string[] = [];
    for (const sub of order.suborders.filter((s) => suborderIds.includes(s.id))) {
      const res = await tx.vendorSuborder.updateMany({
        where: { id: sub.id, status: { in: CANCELLABLE_SUBORDER_STATUSES } },
        data: { status: SuborderStatusType.CANCELLED },
      });
      if (res.count === 0) continue;
      cancelled.push(sub.id);
      await tx.orderStatusHistory.create({
        data: {
          suborderId: sub.id,
          fromStatus: sub.status,
          toStatus: SuborderStatusType.CANCELLED,
          actorId: actor.id,
          actorRole: actor.role,
          reason,
        },
      });
      await tx.orderCancellation.create({
        data: {
          orderId: order.id,
          suborderId: sub.id,
          requestedBy: actor.id,
          requesterRole: actor.role,
          reason,
          refundAmount: new Prisma.Decimal(payables.get(sub.id) ?? '0.00'),
        },
      });
    }
    return cancelled;
  }

  private async compensateCancelledSuborders(
    orderId: string,
    cancelledSuborderIds: string[],
    reason: string,
  ): Promise<void> {
    if (cancelledSuborderIds.length === 0) return;

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        suborders: { include: { items: { select: { variantId: true } } } },
        payments: true,
      },
    });
    if (!order) return;

    const cancelledSubs = order.suborders.filter((s) => cancelledSuborderIds.includes(s.id));
    const nothingLeft = order.suborders.every(wasCancelledBeforeShipping);
    if (nothingLeft && order.status !== OrderStatusType.CANCELLED) {
      await this.prisma.order.update({
        where: { id: order.id },
        data: { status: OrderStatusType.CANCELLED },
      });
    }

    await this.settleReservedStock(
      'release',
      order.id,
      nothingLeft
        ? undefined
        : cancelledSubs.flatMap((s) =>
            s.items.map((i) => ({ storeId: s.storeId, variantId: i.variantId })),
          ),
      reason,
    );

    if (order.paymentMethod === PaymentMethodType.COD) return;
    // After a first partial refund the payment is PARTIALLY_REFUNDED but still refundable
    const paidPayment = order.payments.find(
      (p) =>
        p.status === PaymentStatusType.PAID || p.status === PaymentStatusType.PARTIALLY_REFUNDED,
    );
    if (!paidPayment) return;

    const financeUrl = this.configService.get<string>(
      'FINANCE_SERVICE_URL',
      'http://localhost:3008',
    );
    const payables = resolveSuborderPayables(order);
    for (const sub of cancelledSubs) {
      const amount = Number(payables.get(sub.id) ?? 0);
      if (amount <= 0) continue;
      await axios
        .post(
          `${financeUrl}/payments/refunds/execute`,
          {
            paymentId: paidPayment.id,
            suborderId: sub.id,
            amount,
            refundType: nothingLeft ? 'FULL' : 'PARTIAL',
            reason,
            idempotencyKey: `auto-cancel-refund:${sub.id}`,
          },
          { headers: this.systemHeaders(), timeout: 8000 },
        )
        .catch((err: unknown) => {
          this.logger.warn(
            `Prepaid refund execution deferred for suborder ${sub.id}: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }
  }

  async cancelForNoDeliveryPartner(params: {
    orderId: string;
    suborderId?: string;
    reason?: string;
  }) {
    const order = await this.prisma.order.findUnique({
      where: { id: params.orderId },
      include: { suborders: true },
    });
    if (!order) return { cancelled: false, reason: 'ORDER_NOT_FOUND' };

    const cancelReason =
      params.reason || 'Automatic cancellation: no delivery partner accepted within 15 minutes';
    const targetIds = order.suborders
      .filter((s) => !params.suborderId || s.id === params.suborderId)
      .map((s) => s.id);

    const cancelledIds = await this.prisma.runInTransaction((tx) =>
      this.cancelSubordersInTx(
        tx,
        order,
        targetIds,
        { id: 'DISPATCH_TIMEOUT_WATCHDOG', role: 'SYSTEM' },
        cancelReason,
      ),
    );
    if (cancelledIds.length === 0) {
      return { cancelled: false, reason: 'NO_ELIGIBLE_SUBORDER' };
    }

    await this.compensateCancelledSuborders(order.id, cancelledIds, cancelReason);

    await this.rabbitmq.publish(
      DomainEventName.ORDER_CANCELLED,
      {
        orderId: order.id,
        suborderId: params.suborderId ?? cancelledIds[0],
        customerId: order.customerId,
        reason: cancelReason,
        cancelledBy: 'NO_DELIVERY_PARTNER_AVAILABLE',
      },
      { producer: 'order-service' },
    );

    return { cancelled: true, orderId: order.id, cancelledSuborderIds: cancelledIds };
  }

  /**
   * Cancels an online order that was never paid, which gives its stock back.
   * Does nothing if the payment arrived in the meantime.
   */
  async cancelUnpaidOrder(orderId: string, notifyCustomer = true): Promise<boolean> {
    const reason = 'Automatic cancellation: payment was not completed in time';
    const result = await this.prisma.runInTransaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { suborders: true },
      });
      if (
        !order ||
        order.status !== OrderStatusType.PENDING_PAYMENT ||
        order.paymentStatus === PaymentStatusType.PAID
      ) {
        return null;
      }
      const cancelledIds = await this.cancelSubordersInTx(
        tx,
        order,
        order.suborders.map((s) => s.id),
        { id: 'PAYMENT_TIMEOUT_WATCHDOG', role: 'SYSTEM' },
        reason,
      );
      await tx.order.update({
        where: { id: orderId },
        data: { status: OrderStatusType.CANCELLED },
      });
      return { customerId: order.customerId, cancelledIds };
    });
    if (!result) return false;

    await this.compensateCancelledSuborders(orderId, result.cancelledIds, reason);
    if (notifyCustomer) {
      await this.rabbitmq.publish(
        DomainEventName.ORDER_CANCELLED,
        { orderId, customerId: result.customerId, reason, cancelledBy: 'PAYMENT_TIMEOUT' },
        { producer: 'order-service' },
      );
    }
    return true;
  }

  async getOrderOwnerInternal(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        orderNumber: true,
        customerId: true,
        status: true,
        paymentMethod: true,
        paymentStatus: true,
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  /** Answers `found: false` instead of 404, so callers can tell "no such order" from an outage. */
  /** Also accepts ids: the customer app opens a support ticket with the order id. */
  async findOrderByNumberInternal(orderNumber: string) {
    const number = orderNumber.trim();
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [
          { orderNumber: { equals: number, mode: 'insensitive' } },
          { suborders: { some: { suborderNumber: { equals: number, mode: 'insensitive' } } } },
          ...(isUUID(number) ? [{ id: number }, { suborders: { some: { id: number } } }] : []),
        ],
      },
      select: {
        id: true,
        orderNumber: true,
        customerId: true,
        suborders: { select: { vendorId: true, deliveryPartnerId: true } },
      },
    });
    return { found: Boolean(order), order };
  }

  /** Used by checkout to decide whether a "first order only" coupon applies. */
  async countCustomerOrdersInternal(customerId: string) {
    const count = await this.prisma.order.count({
      where: { customerId, status: { not: OrderStatusType.CANCELLED } },
    });
    return { customerId, count };
  }

  async countCouponUsageInternal(code: string, customerId: string) {
    return this.countCouponUsage(this.prisma, code, customerId);
  }

  private async countCouponUsage(
    db: Pick<Prisma.TransactionClient, 'order'>,
    code: string,
    customerId: string,
  ): Promise<{ total: number; byCustomer: number }> {
    const where = { couponCode: code, status: { not: OrderStatusType.CANCELLED } };
    const [total, byCustomer] = await Promise.all([
      db.order.count({ where }),
      db.order.count({ where: { ...where, customerId } }),
    ]);
    return { total, byCustomer };
  }

  /** Runs inside the order transaction, so two orders at once cannot both take the last use. */
  private async assertCouponUsesLeft(
    tx: Prisma.TransactionClient,
    code: string | null,
    customerId: string,
    limits?: { usageLimit: number | null; perCustomerLimit: number | null } | null,
  ): Promise<void> {
    if (!code || (!limits?.usageLimit && !limits?.perCustomerLimit)) return;
    const used = await this.countCouponUsage(tx, code, customerId);
    if (
      (limits.usageLimit && used.total >= limits.usageLimit) ||
      (limits.perCustomerLimit && used.byCustomer >= limits.perCustomerLimit)
    ) {
      throw new ConflictException({
        message: `Coupon "${code}" can no longer be used`,
        errorCode: 'COUPON_USAGE_LIMIT_REACHED',
      });
    }
  }

  async cancelOrder(user: RequestUserContext, orderId: string, dto: CancelOrderDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { suborders: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    assertResourceOwnership(user, order.customerId);

    const requested = dto.suborderId
      ? order.suborders.filter((s) => s.id === dto.suborderId)
      : order.suborders;
    if (requested.length === 0) throw new NotFoundException('Target suborder not found');

    const targets = requested.filter((s) => !wasCancelledBeforeShipping(s));
    if (targets.length === 0) {
      throw new ConflictException({
        message: 'This order is already cancelled',
        errorCode: 'ORDER_ALREADY_CANCELLED',
      });
    }
    const notCancellable = (suborderNumber: string) =>
      new ConflictException({
        message: `Suborder ${suborderNumber} cannot be cancelled once dispatched/delivered`,
        errorCode: 'CANCELLATION_NOT_ALLOWED',
      });
    for (const sub of targets) {
      if (!CANCELLABLE_SUBORDER_STATUSES.includes(sub.status)) {
        throw notCancellable(sub.suborderNumber);
      }
    }

    const cancelledIds = await this.prisma.runInTransaction(async (tx) => {
      const ids = await this.cancelSubordersInTx(
        tx,
        order,
        targets.map((s) => s.id),
        { id: user.userId, role: user.role },
        dto.reason,
      );
      // Something moved on (for example dispatched) while the customer was cancelling
      const missed = targets.find((s) => !ids.includes(s.id));
      if (missed) throw notCancellable(missed.suborderNumber);
      return ids;
    });

    await this.compensateCancelledSuborders(order.id, cancelledIds, dto.reason);

    await this.rabbitmq.publish(
      DomainEventName.ORDER_CANCELLED,
      {
        orderId: order.id,
        suborderId: dto.suborderId,
        customerId: order.customerId,
        reason: dto.reason,
      },
      { producer: 'order-service' },
    );

    return { cancelled: true, orderId, suborderId: dto.suborderId ?? null };
  }

  async adminListOrders(query: {
    status?: string;
    search?: string;
    customerIds?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    try {
      const filters: Prisma.OrderWhereInput[] = [];
      if (query.status && query.status !== 'ALL') {
        filters.push({ status: query.status as OrderStatusType });
      }
      const parsedCustomerIds = (query.customerIds || '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);
      const q = query.search?.trim();

      const searchOr: Prisma.OrderWhereInput[] = [];
      if (parsedCustomerIds.length > 0) {
        searchOr.push({ customerId: { in: parsedCustomerIds } });
      }
      if (q) {
        searchOr.push(
          { orderNumber: { contains: q, mode: 'insensitive' } },
          { customerId: { equals: q } },
          {
            suborders: {
              some: { suborderNumber: { contains: q, mode: 'insensitive' } },
            },
          },
          {
            addressSnapshot: {
              is: { fullName: { contains: q, mode: 'insensitive' } },
            },
          },
          {
            addressSnapshot: {
              is: { phone: { contains: q, mode: 'insensitive' } },
            },
          },
        );
      }
      if (searchOr.length > 0) {
        filters.push({ OR: searchOr });
      }

      const where: Prisma.OrderWhereInput = filters.length > 0 ? { AND: filters } : {};
      const [items, total] = await Promise.all([
        this.prisma.order.findMany({
          where,
          include: {
            suborders: { include: { items: true, returnRequests: true } },
            addressSnapshot: true,
            payments: true,
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.order.count({ where }),
      ]);
      return {
        sqlAvailable: true,
        items,
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    } catch {
      return {
        sqlAvailable: false,
        items: [],
        meta: { page, limit, total: 0, totalPages: 1 },
      };
    }
  }

  async adminListReturns(query: { page?: number; limit?: number }) {
    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
    try {
      const [items, total] = await Promise.all([
        this.prisma.returnRequest.findMany({
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.returnRequest.count(),
      ]);
      return {
        sqlAvailable: true,
        items,
        meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      };
    } catch {
      return {
        sqlAvailable: false,
        items: [],
        meta: { page, limit, total: 0, totalPages: 1 },
      };
    }
  }

  async getVendorReturns(user: RequestUserContext, status?: string) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const where: Prisma.ReturnRequestWhereInput = {
      suborder: { vendorId: user.vendorId },
    };
    if (status && status !== 'ALL') {
      where.status = status as ReturnStatusType;
    }
    return this.prisma.returnRequest.findMany({
      where,
      include: {
        orderItem: true,
        suborder: {
          select: {
            id: true,
            suborderNumber: true,
            status: true,
            payableAmount: true,
            vendorNetPayable: true,
            order: {
              select: {
                id: true,
                orderNumber: true,
                paymentMethod: true,
                paymentStatus: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async reviewVendorReturn(
    user: RequestUserContext,
    returnId: string,
    dto: ReviewReturnRequestDto,
  ) {
    const existing = await this.prisma.returnRequest.findUnique({
      where: { id: returnId },
      include: { suborder: true },
    });
    if (!existing) throw new NotFoundException('Return request not found');
    assertVendorTenantIsolation(user, existing.suborder.vendorId, false);

    if (
      existing.status === ReturnStatusType.REFUNDED ||
      existing.status === ReturnStatusType.REJECTED
    ) {
      throw new ConflictException(`Return request is already ${existing.status}`);
    }

    const approvedAmount =
      dto.decision === 'REJECTED'
        ? null
        : new Prisma.Decimal(dto.approvedAmount ?? Number(existing.requestedAmount));

    return this.prisma.runInTransaction(async (tx) => {
      const updated = await tx.returnRequest.update({
        where: { id: returnId },
        data: {
          status: dto.decision as ReturnStatusType,
          approvedAmount,
          reviewNote: dto.reviewNote.trim(),
          reviewedBy: user.userId,
        },
      });

      if (
        (dto.decision === 'APPROVED' || dto.decision === 'PICKUP_SCHEDULED') &&
        existing.suborder.status === SuborderStatusType.DELIVERED
      ) {
        await tx.vendorSuborder.update({
          where: { id: existing.suborderId },
          data: { status: SuborderStatusType.RETURN_REQUESTED },
        });
        await tx.orderStatusHistory.create({
          data: {
            suborderId: existing.suborderId,
            fromStatus: existing.suborder.status,
            toStatus: SuborderStatusType.RETURN_REQUESTED,
            actorId: user.userId,
            actorRole: user.role,
            reason: `Return ${dto.decision.toLowerCase()}: ${dto.reviewNote.trim()}`,
          },
        });
      }

      return updated;
    });
  }

  async getVendorAnalytics(
    user: RequestUserContext,
    query: { range?: string; from?: string; to?: string },
  ) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');

    const now = new Date();
    let startDate = new Date(now.getTime() - 30 * 86400_000);
    let endDate = now;

    if (query.from) {
      startDate = new Date(query.from);
    } else if (query.range === 'today') {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (query.range === 'yesterday') {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      startDate = y;
      endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (query.range === '7d') {
      startDate = new Date(now.getTime() - 7 * 86400_000);
    } else if (query.range === '90d') {
      startDate = new Date(now.getTime() - 90 * 86400_000);
    }
    if (query.to) {
      endDate = new Date(query.to);
    }

    const [allSuborders, rangeSuborders, rangeReturns] = await Promise.all([
      this.prisma.vendorSuborder.findMany({
        where: { vendorId: user.vendorId },
        include: {
          items: true,
          order: {
            select: { orderNumber: true, paymentMethod: true, paymentStatus: true, placedAt: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.vendorSuborder.findMany({
        where: {
          vendorId: user.vendorId,
          createdAt: { gte: startDate, lte: endDate },
        },
        include: { items: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.returnRequest.findMany({
        where: {
          suborder: { vendorId: user.vendorId },
          createdAt: { gte: startDate, lte: endDate },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let totalSales = new Decimal(0);
    let todaySales = new Decimal(0);
    let totalCommission = new Decimal(0);
    let totalNetRevenue = new Decimal(0);

    const statusCounts: Record<string, number> = {
      PENDING_PAYMENT: 0,
      PLACED: 0,
      ACCEPTED: 0,
      PROCESSING: 0,
      READY_FOR_PICKUP: 0,
      DISPATCHED: 0,
      DELIVERED: 0,
      CANCELLED: 0,
      RETURN_REQUESTED: 0,
      RETURNED: 0,
      REFUNDED: 0,
    };

    for (const sub of allSuborders) {
      statusCounts[sub.status] = (statusCounts[sub.status] ?? 0) + 1;
      const isValidRevenue =
        sub.status !== SuborderStatusType.CANCELLED &&
        sub.status !== SuborderStatusType.PENDING_PAYMENT &&
        sub.status !== SuborderStatusType.REFUNDED;

      if (isValidRevenue) {
        totalSales = totalSales.plus(sub.payableAmount.toString());
        totalCommission = totalCommission.plus(sub.commissionAmount.toString());
        totalNetRevenue = totalNetRevenue.plus(sub.vendorNetPayable.toString());
        if (sub.createdAt >= todayStart) {
          todaySales = todaySales.plus(sub.payableAmount.toString());
        }
      }
    }

    const dailyMap = new Map<
      string,
      {
        date: string;
        sales: number;
        netRevenue: number;
        orders: number;
        cancelled: number;
        returns: number;
      }
    >();
    const topProductsMap = new Map<
      string,
      { productId: string; productTitle: string; sku: string; unitsSold: number; revenue: number }
    >();

    for (const sub of rangeSuborders) {
      const dateKey = sub.createdAt.toISOString().slice(0, 10);
      const entry = dailyMap.get(dateKey) ?? {
        date: dateKey,
        sales: 0,
        netRevenue: 0,
        orders: 0,
        cancelled: 0,
        returns: 0,
      };
      entry.orders += 1;
      if (sub.status === SuborderStatusType.CANCELLED) {
        entry.cancelled += 1;
      } else if (sub.status !== SuborderStatusType.PENDING_PAYMENT) {
        entry.sales += Number(sub.payableAmount);
        entry.netRevenue += Number(sub.vendorNetPayable);
        for (const item of sub.items) {
          const prod = topProductsMap.get(item.productId) ?? {
            productId: item.productId,
            productTitle: item.productTitle,
            sku: item.sku,
            unitsSold: 0,
            revenue: 0,
          };
          prod.unitsSold += item.quantity;
          prod.revenue += Number(item.lineTotal);
          topProductsMap.set(item.productId, prod);
        }
      }
      dailyMap.set(dateKey, entry);
    }

    for (const ret of rangeReturns) {
      const dateKey = ret.createdAt.toISOString().slice(0, 10);
      const entry = dailyMap.get(dateKey) ?? {
        date: dateKey,
        sales: 0,
        netRevenue: 0,
        orders: 0,
        cancelled: 0,
        returns: 0,
      };
      entry.returns += 1;
      dailyMap.set(dateKey, entry);
    }

    const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    const weeklyMap = new Map<
      string,
      { period: string; sales: number; orders: number; returns: number }
    >();
    const monthlyMap = new Map<
      string,
      { period: string; sales: number; orders: number; returns: number }
    >();

    for (const d of dailySeries) {
      const dt = new Date(d.date);
      const dayOfWeek = dt.getUTCDay();
      const diff = dt.getUTCDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
      const weekStart = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), diff))
        .toISOString()
        .slice(0, 10);
      const w = weeklyMap.get(weekStart) ?? { period: weekStart, sales: 0, orders: 0, returns: 0 };
      w.sales += d.sales;
      w.orders += d.orders;
      w.returns += d.returns;
      weeklyMap.set(weekStart, w);

      const monthKey = d.date.slice(0, 7);
      const m = monthlyMap.get(monthKey) ?? { period: monthKey, sales: 0, orders: 0, returns: 0 };
      m.sales += d.sales;
      m.orders += d.orders;
      m.returns += d.returns;
      monthlyMap.set(monthKey, m);
    }

    const returnRequestsCount = await this.prisma.returnRequest.count({
      where: { suborder: { vendorId: user.vendorId } },
    });

    const activeOrderCount =
      allSuborders.length - (statusCounts.CANCELLED ?? 0) - (statusCounts.PENDING_PAYMENT ?? 0);

    return {
      currency: 'NPR',
      dateRange: { from: startDate.toISOString(), to: endDate.toISOString() },
      kpis: {
        totalSales: Number(totalSales.toFixed(2)),
        todaySales: Number(todaySales.toFixed(2)),
        totalCommission: Number(totalCommission.toFixed(2)),
        netRevenue: Number(totalNetRevenue.toFixed(2)),
        totalOrders: allSuborders.length,
        pendingOrders: statusCounts.PLACED ?? 0,
        processingOrders:
          (statusCounts.ACCEPTED ?? 0) +
          (statusCounts.PROCESSING ?? 0) +
          (statusCounts.READY_FOR_PICKUP ?? 0),
        shippedOrders: statusCounts.DISPATCHED ?? 0,
        deliveredOrders: statusCounts.DELIVERED ?? 0,
        cancelledOrders: statusCounts.CANCELLED ?? 0,
        returnRequestsCount,
        avgOrderValue:
          activeOrderCount > 0 ? Number(totalSales.div(activeOrderCount).toFixed(2)) : 0,
      },
      orderStatusDistribution: Object.entries(statusCounts)
        .filter(([, count]) => count > 0)
        .map(([status, count]) => ({ status, count })),
      charts: {
        daily: dailySeries,
        weekly: Array.from(weeklyMap.values()),
        monthly: Array.from(monthlyMap.values()),
      },
      topProducts: Array.from(topProductsMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 10),
      recentOrders: allSuborders.slice(0, 8),
    };
  }

  async getCustomerDeletionEligibilityInternal(customerId: string) {
    const activeSuborderStatuses: SuborderStatusType[] = [
      SuborderStatusType.PENDING_PAYMENT,
      SuborderStatusType.PLACED,
      SuborderStatusType.ACCEPTED,
      SuborderStatusType.PROCESSING,
      SuborderStatusType.READY_FOR_PICKUP,
      SuborderStatusType.DISPATCHED,
      SuborderStatusType.RETURN_REQUESTED,
    ];
    const terminalReturnStatuses: ReturnStatusType[] = [
      ReturnStatusType.REJECTED,
      ReturnStatusType.REFUNDED,
      ReturnStatusType.COMPLETED,
      ReturnStatusType.CANCELLED,
    ];

    const [activeSubordersCount, openReturnsCount, openReplacementsCount] = await Promise.all([
      this.prisma.vendorSuborder.count({
        where: {
          order: { customerId },
          status: { in: activeSuborderStatuses },
        },
      }),
      this.prisma.returnRequest.count({
        where: {
          customerId,
          status: { notIn: terminalReturnStatuses },
        },
      }),
      this.prisma.replacementExchangeRequest.count({
        where: {
          customerId,
          status: { notIn: ['COMPLETED', 'REJECTED', 'CANCELLED'] },
        },
      }),
    ]);

    const blockers: string[] = [];
    if (activeSubordersCount > 0) {
      blockers.push(
        `You still have ${activeSubordersCount} active order${activeSubordersCount > 1 ? 's' : ''} in progress. Please wait until delivery or cancellation is completed.`,
      );
    }
    if (openReturnsCount > 0) {
      blockers.push(
        `You have ${openReturnsCount} open return or refund request${openReturnsCount > 1 ? 's' : ''} pending resolution.`,
      );
    }
    if (openReplacementsCount > 0) {
      blockers.push(
        `You have ${openReplacementsCount} open replacement or exchange request${openReplacementsCount > 1 ? 's' : ''} in progress.`,
      );
    }

    return {
      customerId,
      eligible: blockers.length === 0,
      activeSubordersCount,
      openReturnsCount,
      openReplacementsCount,
      blockers,
    };
  }
}
