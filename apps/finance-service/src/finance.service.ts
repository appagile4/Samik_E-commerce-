import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  LedgerDirection,
  OrderStatusType,
  PaymentMethodType,
  PaymentStatusType,
  PayoutCycleType,
  Prisma,
  SuborderStatusType,
  WithdrawalStatusType,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import Decimal from 'decimal.js';
import { assertVendorTenantIsolation } from '@app/authorization';
import {
  PaymentMethod,
  Permission,
  RequestUserContext,
  resolveSuborderPayables,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { createOutboxEventId, RabbitmqService } from '@app/rabbitmq';
import { DeliveryFareEngine, DistanceSlabRule, FareRuleSnapshot } from './delivery-fare.engine';
import {
  ApproveRefundDto,
  CalculateDeliveryEarningDto,
  InitiatePaymentDto,
  RequestWithdrawalDto,
  UpsertCommissionDto,
  UpsertFareRuleDto,
  VerifyPaymentDto,
} from './dto/finance.dto';
import { LedgerSettlementService } from './ledger-settlement.service';
import { isDummyPaymentRef } from './dummy-payment.adapter';
import { PaymentAdapterRegistry, PaymentInitResult } from './payment-adapters.service';

/** A payment that has not been settled yet and may still turn out to be paid. */
const OPEN_PAYMENT_STATUSES: PaymentStatusType[] = [
  PaymentStatusType.CREATED,
  PaymentStatusType.PENDING,
  PaymentStatusType.INITIATED,
  PaymentStatusType.PROCESSING,
  PaymentStatusType.AUTHORIZED,
  PaymentStatusType.FAILED,
  PaymentStatusType.EXPIRED,
  PaymentStatusType.CANCELLED,
];
const SETTLED_PAYMENT_STATUSES: PaymentStatusType[] = [
  PaymentStatusType.PAID,
  PaymentStatusType.REFUND_PENDING,
  PaymentStatusType.PARTIALLY_REFUNDED,
  PaymentStatusType.REFUNDED,
];
const CANCELLED_SUBORDER_STATUSES: SuborderStatusType[] = [
  SuborderStatusType.CANCELLED,
  SuborderStatusType.REFUNDED,
];

interface GatewayProof {
  providerRef: string;
  rawResponse: Record<string, unknown>;
}

@Injectable()
export class FinanceService {
  private readonly logger = new Logger(FinanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitmqService,
    private readonly paymentAdapters: PaymentAdapterRegistry,
    private readonly fareEngine: DeliveryFareEngine,
    @Optional()
    private readonly ledgerSettlement?: LedgerSettlementService,
  ) {}

  async initiatePayment(user: RequestUserContext, dto: InitiatePaymentDto, headerKey?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: dto.orderId },
      include: { suborders: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.customerId !== user.userId) {
      throw new ForbiddenException('You can only initiate payment for your own order');
    }

    const idempotencyKey = dto.idempotencyKey || headerKey || `${dto.orderId}:${dto.provider}`;
    const existing = await this.prisma.payment.findUnique({
      where: { idempotencyKey },
      include: { attempts: { orderBy: { attemptNumber: 'desc' }, take: 1 } },
    });
    if (existing && (existing.customerId !== user.userId || existing.orderId !== order.id)) {
      throw new ConflictException('This payment reference is already used for another order');
    }
    if (existing && SETTLED_PAYMENT_STATUSES.includes(existing.status)) return existing;

    if (order.status === OrderStatusType.CANCELLED) {
      throw new ConflictException({
        message: 'This order has been cancelled and can no longer be paid',
        errorCode: 'ORDER_CANCELLED',
      });
    }

    if (dto.provider === PaymentMethod.COD) {
      if (existing) return existing;
      if (!order.codEligible) {
        throw new BadRequestException({
          message:
            order.codIneligibleReason ||
            'Cash on Delivery is not available for this order. Please select an online payment method.',
          errorCode: 'COD_NOT_ELIGIBLE',
        });
      }
      return this.prisma.payment.create({
        data: {
          orderId: order.id,
          customerId: user.userId,
          provider: PaymentMethodType.COD,
          status: PaymentStatusType.PENDING,
          amount: order.finalPayableAmount,
          idempotencyKey,
        },
      });
    }

    if (order.paymentStatus === PaymentStatusType.PAID) {
      throw new ConflictException({
        message: 'This order is already paid',
        errorCode: 'ORDER_ALREADY_PAID',
      });
    }

    // Repeated request for a session we already opened: hand back the same gateway link/form
    const savedSession = existing?.attempts[0]?.responsePayload as unknown as
      | PaymentInitResult
      | null
      | undefined;
    if (
      existing &&
      savedSession &&
      this.paymentAdapters.canReuseSession(savedSession.providerRef)
    ) {
      return { paymentId: existing.id, ...savedSession };
    }

    const amountDue = new Prisma.Decimal(this.outstandingAmount(order).toFixed(2));
    const payment =
      existing ??
      (await this.prisma.payment.create({
        data: {
          orderId: order.id,
          customerId: user.userId,
          provider: dto.provider as unknown as PaymentMethodType,
          status: PaymentStatusType.INITIATED,
          amount: amountDue,
          idempotencyKey,
        },
      }));

    const adapter = this.paymentAdapters.getAdapter(dto.provider);
    const initResult = await adapter.initiate({
      paymentId: payment.id,
      orderNumber: order.orderNumber,
      amount: payment.amount.toFixed(2),
      currency: order.currency,
      preferredMethodLabel: dto.provider,
    });

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        providerRef: initResult.providerRef,
        gatewayName: String(initResult.provider),
        paymentMethodLabel: dto.provider,
      },
    });

    await this.prisma.paymentAttempt.create({
      data: {
        paymentId: payment.id,
        attemptNumber: (existing?.attempts[0]?.attemptNumber ?? 0) + 1,
        provider: dto.provider as unknown as PaymentMethodType,
        gatewayName: String(initResult.provider),
        gatewayTransactionRef: initResult.providerRef,
        requestedAmount: payment.amount,
        currency: order.currency,
        status: PaymentStatusType.INITIATED,
        responsePayload: initResult as unknown as Prisma.InputJsonValue,
      },
    });

    await this.prisma.paymentStatusHistory
      ?.create({
        data: {
          paymentId: payment.id,
          fromStatus: PaymentStatusType.PENDING,
          toStatus: PaymentStatusType.INITIATED,
          actorId: user.userId,
          reason: `Payment initiated via ${dto.provider}`,
        },
      })
      .catch(() => undefined);

    return { paymentId: payment.id, ...initResult };
  }

  /** What the customer owes once sellers' parts that were cancelled are left out. */
  private outstandingAmount(order: {
    finalPayableAmount: Prisma.Decimal;
    status: OrderStatusType;
    suborders: Array<{ id: string; status: SuborderStatusType; payableAmount: Prisma.Decimal }>;
  }): Decimal {
    if (order.status === OrderStatusType.CANCELLED) return new Decimal(0);
    const payables = resolveSuborderPayables(order);
    return order.suborders
      .filter((s) => !CANCELLED_SUBORDER_STATUSES.includes(s.status))
      .reduce((acc, s) => acc.plus(payables.get(s.id) ?? 0), new Decimal(0));
  }

  async verifyPayment(user: RequestUserContext, dto: VerifyPaymentDto) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: dto.paymentId },
      select: { id: true, customerId: true, status: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.customerId !== user.userId) {
      throw new ForbiddenException('You can only verify your own payment');
    }
    if (SETTLED_PAYMENT_STATUSES.includes(payment.status)) {
      return {
        alreadyVerified: true,
        payment: await this.prisma.payment.findUnique({ where: { id: payment.id } }),
      };
    }

    const { proof, unknown } = await this.askGateway(payment.id, dto);
    if (proof) {
      return this.markPaymentPaidIdempotent(payment.id, proof.providerRef, proof.rawResponse);
    }
    if (unknown instanceof HttpException) throw unknown;
    if (unknown) {
      throw new ServiceUnavailableException({
        message:
          'We could not reach the payment provider to confirm your payment. Please try again in a moment.',
        errorCode: 'PAYMENT_VERIFICATION_UNAVAILABLE',
      });
    }

    await this.prisma.payment.updateMany({
      where: { id: payment.id, status: { in: OPEN_PAYMENT_STATUSES } },
      data: { status: PaymentStatusType.FAILED },
    });
    throw new BadRequestException({
      message: 'Payment verification failed at provider gateway',
      errorCode: 'PAYMENT_VERIFICATION_FAILED',
    });
  }

  /**
   * Asks the gateway about the references WE created for this payment (newest first). The reference
   * sent by a client is never trusted on its own: it could belong to somebody else's payment.
   */
  private async askGateway(
    paymentId: string,
    client?: { providerRef: string; payload?: Record<string, unknown> },
  ): Promise<{ proof?: GatewayProof; unknown?: unknown }> {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { attempts: { orderBy: { attemptNumber: 'desc' }, take: 5 } },
    });
    if (!payment) throw new NotFoundException('Payment not found');

    const sessions = new Map<string, { provider: PaymentMethod; ref: string }>();
    const addSession = (provider: PaymentMethodType, ref: string | null) => {
      if (ref) {
        sessions.set(`${provider}:${ref}`, { provider: provider as unknown as PaymentMethod, ref });
      }
    };
    addSession(payment.provider, payment.providerRef);
    for (const attempt of payment.attempts) {
      addSession(attempt.provider, attempt.gatewayTransactionRef);
    }

    let unknown: unknown;
    for (const { provider, ref } of sessions.values()) {
      const adapter = this.paymentAdapters.getAdapter(provider);
      // Razorpay opens a session by order id but settles it under a payment id from the client
      const settlesUnderClientRef =
        adapter.provider === PaymentMethod.RAZORPAY && !isDummyPaymentRef(ref);
      if (settlesUnderClientRef && !client) {
        unknown ??= new Error('Razorpay payments are confirmed by the client callback');
        continue;
      }
      try {
        const result = await adapter.verify(
          settlesUnderClientRef ? client!.providerRef : ref,
          payment.amount.toFixed(2),
          client?.payload,
        );
        if (!result.verified) continue;
        if (settlesUnderClientRef && String(result.rawResponse?.order_id || '') !== ref) continue;
        return { proof: { providerRef: result.providerRef, rawResponse: result.rawResponse } };
      } catch (err) {
        unknown = err;
      }
    }
    return { unknown };
  }

  /**
   * Checks an unpaid order with the gateway before it is cancelled. Customers can pay and then
   * close the tab, in which case nobody ever calls verifyPayment.
   */
  async reconcileOrderPayments(
    orderId: string,
  ): Promise<{ result: 'PAID' | 'UNPAID' | 'UNKNOWN' }> {
    const payments = await this.prisma.payment.findMany({
      where: { orderId, provider: { not: PaymentMethodType.COD } },
      select: { id: true, status: true },
    });
    if (payments.some((p) => SETTLED_PAYMENT_STATUSES.includes(p.status))) {
      return { result: 'PAID' };
    }

    let undecided = false;
    for (const payment of payments) {
      const { proof, unknown } = await this.askGateway(payment.id);
      if (proof) {
        await this.markPaymentPaidIdempotent(payment.id, proof.providerRef, proof.rawResponse);
        return { result: 'PAID' };
      }
      // A gateway without credentials cannot have taken any money
      if (unknown && this.errorCodeOf(unknown) !== 'PAYMENT_PROVIDER_NOT_CONFIGURED') {
        undecided = true;
      }
    }
    return { result: undecided ? 'UNKNOWN' : 'UNPAID' };
  }

  private errorCodeOf(err: unknown): string | undefined {
    if (!(err instanceof HttpException)) return undefined;
    const body = err.getResponse();
    return typeof body === 'object' ? (body as { errorCode?: string }).errorCode : undefined;
  }

  async handleWebhook(
    provider: PaymentMethod,
    payload: Record<string, unknown>,
    signatureHeader?: string,
  ) {
    const adapter = this.paymentAdapters.getAdapter(provider);
    const signatureValid = adapter.verifyWebhookSignature(payload, signatureHeader);
    if (!signatureValid) {
      throw new ForbiddenException({
        message: 'Invalid webhook signature',
        errorCode: 'INVALID_WEBHOOK_SIGNATURE',
      });
    }

    const eventKey = `${provider}:${String(payload.transaction_uuid || payload.pidx || payload.PRN || randomUUID())}`;
    const existingWebhook = await this.prisma.paymentWebhook.findUnique({ where: { eventKey } });
    if (existingWebhook?.processed) {
      return { duplicate: true, eventKey };
    }

    const providerRef = String(payload.transaction_uuid || payload.pidx || payload.PRN || '');
    const payment = providerRef
      ? await this.prisma.payment.findFirst({
          where: { OR: [{ id: providerRef }, { providerRef }] },
        })
      : null;

    // A signature proves who sent the message, not that money arrived (eSewa signs pending payments
    // and the payment form itself with the same key), so the gateway is asked before we mark it paid.
    let proof: GatewayProof | undefined;
    if (payment && OPEN_PAYMENT_STATUSES.includes(payment.status)) {
      if (provider === PaymentMethod.FONEPAY) {
        // Fonepay has no status API here; its signature covers the reference and the amount
        const amountMatches =
          Math.round(Number(payload.AMT) * 100) === Math.round(Number(payment.amount) * 100);
        if (!amountMatches) {
          throw new BadRequestException({
            message: 'Webhook amount does not match the payment',
            errorCode: 'WEBHOOK_AMOUNT_MISMATCH',
          });
        }
        proof = { providerRef, rawResponse: payload };
      } else {
        const answer = await this.askGateway(payment.id, { providerRef, payload });
        if (answer.unknown && !answer.proof) {
          // Not recorded as processed, so the gateway's retry gets another chance
          throw new ServiceUnavailableException({
            message: 'Payment could not be confirmed with the provider yet',
            errorCode: 'PAYMENT_VERIFICATION_UNAVAILABLE',
          });
        }
        proof = answer.proof;
      }
    }

    if (payment && proof) {
      await this.markPaymentPaidIdempotent(payment.id, proof.providerRef, proof.rawResponse);
    }

    // Only a settled payment is final; a "pending" message must not block the later "complete" one
    const processed = Boolean(
      payment && (proof || SETTLED_PAYMENT_STATUSES.includes(payment.status)),
    );
    await this.prisma.paymentWebhook.upsert({
      where: { eventKey },
      create: {
        paymentId: payment?.id ?? null,
        provider: provider as unknown as PaymentMethodType,
        eventKey,
        signatureValid: true,
        payload: payload as unknown as Prisma.InputJsonValue,
        processed,
        processedAt: processed ? new Date() : null,
      },
      update: { processed, processedAt: processed ? new Date() : null },
    });

    return { processed, eventKey };
  }

  private async markPaymentPaidIdempotent(
    paymentId: string,
    providerRef: string,
    rawResponse: Record<string, unknown>,
  ) {
    const eventId = createOutboxEventId();
    const { payment, justPaid, refundDue } = await this.prisma.runInTransaction(async (tx) => {
      const current = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      if (SETTLED_PAYMENT_STATUSES.includes(current.status)) {
        return { payment: current, justPaid: false, refundDue: new Decimal(0) };
      }
      const order = await tx.order.findUniqueOrThrow({
        where: { id: current.orderId },
        include: { suborders: true },
      });
      const paidBefore = order.paymentStatus === PaymentStatusType.PAID;

      const paid = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: PaymentStatusType.PAID,
          providerRef,
          verifiedAt: new Date(),
        },
      });

      await tx.paymentTransaction.create({
        data: {
          paymentId,
          txType: 'CAPTURE',
          amount: paid.amount,
          currency: paid.currency,
          providerTxId: providerRef,
          metadataJson: rawResponse as Prisma.InputJsonValue,
        },
      });

      await tx.paymentStatusHistory?.create({
        data: {
          paymentId,
          fromStatus: current.status,
          toStatus: PaymentStatusType.PAID,
          actorId: 'system:payment-verifier',
          reason: `Verified via providerRef ${providerRef}`,
        },
      });

      await tx.order.update({
        where: { id: paid.orderId },
        data: {
          paymentStatus: PaymentStatusType.PAID,
          placedAt: order.placedAt ?? new Date(),
          // A cancelled order stays cancelled; its money is refunded below
          ...(order.status === OrderStatusType.PENDING_PAYMENT
            ? { status: OrderStatusType.CONFIRMED }
            : {}),
        },
      });

      if (order.status !== OrderStatusType.CANCELLED) {
        await tx.vendorSuborder.updateMany({
          where: { orderId: paid.orderId, status: SuborderStatusType.PENDING_PAYMENT },
          data: { status: SuborderStatusType.PLACED },
        });
      }

      // Paid twice, or paid for parts that were cancelled meanwhile: that money goes back
      const owed = paidBefore ? new Decimal(0) : this.outstandingAmount(order);
      const excess = Decimal.max(0, new Decimal(paid.amount.toString()).minus(owed));

      await tx.transactionalOutbox.create({
        data: {
          eventId,
          aggregateType: 'Payment',
          aggregateId: paymentId,
          eventName: DomainEventName.ORDER_PAID,
          payload: { orderId: paid.orderId, paymentId, amount: paid.amount.toFixed(2) },
        },
      });

      return { payment: paid, justPaid: true, refundDue: excess };
    });

    if (justPaid) {
      const published = await this.rabbitmq.publish(
        DomainEventName.ORDER_PAID,
        { orderId: payment.orderId, paymentId: payment.id, amount: payment.amount.toFixed(2) },
        { producer: 'finance-service', eventId },
      );
      if (published) {
        await this.prisma.transactionalOutbox
          .updateMany({ where: { eventId }, data: { published: true, publishedAt: new Date() } })
          .catch(() => undefined);
      }
      if (refundDue.gt(0)) await this.refundUnneededPayment(payment.id, refundDue);
    }

    return payment;
  }

  private async refundUnneededPayment(paymentId: string, amount: Decimal): Promise<void> {
    try {
      if (!this.ledgerSettlement) throw new Error('refund service unavailable');
      await this.ledgerSettlement.executeRefundWithThreshold(
        {
          userId: 'system:finance-service',
          email: 'finance@shopixo.internal',
          role: UserRole.SUPER_ADMIN,
          permissions: Object.values(Permission),
        },
        {
          paymentId,
          amount: Number(amount.toFixed(2)),
          refundType: 'UNNEEDED_PAYMENT',
          reason: 'Payment received for an order (or part of it) that was cancelled or already paid',
          idempotencyKey: `unneeded-payment-refund:${paymentId}`,
        },
      );
    } catch (err) {
      this.logger.error(
        `Payment ${paymentId} needs a manual refund of NPR ${amount.toFixed(2)}: ${(err as Error).message}`,
      );
    }
  }

  async approveRefund(admin: RequestUserContext, dto: ApproveRefundDto) {
    const idempotencyKey = dto.idempotencyKey || randomUUID();
    const existing = await this.prisma.paymentRefund.findUnique({ where: { idempotencyKey } });
    if (existing) return existing;

    return this.prisma.runInTransaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: dto.paymentId } });
      if (!payment) throw new NotFoundException('Payment not found');
      if (
        payment.status !== PaymentStatusType.PAID &&
        payment.status !== PaymentStatusType.PARTIALLY_REFUNDED
      ) {
        throw new BadRequestException('Only paid or partially refunded payments can be refunded');
      }

      const remaining = new Decimal(payment.amount.toString()).minus(
        payment.refundedAmount.toString(),
      );
      const reqAmt = new Decimal(dto.amount);
      if (reqAmt.gt(remaining)) {
        throw new BadRequestException({
          message: `Refund amount NPR ${reqAmt.toFixed(2)} exceeds refundable remaining balance NPR ${remaining.toFixed(2)}`,
          errorCode: 'REFUND_EXCEEDS_PAID_AMOUNT',
        });
      }

      const newRefunded = new Decimal(payment.refundedAmount.toString()).plus(reqAmt);
      const newStatus = newRefunded.eq(payment.amount.toString())
        ? PaymentStatusType.REFUNDED
        : PaymentStatusType.PARTIALLY_REFUNDED;

      const refund = await tx.paymentRefund.create({
        data: {
          paymentId: payment.id,
          suborderId: dto.suborderId,
          amount: new Prisma.Decimal(reqAmt.toFixed(2)),
          reason: dto.reason,
          status: PaymentStatusType.REFUNDED,
          approvedBy: admin.userId,
          idempotencyKey,
          processedAt: new Date(),
        },
      });

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          refundedAmount: new Prisma.Decimal(newRefunded.toFixed(2)),
          status: newStatus,
        },
      });

      await tx.auditRecord.create({
        data: {
          service: 'finance-service',
          actorId: admin.userId,
          actorRole: admin.role,
          action: 'PAYMENT_REFUND_APPROVED',
          entityType: 'PaymentRefund',
          entityId: refund.id,
          afterJson: { amount: reqAmt.toFixed(2), suborderId: dto.suborderId },
        },
      });

      return refund;
    });
  }

  async upsertCommission(admin: RequestUserContext, dto: UpsertCommissionDto) {
    return this.prisma.commissionConfig.create({
      data: {
        scopeType: dto.scopeType,
        scopeId: dto.scopeId,
        commissionType: dto.commissionType,
        rateValue: new Prisma.Decimal(dto.rateValue),
        updatedBy: admin.userId,
      },
    });
  }

  async creditVendorSettlementForSuborder(suborderId: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.vendorSettlement.findUnique({ where: { suborderId } });
      if (existing) return existing;

      const suborder = await tx.vendorSuborder.findUniqueOrThrow({ where: { id: suborderId } });

      const wallet = await tx.vendorWallet.upsert({
        where: { vendorId: suborder.vendorId },
        create: { vendorId: suborder.vendorId },
        update: {},
      });

      const gross = new Decimal(suborder.subtotalAmount.toString());
      const commission = new Decimal(suborder.commissionAmount.toString());
      const net = gross.minus(commission);
      const nextAvailable = new Decimal(wallet.availableBalance.toString()).plus(net);

      await tx.vendorWallet.update({
        where: { id: wallet.id },
        data: {
          availableBalance: new Prisma.Decimal(nextAvailable.toFixed(2)),
          version: { increment: 1 },
        },
      });

      await tx.vendorLedgerEntry.create({
        data: {
          walletId: wallet.id,
          direction: LedgerDirection.CREDIT,
          bucket: 'AVAILABLE',
          amount: new Prisma.Decimal(net.toFixed(2)),
          balanceAfter: new Prisma.Decimal(nextAvailable.toFixed(2)),
          entryType: 'SETTLEMENT_RELEASE',
          referenceId: suborder.id,
          idempotencyKey: `vendor-settlement:${suborder.id}`,
          description: `Net settlement for delivered suborder ${suborder.suborderNumber}`,
        },
      });

      return tx.vendorSettlement.create({
        data: {
          walletId: wallet.id,
          suborderId: suborder.id,
          grossAmount: suborder.subtotalAmount,
          commissionAmount: suborder.commissionAmount,
          netAmount: new Prisma.Decimal(net.toFixed(2)),
          ruleSnapshotJson: { commissionRatePct: suborder.commissionRatePct.toString() },
          status: 'RELEASED',
          releasedAt: new Date(),
        },
      });
    });
  }

  async getVendorWallet(user: RequestUserContext, vendorId?: string) {
    const targetVendor = vendorId || user.vendorId;
    if (!targetVendor) throw new BadRequestException('vendorId required');
    assertVendorTenantIsolation(user, targetVendor, Boolean(vendorId));
    const wallet = await this.prisma.vendorWallet.upsert({
      where: { vendorId: targetVendor },
      create: { vendorId: targetVendor },
      update: {},
      include: {
        ledgerEntries: { orderBy: { createdAt: 'desc' }, take: 50 },
        withdrawals: { orderBy: { createdAt: 'desc' }, take: 30, include: { payout: true } },
        settlements: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            suborder: {
              select: {
                id: true,
                suborderNumber: true,
                status: true,
                payableAmount: true,
                order: {
                  select: {
                    orderNumber: true,
                    paymentMethod: true,
                    paymentStatus: true,
                    placedAt: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    return wallet;
  }

  async getSellerFinanceSummary(user: RequestUserContext) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const wallet = await this.getVendorWallet(user);

    const [settlementAgg, pendingSettlements, releasedSettlements, suborderPayments, bankAccounts] =
      await Promise.all([
        this.prisma.vendorSettlement.aggregate({
          where: { walletId: wallet.id },
          _sum: {
            grossAmount: true,
            commissionAmount: true,
            gatewayFeeAmount: true,
            refundAdjAmount: true,
            netAmount: true,
          },
          _count: true,
        }),
        this.prisma.vendorSettlement.count({ where: { walletId: wallet.id, status: 'PENDING' } }),
        this.prisma.vendorSettlement.count({ where: { walletId: wallet.id, status: 'RELEASED' } }),
        this.prisma.vendorSuborder.findMany({
          where: { vendorId: user.vendorId },
          orderBy: { createdAt: 'desc' },
          take: 40,
          select: {
            id: true,
            suborderNumber: true,
            status: true,
            subtotalAmount: true,
            commissionAmount: true,
            vendorNetPayable: true,
            payableAmount: true,
            createdAt: true,
            order: {
              select: {
                orderNumber: true,
                paymentMethod: true,
                paymentStatus: true,
                placedAt: true,
              },
            },
          },
        }),
        this.prisma.sellerBankAccount.findMany({
          where: {
            sellerId: {
              in: [user.vendorId, user.userId].filter(Boolean) as string[],
            },
          },
          select: {
            id: true,
            sellerId: true,
            accountHolderName: true,
            bankName: true,
            maskedAccountNumber: true,
            ifscCode: true,
            branchName: true,
            accountType: true,
            verificationStatus: true,
            verifiedAt: true,
          },
        }),
      ]);

    return {
      wallet,
      summary: {
        availableBalance: wallet.availableBalance,
        pendingBalance: wallet.pendingBalance,
        reservedBalance: wallet.reservedBalance,
        withdrawnBalance: wallet.withdrawnBalance,
        currency: wallet.currency,
        totalGrossEarnings: settlementAgg._sum.grossAmount?.toString() ?? '0.00',
        totalCommissionsPaid: settlementAgg._sum.commissionAmount?.toString() ?? '0.00',
        totalGatewayFees: settlementAgg._sum.gatewayFeeAmount?.toString() ?? '0.00',
        totalRefundDeductions: settlementAgg._sum.refundAdjAmount?.toString() ?? '0.00',
        totalNetSettled: settlementAgg._sum.netAmount?.toString() ?? '0.00',
        settlementCount: settlementAgg._count,
        pendingSettlements,
        releasedSettlements,
      },
      recentPayments: suborderPayments,
      bankAccounts,
    };
  }

  async getSellerTransactions(user: RequestUserContext) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const wallet = await this.prisma.vendorWallet.upsert({
      where: { vendorId: user.vendorId },
      create: { vendorId: user.vendorId },
      update: {},
    });
    const entries = await this.prisma.vendorLedgerEntry.findMany({
      where: { walletId: wallet.id },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return { walletId: wallet.id, currency: wallet.currency, entries };
  }

  async requestVendorWithdrawal(user: RequestUserContext, dto: RequestWithdrawalDto) {
    if (!user.vendorId) throw new ForbiddenException('Vendor context required');
    const idempotencyKey = dto.idempotencyKey || randomUUID();

    return this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.vendorWithdrawal.findUnique({ where: { idempotencyKey } });
      if (existing) return existing;

      const wallet = await tx.vendorWallet.findUnique({ where: { vendorId: user.vendorId! } });
      if (!wallet) throw new NotFoundException('Vendor wallet not found');

      const amt = new Decimal(dto.amount);
      const avail = new Decimal(wallet.availableBalance.toString());
      if (amt.gt(avail)) {
        throw new BadRequestException({
          message: `Requested withdrawal NPR ${amt.toFixed(2)} exceeds available balance NPR ${avail.toFixed(2)}`,
          errorCode: 'INSUFFICIENT_WALLET_BALANCE',
        });
      }

      const nextAvail = avail.minus(amt);
      const nextReserved = new Decimal(wallet.reservedBalance.toString()).plus(amt);

      await tx.vendorWallet.update({
        where: { id: wallet.id },
        data: {
          availableBalance: new Prisma.Decimal(nextAvail.toFixed(2)),
          reservedBalance: new Prisma.Decimal(nextReserved.toFixed(2)),
          version: { increment: 1 },
        },
      });

      await tx.vendorLedgerEntry.create({
        data: {
          walletId: wallet.id,
          direction: LedgerDirection.DEBIT,
          bucket: 'AVAILABLE',
          amount: new Prisma.Decimal(amt.toFixed(2)),
          balanceAfter: new Prisma.Decimal(nextAvail.toFixed(2)),
          entryType: 'WITHDRAWAL',
          referenceId: idempotencyKey,
          idempotencyKey: `vendor-withdraw-req:${idempotencyKey}`,
          description: 'Vendor withdrawal reserved for payout review',
        },
      });

      return tx.vendorWithdrawal.create({
        data: {
          walletId: wallet.id,
          vendorId: user.vendorId!,
          amount: new Prisma.Decimal(amt.toFixed(2)),
          status: WithdrawalStatusType.REQUESTED,
          bankSnapshotJson: { note: 'Verified vendor bank account on file' },
          idempotencyKey,
        },
      });
    });
  }

  async approveVendorWithdrawalPayout(admin: RequestUserContext, withdrawalId: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const w = await tx.vendorWithdrawal.findUnique({ where: { id: withdrawalId } });
      if (!w) throw new NotFoundException('Withdrawal request not found');
      if (w.status === WithdrawalStatusType.PAID) {
        throw new ConflictException({
          message: 'Payout already executed for this withdrawal',
          errorCode: 'DUPLICATE_PAYOUT_PREVENTED',
        });
      }

      const wallet = await tx.vendorWallet.findUniqueOrThrow({ where: { id: w.walletId } });
      const amt = new Decimal(w.amount.toString());
      const nextReserved = new Decimal(wallet.reservedBalance.toString()).minus(amt);
      const nextWithdrawn = new Decimal(wallet.withdrawnBalance.toString()).plus(amt);

      await tx.vendorWallet.update({
        where: { id: wallet.id },
        data: {
          reservedBalance: new Prisma.Decimal(nextReserved.toFixed(2)),
          withdrawnBalance: new Prisma.Decimal(nextWithdrawn.toFixed(2)),
          version: { increment: 1 },
        },
      });

      await tx.vendorWithdrawal.update({
        where: { id: w.id },
        data: { status: WithdrawalStatusType.PAID, reviewedBy: admin.userId },
      });

      return tx.vendorPayout.create({
        data: {
          withdrawalId: w.id,
          payoutRef: `VND-PAY-${randomUUID().slice(0, 8).toUpperCase()}`,
          amount: w.amount,
          status: 'PAID',
          paidAt: new Date(),
        },
      });
    });
  }

  async upsertFareRule(admin: RequestUserContext, dto: UpsertFareRuleDto) {
    return this.prisma.runInTransaction(async (tx) => {
      await tx.deliveryFareRule.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      });
      return tx.deliveryFareRule.create({
        data: {
          name: dto.name,
          isActive: true,
          baseEarning: new Prisma.Decimal(dto.baseEarning),
          minGuaranteedEarning: new Prisma.Decimal(dto.minGuaranteedEarning),
          pickupAllowance: new Prisma.Decimal(dto.pickupAllowance),
          completionIncentive: new Prisma.Decimal(dto.completionIncentive),
          waitingPerMinRate: new Prisma.Decimal(dto.waitingPerMinRate ?? 0),
          multiOrderBonus: new Prisma.Decimal(dto.multiOrderBonus ?? 0),
          dayStartTime: dto.dayStartTime,
          dayEndTime: dto.dayEndTime,
          nightStartTime: dto.nightStartTime,
          nightEndTime: dto.nightEndTime,
          nightBonus: new Prisma.Decimal(dto.nightBonus),
          nightMultiplier: new Prisma.Decimal(dto.nightMultiplier),
          weekendBonus: new Prisma.Decimal(dto.weekendBonus ?? 0),
          holidayBonus: new Prisma.Decimal(dto.holidayBonus ?? 0),
          peakHourBonus: new Prisma.Decimal(dto.peakHourBonus ?? 0),
          distanceSlabsJson: dto.distanceSlabs as unknown as Prisma.InputJsonValue,
          createdBy: admin.userId,
        },
      });
    });
  }

  async recordDeliveryEarning(dto: CalculateDeliveryEarningDto) {
    const activeRule = await this.prisma.deliveryFareRule.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    });

    const ruleSnapshot: FareRuleSnapshot = activeRule
      ? {
          name: activeRule.name,
          baseEarning: Number(activeRule.baseEarning),
          minGuaranteedEarning: Number(activeRule.minGuaranteedEarning),
          pickupAllowance: Number(activeRule.pickupAllowance),
          completionIncentive: Number(activeRule.completionIncentive),
          waitingPerMinRate: Number(activeRule.waitingPerMinRate),
          multiOrderBonus: Number(activeRule.multiOrderBonus),
          dayStartTime: activeRule.dayStartTime,
          dayEndTime: activeRule.dayEndTime,
          nightStartTime: activeRule.nightStartTime,
          nightEndTime: activeRule.nightEndTime,
          nightBonus: Number(activeRule.nightBonus),
          nightMultiplier: Number(activeRule.nightMultiplier),
          weekendBonus: Number(activeRule.weekendBonus),
          holidayBonus: Number(activeRule.holidayBonus),
          peakHourBonus: Number(activeRule.peakHourBonus),
          distanceSlabs: activeRule.distanceSlabsJson as unknown as DistanceSlabRule[],
        }
      : {
          name: 'Default Nepal Configurable Slab Rule',
          baseEarning: 40,
          minGuaranteedEarning: 50,
          pickupAllowance: 10,
          completionIncentive: 10,
          waitingPerMinRate: 2,
          multiOrderBonus: 20,
          dayStartTime: '06:00',
          dayEndTime: '21:00',
          nightStartTime: '21:00',
          nightEndTime: '06:00',
          nightBonus: 35,
          nightMultiplier: 1.25,
          weekendBonus: 20,
          holidayBonus: 40,
          peakHourBonus: 15,
          distanceSlabs: [
            { minKm: 0, maxKm: 2, perKmRate: 10, flatBonus: 0 },
            { minKm: 2, maxKm: 5, perKmRate: 15, flatBonus: 10 },
            { minKm: 5, maxKm: 10, perKmRate: 22, flatBonus: 25 },
            { minKm: 10, maxKm: 999, perKmRate: 30, flatBonus: 40 },
          ],
        };

    const calc = this.fareEngine.calculateEarning(ruleSnapshot, {
      distanceKm: dto.distanceKm,
      waitingMinutes: dto.waitingMinutes,
      isMultiOrder: dto.isMultiOrder,
      isPeakHour: dto.isPeakHour,
      isHoliday: dto.isHoliday,
    });

    return this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.deliveryEarning.findUnique({
        where: { deliveryId: dto.deliveryId },
      });
      if (existing) return existing;

      const wallet = await tx.deliveryWallet.upsert({
        where: { partnerId: dto.partnerId },
        create: { partnerId: dto.partnerId },
        update: {},
      });

      const total = new Decimal(calc.totalEarning);
      const nextAvail = new Decimal(wallet.availableBalance.toString()).plus(total);
      const nextTotal = new Decimal(wallet.totalEarnings.toString()).plus(total);
      const nextBonus = new Decimal(wallet.bonusEarnings.toString()).plus(calc.bonusAmount);

      await tx.deliveryWallet.update({
        where: { id: wallet.id },
        data: {
          availableBalance: new Prisma.Decimal(nextAvail.toFixed(2)),
          totalEarnings: new Prisma.Decimal(nextTotal.toFixed(2)),
          bonusEarnings: new Prisma.Decimal(nextBonus.toFixed(2)),
          version: { increment: 1 },
        },
      });

      await tx.deliveryLedgerEntry.create({
        data: {
          walletId: wallet.id,
          direction: LedgerDirection.CREDIT,
          amount: new Prisma.Decimal(total.toFixed(2)),
          balanceAfter: new Prisma.Decimal(nextAvail.toFixed(2)),
          entryType: 'DELIVERY_EARNING',
          referenceId: dto.deliveryId,
          idempotencyKey: `delivery-earning:${dto.deliveryId}`,
          reason: `Completed delivery ${dto.deliveryId} (${dto.distanceKm} km, night=${calc.isNightShift})`,
        },
      });

      return tx.deliveryEarning.create({
        data: {
          walletId: wallet.id,
          partnerId: dto.partnerId,
          deliveryId: dto.deliveryId,
          suborderId: dto.suborderId,
          distanceKm: new Prisma.Decimal(dto.distanceKm),
          baseAmount: new Prisma.Decimal(calc.baseAmount),
          distanceAmount: new Prisma.Decimal(calc.distanceAmount),
          bonusAmount: new Prisma.Decimal(calc.bonusAmount),
          totalEarning: new Prisma.Decimal(calc.totalEarning),
          isNightShift: calc.isNightShift,
          ruleSnapshotJson: calc.appliedRuleSnapshot as unknown as Prisma.InputJsonValue,
        },
      });
    });
  }

  async createPayoutCycle(cycleType: PayoutCycleType, periodStart: Date, periodEnd: Date) {
    return this.prisma.payoutCycle.create({
      data: {
        cycleType,
        periodStart,
        periodEnd,
        scheduledDate: new Date(),
        status: 'OPEN',
      },
    });
  }

  async getDeliveryWallet(partnerId: string) {
    return this.prisma.deliveryWallet.upsert({
      where: { partnerId },
      create: { partnerId },
      update: {},
      include: {
        earnings: { orderBy: { createdAt: 'desc' }, take: 30 },
        ledgerEntries: { orderBy: { createdAt: 'desc' }, take: 50 },
        withdrawals: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
  }

  async verifyBankAccount(payload: {
    sellerId: string;
    accountHolderName: string;
    bankName: string;
    maskedAccountNumber: string;
    encryptedAccountNumber: string;
    ifscCode: string;
    branchName: string;
    accountType: string;
    cancelledChequeDocId?: string | null;
  }) {
    const cleanIfsc = payload.ifscCode.trim().toUpperCase();
    const isValidFormat =
      /^[A-Z0-9]{4,15}$/.test(cleanIfsc) && payload.accountHolderName.trim().length >= 2;
    const status = isValidFormat ? 'VERIFIED' : 'FAILED';
    const reference = `PENNYDROP-${randomUUID().slice(0, 10).toUpperCase()}`;

    let persistedToSql = false;
    try {
      await this.prisma.sellerBankAccount.upsert({
        where: { sellerId: payload.sellerId },
        create: {
          sellerId: payload.sellerId,
          accountHolderName: payload.accountHolderName,
          bankName: payload.bankName,
          maskedAccountNumber: payload.maskedAccountNumber,
          encryptedAccountNumber: payload.encryptedAccountNumber,
          ifscCode: cleanIfsc,
          branchName: payload.branchName,
          accountType: payload.accountType,
          cancelledChequeDocId: payload.cancelledChequeDocId ?? null,
          verificationStatus: status,
          verificationReference: reference,
          verifiedAt: status === 'VERIFIED' ? new Date() : null,
        },
        update: {
          accountHolderName: payload.accountHolderName,
          bankName: payload.bankName,
          maskedAccountNumber: payload.maskedAccountNumber,
          encryptedAccountNumber: payload.encryptedAccountNumber,
          ifscCode: cleanIfsc,
          branchName: payload.branchName,
          accountType: payload.accountType,
          cancelledChequeDocId: payload.cancelledChequeDocId ?? null,
          verificationStatus: status,
          verificationReference: reference,
          verifiedAt: status === 'VERIFIED' ? new Date() : null,
        },
      });
      persistedToSql = true;
    } catch {
      persistedToSql = false;
    }

    return {
      sellerId: payload.sellerId,
      status,
      reference,
      maskedAccountNumber: payload.maskedAccountNumber,
      persistedToSql,
    };
  }

  async getAdminFinanceOverview() {
    try {
      const [
        payments,
        vendorWallets,
        vendorWithdrawals,
        deliveryWallets,
        deliveryWithdrawals,
        codReconciliations,
        activeFareRule,
        commissionConfigs,
        sellerBankAccounts,
        deliveryDepositConfigs,
        deliveryDepositAccounts,
        deliveryDepositRefunds,
      ] = await Promise.all([
        this.prisma.payment.findMany({ orderBy: { createdAt: 'desc' }, take: 40 }),
        this.prisma.vendorWallet.findMany({ orderBy: { updatedAt: 'desc' }, take: 40 }),
        this.prisma.vendorWithdrawal.findMany({ orderBy: { createdAt: 'desc' }, take: 40 }),
        this.prisma.deliveryWallet.findMany({ orderBy: { updatedAt: 'desc' }, take: 40 }),
        this.prisma.deliveryWithdrawal.findMany({ orderBy: { createdAt: 'desc' }, take: 40 }),
        this.prisma.codReconciliation.findMany({ orderBy: { createdAt: 'desc' }, take: 40 }),
        this.prisma.deliveryFareRule.findFirst({
          where: { isActive: true },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.commissionConfig.findMany({
          where: { isActive: true },
          orderBy: { createdAt: 'desc' },
          take: 25,
        }),
        this.prisma.sellerBankAccount.findMany({
          orderBy: { updatedAt: 'desc' },
          take: 40,
          select: {
            id: true,
            sellerId: true,
            accountHolderName: true,
            bankName: true,
            maskedAccountNumber: true,
            ifscCode: true,
            branchName: true,
            accountType: true,
            verificationStatus: true,
            verificationReference: true,
            verifiedAt: true,
          },
        }),
        this.prisma.deliverySecurityDepositConfig.findMany({
          orderBy: { vehicleType: 'asc' },
        }),
        this.prisma.deliverySecurityDepositAccount.findMany({
          orderBy: { updatedAt: 'desc' },
          take: 40,
        }),
        this.prisma.deliveryDepositRefundRequest.findMany({
          orderBy: { createdAt: 'desc' },
          take: 40,
        }),
      ]);

      return {
        sqlAvailable: true,
        payments,
        vendorWallets,
        vendorWithdrawals,
        deliveryWallets,
        deliveryWithdrawals,
        codReconciliations,
        activeFareRule,
        commissionConfigs,
        sellerBankAccounts,
        deliveryDepositConfigs,
        deliveryDepositAccounts,
        deliveryDepositRefunds,
      };
    } catch {
      return {
        sqlAvailable: false,
        payments: [],
        vendorWallets: [],
        vendorWithdrawals: [],
        deliveryWallets: [],
        deliveryWithdrawals: [],
        codReconciliations: [],
        activeFareRule: null,
        commissionConfigs: [],
        sellerBankAccounts: [],
        deliveryDepositConfigs: [],
        deliveryDepositAccounts: [],
        deliveryDepositRefunds: [],
      };
    }
  }

  async listFareRules() {
    return this.prisma.deliveryFareRule.findMany({
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
    });
  }
}
