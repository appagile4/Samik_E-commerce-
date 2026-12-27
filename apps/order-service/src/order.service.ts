import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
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
import { CryptoSecurityUtil } from '@app/authentication';
import { assertResourceOwnership, assertVendorTenantIsolation } from '@app/authorization';
import { Permission, RequestUserContext, resolveDeliveryAddressDefaults, UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import {
  CancelOrderDto,
  CreateReturnRequestDto,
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
    suborders: Array<{
      vendorId: string;
      storeId: string;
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

    try {
      // 3. Persist Parent Order + Vendor Suborders + Address Snapshot + Outbox in 1 ACID tx
      const createdOrder = await this.prisma.runInTransaction(async (tx) => {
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
                const payable = subAmount
                  .plus(sub.deliveryFee)
                  .plus(sub.packagingFee)
                  .plus(sub.taxAmount);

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
                  payableAmount: new Prisma.Decimal(payable.toFixed(2)),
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
            eventId: randomUUID(),
            aggregateType: 'Order',
            aggregateId: order.id,
            eventName: DomainEventName.ORDER_CREATED,
            payload: {
              orderId: order.id,
              orderNumber: order.orderNumber,
              customerId: user.userId,
              paymentMethod: dto.paymentMethod,
              totalAmount: quote.breakdown.finalPayableAmount,
            },
          },
        });

        return order;
      });

      // Clear customer cart asynchronously (non-blocking)
      await axios
        .delete(`${commerceUrl}/cart`, { headers: internalHeaders, timeout: 3000 })
        .catch(() => undefined);

      await this.rabbitmq.publish(
        DomainEventName.ORDER_CREATED,
        {
          orderId: createdOrder.id,
          orderNumber: createdOrder.orderNumber,
          customerId: user.userId,
          totalAmount: quote.breakdown.finalPayableAmount,
        },
        { producer: 'order-service' },
      );

      return createdOrder;
    } catch (err) {
      // Saga compensation: release atomic inventory reservation if order creation failed
      await axios
        .post(
          `${inventoryUrl}/inventory/reservations/${orderId}/release`,
          { reason: 'ORDER_CREATION_FAILED' },
          { headers: internalHeaders, timeout: 5000 },
        )
        .catch(() => undefined);
      throw err;
    }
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
      include: { items: true, order: { include: { addressSnapshot: true } } },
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
            refundAmount: suborder.payableAmount,
          },
        });
      }

      if (targetStatus === SuborderStatusType.READY_FOR_PICKUP) {
        await tx.transactionalOutbox.create({
          data: {
            eventId: randomUUID(),
            aggregateType: 'VendorSuborder',
            aggregateId: suborderId,
            eventName: DomainEventName.ORDER_READY_FOR_PICKUP,
            payload: {
              orderId: suborder.orderId,
              suborderId: suborder.id,
              vendorId: suborder.vendorId,
              storeId: suborder.storeId,
              distanceKm: Number(suborder.distanceKm),
              dropLat: Number(suborder.order.addressSnapshot?.latitude ?? 27.7172),
              dropLng: Number(suborder.order.addressSnapshot?.longitude ?? 85.324),
              codAmountToCollect:
                suborder.order.paymentMethod === PaymentMethodType.COD
                  ? suborder.payableAmount.toFixed(2)
                  : '0.00',
            },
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
      const snap = suborder.order.addressSnapshot;
      const prepStatus =
        targetStatus === SuborderStatusType.READY_FOR_PICKUP ? 'READY_FOR_PICKUP' : 'PACKING';
      const dispatchPayload = {
        orderId: suborder.orderId,
        suborderId: suborder.id,
        vendorId: suborder.vendorId,
        storeId: suborder.storeId,
        customerId: suborder.order.customerId,
        preparationStatus: prepStatus,
        productIds: suborder.items.map((item) => item.productId),
        distanceKm: Number(suborder.distanceKm),
        dropLat: Number(snap?.latitude ?? 27.7172),
        dropLng: Number(snap?.longitude ?? 85.324),
        dropAddress: snap ? `${snap.street}, ${snap.municipality}, ${snap.district}` : null,
        customerName: snap?.fullName || null,
        customerPhone: snap?.phone || null,
        codAmountToCollect:
          suborder.order.paymentMethod === PaymentMethodType.COD
            ? suborder.payableAmount.toFixed(2)
            : '0.00',
      };

      const published =
        targetStatus === SuborderStatusType.READY_FOR_PICKUP
          ? await this.rabbitmq
              .publish(DomainEventName.ORDER_READY_FOR_PICKUP, dispatchPayload, {
                producer: 'order-service',
              })
              .catch(() => false)
          : false;

      if (!published) {
        const logisticsUrl = this.configService.get<string>(
          'LOGISTICS_SERVICE_URL',
          'http://localhost:3009',
        );
        const systemCtx: RequestUserContext = {
          userId: 'order-service',
          email: 'orders@shopixo.internal',
          role: UserRole.SUPER_ADMIN,
          permissions: Object.values(Permission),
        };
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
              pickupLat: 27.7172,
              pickupLng: 85.324,
              dropLat: dispatchPayload.dropLat,
              dropLng: dispatchPayload.dropLng,
              distanceKm: dispatchPayload.distanceKm,
              codAmountToCollect: dispatchPayload.codAmountToCollect,
              dropAddress: dispatchPayload.dropAddress || undefined,
              customerName: dispatchPayload.customerName || undefined,
              customerPhone: dispatchPayload.customerPhone || undefined,
            },
            { headers: this.buildInternalHeaders(systemCtx), timeout: 8000 },
          )
          .catch((err: unknown) => {
            this.logger.warn(
              `Direct logistics dispatch fallback failed: ${err instanceof Error ? err.message : String(err)}`,
            );
          });
      }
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

  private async compensateCancelledSuborders(
    orderId: string,
    cancelledSuborderIds: string[],
    reason: string,
  ): Promise<void> {
    if (cancelledSuborderIds.length === 0) return;

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { suborders: true, payments: true },
    });
    if (!order) return;

    const systemCtx: RequestUserContext = {
      userId: 'order-service',
      email: 'orders@shopixo.internal',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    };
    const headers = this.buildInternalHeaders(systemCtx);

    const remainingActive = order.suborders.filter((s) => s.status !== SuborderStatusType.CANCELLED);
    if (remainingActive.length === 0) {
      if (order.status !== OrderStatusType.CANCELLED) {
        await this.prisma.order.update({
          where: { id: order.id },
          data: { status: OrderStatusType.CANCELLED },
        });
      }
      const inventoryUrl = this.configService.get<string>(
        'INVENTORY_SERVICE_URL',
        'http://localhost:3004',
      );
      await axios
        .post(
          `${inventoryUrl}/inventory/reservations/${order.id}/release`,
          { reason },
          { headers, timeout: 6000 },
        )
        .catch((err: unknown) => {
          this.logger.warn(
            `Inventory reservation release failed for ${order.id}: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }

    if (order.paymentMethod !== PaymentMethodType.COD) {
      const paidPayment = order.payments.find((p) => p.status === PaymentStatusType.PAID);
      if (paidPayment) {
        const financeUrl = this.configService.get<string>(
          'FINANCE_SERVICE_URL',
          'http://localhost:3007',
        );
        for (const subId of cancelledSuborderIds) {
          const sub = order.suborders.find((s) => s.id === subId);
          if (!sub) continue;
          const amount =
            order.suborders.length === 1 && remainingActive.length === 0
              ? Number(order.finalPayableAmount)
              : Number(sub.payableAmount);
          if (amount <= 0) continue;
          await axios
            .post(
              `${financeUrl}/payments/refunds/execute`,
              {
                paymentId: paidPayment.id,
                suborderId: sub.id,
                amount,
                refundType: remainingActive.length === 0 ? 'FULL' : 'PARTIAL',
                reason,
                idempotencyKey: `auto-cancel-refund:${sub.id}`,
              },
              { headers, timeout: 8000 },
            )
            .catch((err: unknown) => {
              this.logger.warn(
                `Prepaid refund execution deferred for suborder ${sub.id}: ${err instanceof Error ? err.message : String(err)}`,
              );
            });
        }
      }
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

    const targets = params.suborderId
      ? order.suborders.filter((s) => s.id === params.suborderId)
      : order.suborders;
    const eligible = targets.filter(
      (s) =>
        s.status !== SuborderStatusType.DISPATCHED &&
        s.status !== SuborderStatusType.DELIVERED &&
        s.status !== SuborderStatusType.CANCELLED &&
        s.status !== SuborderStatusType.REFUNDED,
    );
    if (eligible.length === 0) {
      return { cancelled: false, reason: 'NO_ELIGIBLE_SUBORDER' };
    }

    const cancelReason =
      params.reason || 'Automatic cancellation: no delivery partner accepted within 15 minutes';

    await this.prisma.runInTransaction(async (tx) => {
      for (const sub of eligible) {
        await tx.vendorSuborder.update({
          where: { id: sub.id },
          data: { status: SuborderStatusType.CANCELLED },
        });
        await tx.orderStatusHistory.create({
          data: {
            suborderId: sub.id,
            fromStatus: sub.status,
            toStatus: SuborderStatusType.CANCELLED,
            actorId: 'DISPATCH_TIMEOUT_WATCHDOG',
            actorRole: 'SYSTEM',
            reason: cancelReason,
          },
        });
        await tx.orderCancellation.create({
          data: {
            orderId: order.id,
            suborderId: sub.id,
            requestedBy: 'SYSTEM',
            requesterRole: 'SYSTEM',
            reason: cancelReason,
            refundAmount: sub.payableAmount,
          },
        });
      }
    });

    const cancelledIds = eligible.map((s) => s.id);
    await this.compensateCancelledSuborders(order.id, cancelledIds, cancelReason);

    await this.rabbitmq
      .publish(
        DomainEventName.ORDER_CANCELLED,
        {
          orderId: order.id,
          suborderId: params.suborderId ?? cancelledIds[0],
          customerId: order.customerId,
          reason: cancelReason,
          cancelledBy: 'NO_DELIVERY_PARTNER_AVAILABLE',
        },
        { producer: 'order-service' },
      )
      .catch(() => undefined);

    return { cancelled: true, orderId: order.id, cancelledSuborderIds: cancelledIds };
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

  async cancelOrder(user: RequestUserContext, orderId: string, dto: CancelOrderDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { suborders: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    assertResourceOwnership(user, order.customerId);

    const targets = dto.suborderId
      ? order.suborders.filter((s) => s.id === dto.suborderId)
      : order.suborders;
    if (targets.length === 0) throw new NotFoundException('Target suborder not found');

    for (const sub of targets) {
      if (
        sub.status === SuborderStatusType.DISPATCHED ||
        sub.status === SuborderStatusType.DELIVERED
      ) {
        throw new ConflictException({
          message: `Suborder ${sub.suborderNumber} cannot be cancelled once dispatched/delivered`,
          errorCode: 'CANCELLATION_NOT_ALLOWED',
        });
      }
    }

    await this.prisma.runInTransaction(async (tx) => {
      for (const sub of targets) {
        await tx.vendorSuborder.update({
          where: { id: sub.id },
          data: { status: SuborderStatusType.CANCELLED },
        });
        await tx.orderStatusHistory.create({
          data: {
            suborderId: sub.id,
            fromStatus: sub.status,
            toStatus: SuborderStatusType.CANCELLED,
            actorId: user.userId,
            actorRole: user.role,
            reason: dto.reason,
          },
        });
        await tx.orderCancellation.create({
          data: {
            orderId: order.id,
            suborderId: sub.id,
            requestedBy: user.userId,
            requesterRole: user.role,
            reason: dto.reason,
            refundAmount: sub.payableAmount,
          },
        });
      }

      if (!dto.suborderId) {
        await tx.order.update({
          where: { id: order.id },
          data: { status: OrderStatusType.CANCELLED },
        });
      }
    });

    await this.compensateCancelledSuborders(
      order.id,
      targets.map((s) => s.id),
      dto.reason,
    );

    await this.rabbitmq.publish(
      DomainEventName.ORDER_CANCELLED,
      { orderId: order.id, suborderId: dto.suborderId, customerId: order.customerId, reason: dto.reason },
      { producer: 'order-service' },
    );

    return { cancelled: true, orderId, suborderId: dto.suborderId ?? null };
  }

  async createReturnRequest(user: RequestUserContext, dto: CreateReturnRequestDto) {
    const suborder = await this.prisma.vendorSuborder.findUnique({
      where: { id: dto.suborderId },
      include: { order: true },
    });
    if (!suborder) throw new NotFoundException('Suborder not found');
    assertResourceOwnership(user, suborder.order.customerId);

    if (suborder.status !== SuborderStatusType.DELIVERED) {
      throw new BadRequestException('Returns can only be requested on delivered suborders');
    }

    return this.prisma.returnRequest.create({
      data: {
        suborderId: dto.suborderId,
        orderItemId: dto.orderItemId,
        customerId: user.userId,
        quantity: dto.quantity,
        reason: dto.reason,
        description: dto.description,
        evidenceUrls: dto.evidenceUrls ?? [],
        refundPreference: dto.refundPreference,
        requestedAmount: new Prisma.Decimal(dto.requestedAmount ?? 0),
      },
    });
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
