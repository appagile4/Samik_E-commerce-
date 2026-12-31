import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, ReturnStatusType, SuborderStatusType } from '@prisma/client';
import axios from 'axios';
import { randomUUID } from 'crypto';
import Decimal from 'decimal.js';
import { buildServiceHeaders, CryptoSecurityUtil, lookupStores } from '@app/authentication';
import { assertResourceOwnership, assertVendorTenantIsolation } from '@app/authorization';
import { RequestUserContext, UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import {
  CreateReplacementExchangeDto,
  CreateReturnRequestDto,
  RecordReturnInspectionDto,
  ReviewReplacementExchangeDto,
  ReviewReturnRequestDto,
  UpsertReturnPolicyDto,
} from './dto/order.dto';

/** Requests that were turned down do not use up the purchased quantity. */
const CLOSED_RETURN_STATUSES: ReturnStatusType[] = [
  ReturnStatusType.REJECTED,
  ReturnStatusType.CANCELLED,
];

@Injectable()
export class ReturnsReplacementsService {
  private readonly logger = new Logger(ReturnsReplacementsService.name);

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

  async upsertReturnPolicy(admin: RequestUserContext, dto: UpsertReturnPolicyDto) {
    if (
      typeof dto.returnWindowDays !== 'number' ||
      !Number.isFinite(dto.returnWindowDays) ||
      !Number.isInteger(dto.returnWindowDays) ||
      dto.returnWindowDays < 1 ||
      dto.returnWindowDays > 365
    ) {
      throw new BadRequestException({
        message: 'Return window must be a whole number between 1 and 365 days.',
        errorCode: 'INVALID_RETURN_WINDOW_DAYS',
      });
    }

    await this.prisma.returnPolicyConfig.updateMany({
      where: {
        scopeType: dto.scopeType,
        scopeId: dto.scopeId ?? null,
        isActive: true,
      },
      data: { isActive: false },
    });

    return this.prisma.returnPolicyConfig.create({
      data: {
        scopeType: dto.scopeType,
        scopeId: dto.scopeId ?? null,
        returnWindowDays: dto.returnWindowDays,
        isReturnable: dto.isReturnable ?? true,
        replacementAllowed: dto.replacementAllowed ?? true,
        exchangeAllowed: dto.exchangeAllowed ?? true,
        evidenceRequired: dto.evidenceRequired ?? false,
        restockingFeePct: new Prisma.Decimal(dto.restockingFeePct ?? 0),
        allowedReasons: dto.allowedReasons ?? [
          'DAMAGED_ON_ARRIVAL',
          'DEFECTIVE_PRODUCT',
          'WRONG_ITEM_DELIVERED',
          'SIZE_FIT_ISSUE',
          'NOT_AS_DESCRIBED',
        ],
        exclusionsNote: dto.exclusionsNote ?? null,
        isActive: true,
        updatedBy: admin.userId,
      },
    });
  }

  async listReturnPolicies() {
    return this.prisma.returnPolicyConfig.findMany({
      orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  async resolvePolicy(params: { vendorId: string; categoryId?: string; productId?: string }) {
    const policies = await this.prisma.returnPolicyConfig.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    });
    const order = [
      { type: 'PRODUCT', id: params.productId },
      { type: 'SELLER', id: params.vendorId },
      { type: 'CATEGORY', id: params.categoryId },
      { type: 'GLOBAL', id: undefined },
    ];
    for (const p of order) {
      const hit = policies.find((c) => c.scopeType === p.type && (!p.id || c.scopeId === p.id));
      if (hit) return hit;
    }
    return {
      scopeType: 'DEFAULT',
      returnWindowDays: 7,
      isReturnable: true,
      replacementAllowed: true,
      exchangeAllowed: true,
      evidenceRequired: false,
      restockingFeePct: new Prisma.Decimal(0),
      allowedReasons: [
        'DAMAGED_ON_ARRIVAL',
        'DEFECTIVE_PRODUCT',
        'WRONG_ITEM_DELIVERED',
        'SIZE_FIT_ISSUE',
        'NOT_AS_DESCRIBED',
      ],
    };
  }

  /**
   * Stops the same item from being returned or replaced more often than it was bought.
   * Runs in the transaction that creates the request, so two clicks cannot both pass.
   */
  private async assertQuantityStillReturnable(
    tx: Prisma.TransactionClient,
    params: {
      suborderId: string;
      orderItemId: string | null;
      purchasedQty: number;
      requestedQty: number;
    },
  ): Promise<void> {
    const { suborderId, orderItemId, purchasedQty, requestedQty } = params;
    const [returns, replacements] = await Promise.all([
      tx.returnRequest.findMany({
        where: {
          suborderId,
          status: { notIn: CLOSED_RETURN_STATUSES },
          ...(orderItemId ? { OR: [{ orderItemId }, { orderItemId: null }] } : {}),
        },
        select: { quantity: true },
      }),
      // Replacements that belong to a return are already counted through that return
      tx.replacementExchangeRequest.findMany({
        where: {
          originalSuborderId: suborderId,
          returnRequestId: null,
          status: { notIn: ['REJECTED', 'CANCELLED'] },
          ...(orderItemId ? { originalOrderItemId: orderItemId } : {}),
        },
        select: { quantity: true },
      }),
    ]);
    const used = [...returns, ...replacements].reduce((acc, row) => acc + row.quantity, 0);
    if (used + requestedQty > purchasedQty) {
      const left = Math.max(0, purchasedQty - used);
      throw new ConflictException({
        message:
          left === 0
            ? 'A return or replacement has already been requested for this item'
            : `Only ${left} more of this item can be returned or replaced`,
        errorCode: 'RETURN_ALREADY_REQUESTED',
      });
    }
  }

  async submitReturnOrReplacement(user: RequestUserContext, dto: CreateReturnRequestDto) {
    const suborder = await this.prisma.vendorSuborder.findUnique({
      where: { id: dto.suborderId },
      include: { order: { include: { addressSnapshot: true } }, items: true },
    });
    if (!suborder) throw new NotFoundException('Suborder not found');
    assertResourceOwnership(user, suborder.order.customerId);

    if (suborder.status !== SuborderStatusType.DELIVERED) {
      throw new BadRequestException({
        message: 'Returns/replacements can only be submitted after delivery',
        errorCode: 'RETURN_REQUIRES_DELIVERED_ORDER',
      });
    }

    const targetItem = dto.orderItemId
      ? suborder.items.find((i) => i.id === dto.orderItemId)
      : suborder.items[0];
    if (dto.orderItemId && !targetItem) {
      throw new NotFoundException('Order item does not belong to this suborder');
    }

    const maxQty = targetItem
      ? targetItem.quantity
      : suborder.items.reduce((acc, i) => acc + i.quantity, 0);
    if (dto.quantity > maxQty) {
      throw new BadRequestException(
        `Return quantity ${dto.quantity} exceeds purchased qty ${maxQty}`,
      );
    }

    const policy = await this.resolvePolicy({
      vendorId: suborder.vendorId,
      categoryId: targetItem?.categoryId,
      productId: targetItem?.productId,
    });
    if (!policy.isReturnable) {
      throw new BadRequestException({
        message: 'This product/category is marked non-returnable under store policy',
        errorCode: 'PRODUCT_NOT_RETURNABLE',
      });
    }
    if (suborder.deliveredAt) {
      const elapsedDays = (Date.now() - suborder.deliveredAt.getTime()) / 86400_000;
      if (elapsedDays > policy.returnWindowDays) {
        throw new BadRequestException({
          message: `Return window of ${policy.returnWindowDays} days has expired`,
          errorCode: 'RETURN_WINDOW_EXPIRED',
        });
      }
    }
    if (policy.evidenceRequired && (!dto.evidenceUrls || dto.evidenceUrls.length === 0)) {
      throw new BadRequestException({
        message: 'Photo/video evidence is required by the active return policy',
        errorCode: 'EVIDENCE_REQUIRED',
      });
    }

    const resolutionType = dto.resolutionType || 'REFUND';
    if (resolutionType === 'REPLACEMENT' && !policy.replacementAllowed) {
      throw new BadRequestException('Replacement is disabled for this item');
    }
    if (resolutionType === 'EXCHANGE' && !policy.exchangeAllowed) {
      throw new BadRequestException('Variant exchange is disabled for this item');
    }

    // Authoritative server-calculated refundable amount (never blindly trust client amount)
    const unitPrice = targetItem
      ? new Decimal(targetItem.unitSellingPrice.toString())
      : new Decimal(suborder.subtotalAmount.toString()).div(Math.max(1, maxQty));
    const grossReturn = unitPrice.mul(dto.quantity);
    const restockingFee = grossReturn.mul(policy.restockingFeePct.toString()).div(100);
    const authoritativeMaxRefund = Decimal.max(0, grossReturn.minus(restockingFee));
    const requestedAmt =
      dto.requestedAmount !== undefined
        ? Decimal.min(new Decimal(dto.requestedAmount), authoritativeMaxRefund)
        : authoritativeMaxRefund;

    const pickupAddr =
      dto.pickupAddressJson ??
      (suborder.order.addressSnapshot
        ? {
            fullName: suborder.order.addressSnapshot.fullName,
            phone: suborder.order.addressSnapshot.phone,
            province: suborder.order.addressSnapshot.province,
            district: suborder.order.addressSnapshot.district,
            municipality: suborder.order.addressSnapshot.municipality,
            street: suborder.order.addressSnapshot.street,
            latitude: Number(suborder.order.addressSnapshot.latitude),
            longitude: Number(suborder.order.addressSnapshot.longitude),
          }
        : null);

    const created = await this.prisma.runInTransaction(async (tx) => {
      await this.assertQuantityStillReturnable(tx, {
        suborderId: dto.suborderId,
        orderItemId: targetItem?.id ?? null,
        purchasedQty: maxQty,
        requestedQty: dto.quantity,
      });
      return tx.returnRequest.create({
        data: {
          suborderId: dto.suborderId,
          orderItemId: targetItem?.id ?? null,
          customerId: user.userId,
          quantity: dto.quantity,
          reason: dto.reason,
          description: dto.description ?? null,
          evidenceUrls: dto.evidenceUrls ?? [],
          refundPreference: dto.refundPreference,
          resolutionType,
          pickupAddressJson: pickupAddr as Prisma.InputJsonValue,
          pickupSlot: dto.pickupSlot ?? 'Tomorrow 10:00-14:00',
          requestedAmount: new Prisma.Decimal(requestedAmt.toFixed(2)),
          status: ReturnStatusType.PENDING_SELLER_REVIEW,
        },
        include: { orderItem: true, suborder: true },
      });
    });

    let replacementRecord = null;
    if (
      (resolutionType === 'REPLACEMENT' || resolutionType === 'EXCHANGE') &&
      dto.targetVariantId &&
      targetItem
    ) {
      replacementRecord = await this.createReplacementRecord(user, {
        returnRequestId: created.id,
        suborderId: dto.suborderId,
        orderItemId: targetItem.id,
        requestType: resolutionType,
        originalVariantId: targetItem.variantId,
        targetVariantId: dto.targetVariantId,
        quantity: dto.quantity,
        reason: dto.reason,
      });
    }

    await this.rabbitmq.publish(
      DomainEventName.RETURN_REQUESTED,
      {
        returnRequestId: created.id,
        suborderId: dto.suborderId,
        vendorId: suborder.vendorId,
        customerId: user.userId,
        resolutionType,
        requestedAmount: requestedAmt.toFixed(2),
      },
      { producer: 'order-service' },
    );

    return { returnRequest: created, replacementRequest: replacementRecord };
  }

  async getVendorReplacements(user: RequestUserContext) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const requests = await this.prisma.replacementExchangeRequest.findMany({
      where: { vendorId: user.vendorId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const suborders = await this.prisma.vendorSuborder.findMany({
      where: { id: { in: [...new Set(requests.map((r) => r.originalSuborderId))] } },
      select: { id: true, suborderNumber: true, items: true },
    });
    const byId = new Map(suborders.map((s) => [s.id, s]));
    return requests.map((request) => {
      const suborder = byId.get(request.originalSuborderId);
      const item =
        suborder?.items.find((i) => i.id === request.originalOrderItemId) ??
        suborder?.items.find((i) => i.variantId === request.originalVariantId);
      return {
        ...request,
        suborderNumber: suborder?.suborderNumber ?? null,
        productTitle: item?.productTitle ?? null,
        variantLabel: item?.variantLabel ?? null,
      };
    });
  }

  async getMyReturnsAndReplacements(customerId: string) {
    const [returns, replacements] = await Promise.all([
      this.prisma.returnRequest.findMany({
        where: { customerId },
        include: {
          orderItem: true,
          inspection: true,
          suborder: {
            select: {
              id: true,
              suborderNumber: true,
              vendorId: true,
              order: { select: { id: true, orderNumber: true, paymentMethod: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.replacementExchangeRequest.findMany({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return { returns, replacements };
  }

  async reviewReturnAdvanced(
    actor: RequestUserContext,
    returnId: string,
    dto: ReviewReturnRequestDto,
  ) {
    const existing = await this.prisma.returnRequest.findUnique({
      where: { id: returnId },
      include: { suborder: { include: { order: { include: { addressSnapshot: true } } } } },
    });
    if (!existing) throw new NotFoundException('Return request not found');

    const isAdmin =
      actor.role === UserRole.SUPER_ADMIN ||
      actor.role === UserRole.OPERATIONS_ADMIN ||
      actor.role === UserRole.RETURN_MANAGER ||
      actor.role === UserRole.FINANCE_MANAGER;
    if (!isAdmin) {
      assertVendorTenantIsolation(actor, existing.suborder.vendorId, false);
    }

    const approvedAmount =
      dto.decision === 'REJECTED' || dto.decision === 'DISPUTED'
        ? null
        : new Prisma.Decimal(dto.approvedAmount ?? Number(existing.requestedAmount));

    let reverseDeliveryId = existing.reverseDeliveryId;
    if (dto.decision === 'PICKUP_SCHEDULED' || dto.decision === 'APPROVED') {
      try {
        const logisticsUrl = this.configService.get<string>(
          'LOGISTICS_SERVICE_URL',
          'http://localhost:3009',
        );
        const addr = (existing.pickupAddressJson as Record<string, unknown> | null) || {};
        const store = await this.findStore(existing.suborder.storeId);
        const revRes = await axios.post<{ data?: { id?: string; _id?: string } }>(
          `${logisticsUrl}/logistics/reverse-pickup`,
          {
            returnRequestId: existing.id,
            orderId: existing.suborder.orderId,
            suborderId: existing.suborderId,
            vendorId: existing.suborder.vendorId,
            storeId: existing.suborder.storeId,
            pickupLat: Number(
              addr.latitude ?? existing.suborder.order.addressSnapshot?.latitude ?? 27.7172,
            ),
            pickupLng: Number(
              addr.longitude ?? existing.suborder.order.addressSnapshot?.longitude ?? 85.324,
            ),
            distanceKm: Number(existing.suborder.distanceKm || 3),
            dropLat: store?.latitude,
            dropLng: store?.longitude,
          },
          { headers: this.buildInternalHeaders(actor), timeout: 6000 },
        );
        reverseDeliveryId = revRes.data?.data?.id || revRes.data?.data?._id || reverseDeliveryId;
      } catch (err) {
        this.logger.warn(
          `Reverse pickup dispatch deferred for return ${existing.id}: ${(err as Error).message}`,
        );
      }
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const res = await tx.returnRequest.update({
        where: { id: returnId },
        data: {
          status: dto.decision as ReturnStatusType,
          approvedAmount,
          pickupSlot: dto.pickupSlot ?? existing.pickupSlot,
          reverseDeliveryId,
          sellerDisputeReason:
            dto.decision === 'DISPUTED' ? dto.disputeReason || dto.reviewNote : null,
          reviewNote: dto.reviewNote.trim(),
          reviewedBy: actor.userId,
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
      }
      return res;
    });

    const evtName =
      dto.decision === 'REJECTED'
        ? DomainEventName.RETURN_REJECTED
        : DomainEventName.RETURN_APPROVED;
    await this.rabbitmq.publish(
      evtName,
      {
        returnRequestId: updated.id,
        orderId: existing.suborder.orderId,
        suborderId: updated.suborderId,
        vendorId: existing.suborder.vendorId,
        storeId: existing.suborder.storeId,
        pickupLat: Number(
          (existing.pickupAddressJson as Record<string, unknown> | null)?.latitude ??
            existing.suborder.order.addressSnapshot?.latitude ??
            27.7172,
        ),
        pickupLng: Number(
          (existing.pickupAddressJson as Record<string, unknown> | null)?.longitude ??
            existing.suborder.order.addressSnapshot?.longitude ??
            85.324,
        ),
        distanceKm: Number(existing.suborder.distanceKm || 3),
        customerId: updated.customerId,
        decision: dto.decision,
        reverseDeliveryId,
      },
      { producer: 'order-service' },
    );

    return updated;
  }

  async recordWarehouseInspection(
    inspector: RequestUserContext,
    returnId: string,
    dto: RecordReturnInspectionDto,
  ) {
    const req = await this.prisma.returnRequest.findUnique({
      where: { id: returnId },
      include: { suborder: { include: { items: true } } },
    });
    if (!req) throw new NotFoundException('Return request not found');

    const inspection = await this.prisma.$transaction(async (tx) => {
      const ins = await tx.returnInspection.upsert({
        where: { returnRequestId: returnId },
        create: {
          returnRequestId: returnId,
          sku: dto.sku.trim(),
          serialOrImei: dto.serialOrImei?.trim() || null,
          productCondition: dto.productCondition,
          accessoriesPresent: Boolean(dto.accessoriesPresent),
          packagingCondition: dto.packagingCondition,
          missingItems: dto.missingItems ?? null,
          damageDetails: dto.damageDetails ?? null,
          photoUrls: dto.photoUrls ?? [],
          inspectorId: inspector.userId,
          result: dto.result,
          notes: dto.notes ?? null,
        },
        update: {
          sku: dto.sku.trim(),
          serialOrImei: dto.serialOrImei?.trim() || null,
          productCondition: dto.productCondition,
          accessoriesPresent: Boolean(dto.accessoriesPresent),
          packagingCondition: dto.packagingCondition,
          missingItems: dto.missingItems ?? null,
          damageDetails: dto.damageDetails ?? null,
          photoUrls: dto.photoUrls ?? [],
          inspectorId: inspector.userId,
          result: dto.result,
          notes: dto.notes ?? null,
          inspectedAt: new Date(),
        },
      });

      const nextStatus =
        dto.result === 'ACCEPTED'
          ? ReturnStatusType.RESOLUTION_PENDING
          : dto.result === 'NEEDS_MANUAL_REVIEW'
            ? ReturnStatusType.UNDER_REVIEW
            : ReturnStatusType.DISPUTED;

      await tx.returnRequest.update({
        where: { id: returnId },
        data: {
          status: nextStatus,
          inspectionStatus: dto.result,
          approvedAmount:
            dto.result === 'ACCEPTED' ? (req.approvedAmount ?? req.requestedAmount) : undefined,
        },
      });
      return ins;
    });

    await this.rabbitmq.publish(
      DomainEventName.RETURN_INSPECTED,
      { returnRequestId: returnId, result: dto.result, inspectorId: inspector.userId },
      { producer: 'order-service' },
    );

    return inspection;
  }

  async executeRefundForReturn(admin: RequestUserContext, returnId: string, reason?: string) {
    const req = await this.prisma.returnRequest.findUnique({
      where: { id: returnId },
      include: { suborder: { include: { order: { include: { payments: true } } } } },
    });
    if (!req) throw new NotFoundException('Return request not found');
    if (req.status === ReturnStatusType.REJECTED) {
      throw new ConflictException('This return was rejected, so it cannot be refunded');
    }
    const refundAmount = Number(req.approvedAmount ?? req.requestedAmount);
    if (refundAmount <= 0) throw new BadRequestException('Invalid refund amount');

    const paidPayment =
      req.suborder.order.payments.find(
        (p) => p.status === 'PAID' || p.status === 'PARTIALLY_REFUNDED',
      ) ?? req.suborder.order.payments[0];
    if (!paidPayment) {
      throw new BadRequestException('No associated payment record found to refund against');
    }

    const financeUrl = this.configService.get<string>(
      'FINANCE_SERVICE_URL',
      'http://localhost:3008',
    );
    const finRes = await axios.post<{ data?: unknown }>(
      `${financeUrl}/payments/refunds/execute`,
      {
        paymentId: paidPayment.id,
        suborderId: req.suborderId,
        returnRequestId: req.id,
        amount: refundAmount,
        refundType: 'RETURN_REFUND',
        reason: reason || `Return refund for ${req.id}`,
        idempotencyKey: `return-refund:${req.id}`,
      },
      { headers: this.buildInternalHeaders(admin), timeout: 10000 },
    );

    await this.prisma.returnRequest.update({
      where: { id: req.id },
      data: { status: ReturnStatusType.REFUNDED },
    });

    return { returnId: req.id, refund: finRes.data?.data ?? finRes.data };
  }

  /** Standalone replacement/exchange requested directly by the customer. */
  async createReplacementOrExchange(user: RequestUserContext, dto: CreateReplacementExchangeDto) {
    if (dto.returnRequestId) {
      const linked = await this.prisma.returnRequest.findUnique({
        where: { id: dto.returnRequestId },
        select: { customerId: true, suborderId: true },
      });
      if (!linked || linked.customerId !== user.userId || linked.suborderId !== dto.suborderId) {
        throw new NotFoundException('Return request not found for this order');
      }
      const existing = await this.prisma.replacementExchangeRequest.findFirst({
        where: {
          returnRequestId: dto.returnRequestId,
          status: { notIn: ['REJECTED', 'CANCELLED'] },
        },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException({
          message: 'A replacement has already been requested for this return',
          errorCode: 'RETURN_ALREADY_REQUESTED',
        });
      }
    }
    return this.createReplacementRecord(user, dto);
  }

  private async createReplacementRecord(
    user: RequestUserContext,
    dto: CreateReplacementExchangeDto,
  ) {
    const suborder = await this.prisma.vendorSuborder.findUnique({
      where: { id: dto.suborderId },
      include: { order: true, items: true },
    });
    if (!suborder) throw new NotFoundException('Suborder not found');
    assertResourceOwnership(user, suborder.order.customerId);

    const origItem = dto.orderItemId
      ? suborder.items.find((i) => i.id === dto.orderItemId)
      : (suborder.items.find((i) => i.variantId === dto.originalVariantId) ?? suborder.items[0]);
    if (!origItem) throw new NotFoundException('Original order item not found');
    const assertReturnable = (tx: Prisma.TransactionClient) =>
      dto.returnRequestId
        ? Promise.resolve() // quantity was checked when the return was created
        : this.assertQuantityStillReturnable(tx, {
            suborderId: suborder.id,
            orderItemId: origItem.id,
            purchasedQty: origItem.quantity,
            requestedQty: dto.quantity,
          });
    // Checked before holding stock, and again together with the insert below
    await assertReturnable(this.prisma);

    const origUnitPrice = new Decimal(origItem.unitSellingPrice.toString());
    let targetUnitPrice = origUnitPrice;

    if (dto.requestType === 'EXCHANGE' && dto.targetVariantId !== dto.originalVariantId) {
      try {
        const catalogUrl = this.configService.get<string>(
          'CATALOG_SERVICE_URL',
          'http://localhost:3004',
        );
        const prodRes = await axios.get<{
          data?: { variants?: Array<{ _id?: string; id?: string; sellingPrice?: number }> };
        }>(`${catalogUrl}/products/public/${origItem.productId}`, { timeout: 5000 });
        const targetVar = prodRes.data?.data?.variants?.find(
          (v) => v._id === dto.targetVariantId || v.id === dto.targetVariantId,
        );
        if (targetVar?.sellingPrice !== undefined) {
          targetUnitPrice = new Decimal(targetVar.sellingPrice);
        }
      } catch (e) {
        this.logger.warn(`Catalog variant price fallback used: ${(e as Error).message}`);
      }
    }

    const totalOrig = origUnitPrice.mul(dto.quantity);
    const totalTarget = targetUnitPrice.mul(dto.quantity);
    const diff = totalTarget.minus(totalOrig);
    const adjustmentDirection = diff.gt(0) ? 'CUSTOMER_PAY' : diff.lt(0) ? 'REFUND_DIFF' : 'NONE';

    // The stock is held under the request's own number, so it can be found and settled later
    const requestNumber = `REP-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;
    const stockReserved = await this.reserveReplacementStock(
      requestNumber,
      suborder.storeId,
      dto.targetVariantId,
      dto.quantity,
    )
      .then(() => true)
      .catch((err: unknown) => {
        this.logger.warn(`No stock held for ${requestNumber}: ${(err as Error).message}`);
        return false; // the seller is asked again on approval
      });

    const record = await this.prisma.runInTransaction(async (tx) => {
      await assertReturnable(tx);
      return tx.replacementExchangeRequest.create({
        data: {
          requestNumber,
          requestType: dto.requestType,
          returnRequestId: dto.returnRequestId ?? null,
          originalOrderId: suborder.orderId,
          originalSuborderId: suborder.id,
          originalOrderItemId: origItem.id,
          customerId: user.userId,
          vendorId: suborder.vendorId,
          originalVariantId: dto.originalVariantId,
          targetVariantId: dto.targetVariantId,
          quantity: dto.quantity,
          originalUnitPrice: new Prisma.Decimal(origUnitPrice.toFixed(2)),
          targetUnitPrice: new Prisma.Decimal(targetUnitPrice.toFixed(2)),
          priceDifference: new Prisma.Decimal(diff.abs().toFixed(2)),
          adjustmentDirection,
          status: stockReserved ? 'APPROVED_STOCK_RESERVED' : 'REQUESTED',
          stockReserved,
          reason: dto.reason,
        },
      });
    }).catch(async (err: unknown) => {
      if (stockReserved) {
        await this.settleReplacementStock('release', requestNumber, 'REPLACEMENT_NOT_CREATED');
      }
      throw err;
    });

    await this.rabbitmq.publish(
      DomainEventName.REPLACEMENT_CREATED,
      {
        replacementId: record.id,
        requestType: record.requestType,
        vendorId: record.vendorId,
        customerId: record.customerId,
      },
      { producer: 'order-service' },
    );

    return record;
  }

  private async reserveReplacementStock(
    requestNumber: string,
    storeId: string,
    variantId: string,
    quantity: number,
  ): Promise<void> {
    await axios.post(
      `${this.inventoryUrl()}/inventory/reserve`,
      { orderId: requestNumber, items: [{ storeId, variantId, quantity }], ttlSeconds: 86400 },
      { headers: buildServiceHeaders(this.configService, 'order-service'), timeout: 6000 },
    );
  }

  /** A failed call is only logged: OrderMaintenanceService retries it from the request status. */
  private async settleReplacementStock(
    action: 'commit' | 'release',
    requestNumber: string,
    reason?: string,
  ): Promise<void> {
    await axios
      .post(
        `${this.inventoryUrl()}/inventory/reservations/${requestNumber}/${action}`,
        reason ? { reason } : {},
        { headers: buildServiceHeaders(this.configService, 'order-service'), timeout: 6000 },
      )
      .catch((err: unknown) =>
        this.logger.warn(`Stock ${action} failed for ${requestNumber}: ${(err as Error).message}`),
      );
  }

  private inventoryUrl(): string {
    return this.configService.get<string>('INVENTORY_SERVICE_URL', 'http://localhost:3007');
  }

  /** Used when nothing could be held while the request was created. */
  private async holdStockForApproval(rec: {
    id: string;
    requestNumber: string;
    targetVariantId: string;
    quantity: number;
    originalSuborderId: string;
  }): Promise<void> {
    const suborder = await this.prisma.vendorSuborder.findUnique({
      where: { id: rec.originalSuborderId },
      select: { storeId: true },
    });
    if (!suborder) throw new NotFoundException('Suborder not found');
    // Whoever flips the flag reserves, so two reviewers cannot hold the stock twice
    const claimed = await this.prisma.replacementExchangeRequest.updateMany({
      where: { id: rec.id, stockReserved: false },
      data: { stockReserved: true },
    });
    if (claimed.count === 0) return;
    try {
      await this.reserveReplacementStock(
        rec.requestNumber,
        suborder.storeId,
        rec.targetVariantId,
        rec.quantity,
      );
    } catch (err) {
      await this.prisma.replacementExchangeRequest.updateMany({
        where: { id: rec.id },
        data: { stockReserved: false },
      });
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        throw new ConflictException({
          message: 'Not enough stock of the replacement item. Please add stock and try again.',
          errorCode: 'INSUFFICIENT_STOCK',
        });
      }
      throw new ServiceUnavailableException({
        message: 'Stock could not be checked right now. Please try again in a moment.',
        errorCode: 'STOCK_CHECK_UNAVAILABLE',
      });
    }
  }

  private async findStore(storeId: string) {
    return lookupStores(this.configService, [storeId])
      .then((stores) => stores.get(storeId))
      .catch(() => undefined);
  }

  /** Repeating this is safe: logistics keeps one delivery per replacement request. */
  private async requestReplacementDelivery(payload: Record<string, unknown>): Promise<void> {
    const published = await this.rabbitmq
      .publish(DomainEventName.REPLACEMENT_DISPATCH_REQUESTED, payload, {
        producer: 'order-service',
      })
      .catch(() => false);
    if (published) return;
    const logisticsUrl = this.configService.get<string>(
      'LOGISTICS_SERVICE_URL',
      'http://localhost:3009',
    );
    await axios
      .post(`${logisticsUrl}/logistics/replacement-dispatch`, payload, {
        headers: buildServiceHeaders(this.configService, 'order-service'),
        timeout: 8000,
      })
      .catch((err: unknown) =>
        this.logger.error(
          `Replacement ${String(payload.replacementRequestId)} has no delivery yet: ${(err as Error).message}`,
        ),
      );
  }

  async reviewReplacementOrExchange(
    actor: RequestUserContext,
    replacementId: string,
    dto: ReviewReplacementExchangeDto,
  ) {
    const rec = await this.prisma.replacementExchangeRequest.findUnique({
      where: { id: replacementId },
    });
    if (!rec) throw new NotFoundException('Replacement/Exchange request not found');
    const isAdmin =
      actor.role === UserRole.SUPER_ADMIN ||
      actor.role === UserRole.RETURN_MANAGER ||
      actor.role === UserRole.OPERATIONS_ADMIN;
    if (!isAdmin && rec.vendorId !== actor.vendorId) {
      throw new ForbiddenException('Access denied');
    }
    if (rec.status === 'REJECTED' || rec.status === 'COMPLETED') {
      throw new ConflictException(`Request already ${rec.status}`);
    }
    if (rec.status === 'DISPATCHED' && dto.decision !== 'COMPLETED') {
      throw new ConflictException('Request already DISPATCHED');
    }
    if (dto.decision !== 'REJECTED' && !rec.stockReserved) await this.holdStockForApproval(rec);
    const updated = await this.prisma.replacementExchangeRequest.update({
      where: { id: replacementId },
      data: {
        status: dto.decision,
        reviewedBy: actor.userId,
        reviewNote: dto.reviewNote.trim(),
      },
    });

    if (dto.decision === 'REJECTED') {
      await this.settleReplacementStock('release', rec.requestNumber, 'REPLACEMENT_REJECTED');
    } else if (dto.decision !== 'APPROVED') {
      await this.settleReplacementStock('commit', rec.requestNumber);
    }

    if (dto.decision === 'APPROVED' || dto.decision === 'DISPATCHED') {
      const suborder = await this.prisma.vendorSuborder.findUnique({
        where: { id: rec.originalSuborderId },
        include: { order: { include: { addressSnapshot: true } } },
      });
      if (suborder) {
        const snap = suborder.order.addressSnapshot;
        const store = await this.findStore(suborder.storeId);
        await this.requestReplacementDelivery({
          replacementRequestId: updated.id,
          orderId: suborder.orderId,
          suborderId: suborder.id,
          vendorId: suborder.vendorId,
          storeId: suborder.storeId,
          pickupLat: store?.latitude ?? 27.7172,
          pickupLng: store?.longitude ?? 85.324,
          dropLat: Number(snap?.latitude ?? 27.705),
          dropLng: Number(snap?.longitude ?? 85.318),
          distanceKm: Number(suborder.distanceKm || 3),
          collectOldItemFirst: true,
          dropAddress: snap ? `${snap.street}, ${snap.municipality}, ${snap.district}` : undefined,
          customerName: snap?.fullName || undefined,
          customerPhone: snap?.phone || undefined,
        });
      }
    }

    return updated;
  }

  async adminReturnsAndInspectionsQueue() {
    const returns = await this.prisma.returnRequest.findMany({
      include: {
        orderItem: true,
        inspection: true,
        suborder: {
          select: {
            id: true,
            suborderNumber: true,
            vendorId: true,
            order: { select: { id: true, orderNumber: true, paymentMethod: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const inspections = await this.prisma.returnInspection.findMany({
      orderBy: { inspectedAt: 'desc' },
      take: 40,
    });
    const [replacements, policies] = await Promise.all([
      this.prisma.replacementExchangeRequest.findMany({
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      this.prisma.returnPolicyConfig.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
    ]);
    return { returns, inspections, replacements, policies };
  }
}
