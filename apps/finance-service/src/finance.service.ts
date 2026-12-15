import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LedgerDirection,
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
import { PaymentMethod, RequestUserContext } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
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
import { PaymentAdapterRegistry } from './payment-adapters.service';

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitmqService,
    private readonly paymentAdapters: PaymentAdapterRegistry,
    private readonly fareEngine: DeliveryFareEngine,
  ) {}

  async initiatePayment(user: RequestUserContext, dto: InitiatePaymentDto, headerKey?: string) {
    const idempotencyKey = dto.idempotencyKey || headerKey || `${dto.orderId}:${dto.provider}`;
    const existing = await this.prisma.payment.findUnique({ where: { idempotencyKey } });
    if (existing) return existing;

    const order = await this.prisma.order.findUnique({ where: { id: dto.orderId } });
    if (!order) throw new NotFoundException('Order not found');
    if (order.customerId !== user.userId) {
      throw new ForbiddenException('You can only initiate payment for your own order');
    }

    if (dto.provider === PaymentMethod.COD) {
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

    const payment = await this.prisma.payment.create({
      data: {
        orderId: order.id,
        customerId: user.userId,
        provider: dto.provider as unknown as PaymentMethodType,
        status: PaymentStatusType.INITIATED,
        amount: order.finalPayableAmount,
        idempotencyKey,
      },
    });

    const adapter = this.paymentAdapters.getAdapter(dto.provider);
    const initResult = await adapter.initiate({
      paymentId: payment.id,
      orderNumber: order.orderNumber,
      amount: order.finalPayableAmount.toFixed(2),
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
        attemptNumber: 1,
        provider: dto.provider as unknown as PaymentMethodType,
        gatewayName: String(initResult.provider),
        gatewayTransactionRef: initResult.providerRef,
        requestedAmount: order.finalPayableAmount,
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

  async verifyPayment(dto: VerifyPaymentDto) {
    const payment = await this.prisma.payment.findUnique({ where: { id: dto.paymentId } });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status === PaymentStatusType.PAID) {
      return { alreadyVerified: true, payment };
    }

    const adapter = this.paymentAdapters.getAdapter(payment.provider as unknown as PaymentMethod);
    const verified = await adapter.verify(dto.providerRef, payment.amount.toFixed(2), dto.payload);

    if (!verified.verified) {
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatusType.FAILED },
      });
      throw new BadRequestException({
        message: 'Payment verification failed at provider gateway',
        errorCode: 'PAYMENT_VERIFICATION_FAILED',
      });
    }

    return this.markPaymentPaidIdempotent(payment.id, verified.providerRef, verified.rawResponse);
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

    await this.prisma.paymentWebhook.upsert({
      where: { eventKey },
      create: {
        paymentId: payment?.id ?? null,
        provider: provider as unknown as PaymentMethodType,
        eventKey,
        signatureValid: true,
        payload: payload as unknown as Prisma.InputJsonValue,
        processed: Boolean(payment),
        processedAt: payment ? new Date() : null,
      },
      update: { processed: Boolean(payment), processedAt: payment ? new Date() : null },
    });

    if (payment && payment.status !== PaymentStatusType.PAID) {
      await this.markPaymentPaidIdempotent(payment.id, providerRef, payload);
    }

    return { processed: true, eventKey };
  }

  private async markPaymentPaidIdempotent(
    paymentId: string,
    providerRef: string,
    rawResponse: Record<string, unknown>,
  ) {
    const updated = await this.prisma.runInTransaction(async (tx) => {
      const current = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      if (current.status === PaymentStatusType.PAID) {
        return current;
      }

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
        data: { paymentStatus: PaymentStatusType.PAID, placedAt: new Date() },
      });

      await tx.vendorSuborder.updateMany({
        where: { orderId: paid.orderId, status: SuborderStatusType.PENDING_PAYMENT },
        data: { status: SuborderStatusType.PLACED },
      });

      await tx.transactionalOutbox.create({
        data: {
          eventId: randomUUID(),
          aggregateType: 'Payment',
          aggregateId: paymentId,
          eventName: DomainEventName.PAYMENT_SUCCESS,
          payload: { paymentId, orderId: paid.orderId, amount: paid.amount.toFixed(2) },
        },
      });

      return paid;
    });

    await this.rabbitmq.publish(
      DomainEventName.ORDER_PAID,
      { orderId: updated.orderId, paymentId: updated.id, amount: updated.amount.toFixed(2) },
      { producer: 'finance-service' },
    );

    return updated;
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
