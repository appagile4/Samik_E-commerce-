import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LedgerDirection,
  OrderStatusType,
  PaymentMethodType,
  PaymentStatusType,
  Prisma,
  SuborderStatusType,
  WithdrawalStatusType,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import Decimal from 'decimal.js';
import {
  PaymentMethod,
  RequestUserContext,
  resolveSuborderPayables,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import {
  RecordCodCollectionDto,
  RetryPaymentDto,
  UpsertGatewayConfigDto,
  UpsertMarketplaceChargeDto,
} from './dto/finance.dto';
import { PaymentAdapterRegistry } from './payment-adapters.service';

export interface DoubleEntryLineInput {
  accountCode: string;
  accountName: string;
  accountType: 'ASSET' | 'LIABILITY' | 'REVENUE' | 'EXPENSE' | 'EQUITY';
  debitAmount: string;
  creditAmount: string;
  description: string;
  ownerType?: string;
  ownerId?: string;
}

/** Callers that refund automatically, without a person checking the money was returned. */
const SYSTEM_REFUND_ACTORS = new Set(['order-service', 'system:finance-service']);

/** Refunds the customer has not received yet. */
const OPEN_REFUND_STATUSES: PaymentStatusType[] = [
  PaymentStatusType.REFUND_PENDING,
  PaymentStatusType.FAILED,
];

@Injectable()
export class LedgerSettlementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitmqService,
    private readonly paymentAdapters: PaymentAdapterRegistry,
  ) {}

  async listGatewayConfigs() {
    const configs = await this.prisma.paymentGatewayConfig.findMany({
      orderBy: { provider: 'asc' },
    });
    if (configs.length > 0) return configs;

    return [
      {
        provider: 'ESEWA',
        displayName: 'eSewa ePay',
        isEnabled: true,
        mode: 'SANDBOX',
        supportedMethodsJson: ['WALLET'],
      },
      {
        provider: 'KHALTI',
        displayName: 'Khalti Wallet & ConnectIPS',
        isEnabled: true,
        mode: 'SANDBOX',
        supportedMethodsJson: ['WALLET', 'NET_BANKING'],
      },
      {
        provider: 'FONEPAY',
        displayName: 'Fonepay Dynamic QR',
        isEnabled: true,
        mode: 'SANDBOX',
        supportedMethodsJson: ['UPI', 'WALLET'],
      },
      {
        provider: 'RAZORPAY',
        displayName: 'Razorpay (UPI / Cards / NetBanking / Wallets)',
        isEnabled: true,
        mode: 'SANDBOX',
        supportedMethodsJson: ['UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'NET_BANKING', 'WALLET'],
      },
      {
        provider: 'CASHFREE',
        displayName: 'Cashfree Payments',
        isEnabled: false,
        mode: 'SANDBOX',
        supportedMethodsJson: ['UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'NET_BANKING'],
      },
      {
        provider: 'PAYU',
        displayName: 'PayU Marketplace',
        isEnabled: false,
        mode: 'SANDBOX',
        supportedMethodsJson: ['CREDIT_CARD', 'DEBIT_CARD', 'NET_BANKING'],
      },
      {
        provider: 'COD',
        displayName: 'Cash on Delivery (COD / Doorstep UPI)',
        isEnabled: true,
        mode: 'LIVE',
        supportedMethodsJson: ['COD'],
      },
    ];
  }

  async upsertGatewayConfig(admin: RequestUserContext, dto: UpsertGatewayConfigDto) {
    const provider = dto.provider.trim().toUpperCase();
    const record = await this.prisma.paymentGatewayConfig.upsert({
      where: { provider },
      create: {
        provider,
        displayName: dto.displayName.trim(),
        isEnabled: dto.isEnabled,
        mode: dto.mode,
        supportedMethodsJson: dto.supportedMethods as unknown as Prisma.InputJsonValue,
        minOrderAmount:
          dto.minOrderAmount !== undefined ? new Prisma.Decimal(dto.minOrderAmount) : null,
        maxOrderAmount:
          dto.maxOrderAmount !== undefined ? new Prisma.Decimal(dto.maxOrderAmount) : null,
        restrictedCategories: [],
        updatedBy: admin.userId,
      },
      update: {
        displayName: dto.displayName.trim(),
        isEnabled: dto.isEnabled,
        mode: dto.mode,
        supportedMethodsJson: dto.supportedMethods as unknown as Prisma.InputJsonValue,
        minOrderAmount:
          dto.minOrderAmount !== undefined ? new Prisma.Decimal(dto.minOrderAmount) : null,
        maxOrderAmount:
          dto.maxOrderAmount !== undefined ? new Prisma.Decimal(dto.maxOrderAmount) : null,
        updatedBy: admin.userId,
      },
    });
    await this.prisma.auditRecord.create({
      data: {
        service: 'finance-service',
        actorId: admin.userId,
        actorRole: admin.role,
        action: 'GATEWAY_CONFIG_UPDATED',
        entityType: 'PaymentGatewayConfig',
        entityId: record.id,
        afterJson: record as unknown as Prisma.InputJsonValue,
      },
    });
    return record;
  }

  async retryOrderPayment(user: RequestUserContext, paymentId: string, dto: RetryPaymentDto) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { order: true, attempts: { orderBy: { attemptNumber: 'desc' }, take: 1 } },
    });
    if (!payment) throw new NotFoundException('Payment session not found');
    if (payment.customerId !== user.userId) {
      throw new ForbiddenException('You can only retry payments for your own orders');
    }
    if (
      payment.status === PaymentStatusType.PAID ||
      payment.order.paymentStatus === PaymentStatusType.PAID
    ) {
      throw new ConflictException('Order payment is already paid');
    }
    if (payment.order.status === OrderStatusType.CANCELLED) {
      throw new ConflictException({
        message: 'This order has been cancelled and can no longer be paid',
        errorCode: 'ORDER_CANCELLED',
      });
    }

    const nextAttemptNumber = (payment.attempts[0]?.attemptNumber ?? payment.attemptCount) + 1;
    const adapter = this.paymentAdapters.getAdapter(dto.provider);
    const initResult = await adapter.initiate({
      paymentId: payment.id,
      orderNumber: payment.order.orderNumber,
      amount: payment.amount.toFixed(2),
      currency: payment.currency,
      preferredMethodLabel: dto.provider,
    });

    await this.prisma.runInTransaction(async (tx) => {
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          provider: dto.provider as unknown as PaymentMethodType,
          gatewayName: String(initResult.provider),
          paymentMethodLabel: dto.provider,
          providerRef: initResult.providerRef,
          status: PaymentStatusType.INITIATED,
          attemptCount: nextAttemptNumber,
          failureReason: null,
        },
      });
      await tx.paymentAttempt.create({
        data: {
          paymentId: payment.id,
          attemptNumber: nextAttemptNumber,
          provider: dto.provider as unknown as PaymentMethodType,
          gatewayName: String(initResult.provider),
          gatewayTransactionRef: initResult.providerRef,
          requestedAmount: payment.amount,
          currency: payment.currency,
          status: PaymentStatusType.INITIATED,
          responsePayload: initResult as unknown as Prisma.InputJsonValue,
        },
      });
      await tx.paymentStatusHistory.create({
        data: {
          paymentId: payment.id,
          fromStatus: payment.status,
          toStatus: PaymentStatusType.INITIATED,
          actorId: user.userId,
          reason: `Customer payment retry #${nextAttemptNumber} via ${dto.provider}`,
        },
      });
    });

    return { paymentId: payment.id, attemptNumber: nextAttemptNumber, ...initResult };
  }

  async getPaymentDetailForCustomer(user: RequestUserContext, paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        order: { select: { id: true, orderNumber: true, status: true, finalPayableAmount: true } },
        attempts: { orderBy: { attemptNumber: 'desc' } },
        statusHistory: { orderBy: { createdAt: 'desc' } },
        refunds: true,
      },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    const isAdmin = user.role.includes('ADMIN') || user.role.includes('FINANCE');
    if (!isAdmin && payment.customerId !== user.userId) {
      throw new ForbiddenException('Access denied to payment details');
    }
    return payment;
  }

  async listCustomerPayments(customerId: string) {
    return this.prisma.payment.findMany({
      where: { customerId },
      include: {
        order: { select: { orderNumber: true, status: true, placedAt: true } },
        refunds: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async recordDoubleEntry(params: {
    eventType: string;
    referenceId: string;
    orderId?: string;
    vendorId?: string;
    partnerId?: string;
    idempotencyKey: string;
    description: string;
    lines: DoubleEntryLineInput[];
  }) {
    const existing = await this.prisma.ledgerTransaction.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
      include: { entries: true },
    });
    if (existing) return existing;

    let debitSum = new Decimal(0);
    let creditSum = new Decimal(0);
    for (const line of params.lines) {
      debitSum = debitSum.plus(line.debitAmount);
      creditSum = creditSum.plus(line.creditAmount);
    }
    if (!debitSum.eq(creditSum) || debitSum.lte(0)) {
      throw new BadRequestException({
        message: `Unbalanced double-entry transaction: debit=${debitSum.toFixed(2)}, credit=${creditSum.toFixed(2)}`,
        errorCode: 'UNBALANCED_LEDGER_TX',
      });
    }

    return this.prisma.runInTransaction(async (tx) => {
      const createdTx = await tx.ledgerTransaction.create({
        data: {
          transactionRef: `GL-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 6).toUpperCase()}`,
          eventType: params.eventType,
          referenceId: params.referenceId,
          orderId: params.orderId ?? null,
          vendorId: params.vendorId ?? null,
          partnerId: params.partnerId ?? null,
          description: params.description,
          idempotencyKey: params.idempotencyKey,
        },
      });

      for (const line of params.lines) {
        const account = await tx.financialAccount.upsert({
          where: { accountCode: line.accountCode },
          create: {
            accountCode: line.accountCode,
            accountName: line.accountName,
            accountType: line.accountType,
            ownerType: line.ownerType ?? null,
            ownerId: line.ownerId ?? null,
          },
          update: {},
        });
        const netDelta =
          account.accountType === 'ASSET' || account.accountType === 'EXPENSE'
            ? new Decimal(line.debitAmount).minus(line.creditAmount)
            : new Decimal(line.creditAmount).minus(line.debitAmount);

        await tx.financialAccount.update({
          where: { id: account.id },
          data: {
            balance: new Prisma.Decimal(
              new Decimal(account.balance.toString()).plus(netDelta).toFixed(2),
            ),
          },
        });
        await tx.ledgerEntry.create({
          data: {
            ledgerTransactionId: createdTx.id,
            accountId: account.id,
            debitAmount: new Prisma.Decimal(line.debitAmount),
            creditAmount: new Prisma.Decimal(line.creditAmount),
            description: line.description,
          },
        });
      }

      return tx.ledgerTransaction.findUniqueOrThrow({
        where: { id: createdTx.id },
        include: { entries: { include: { account: true } } },
      });
    });
  }

  async upsertMarketplaceCharge(admin: RequestUserContext, dto: UpsertMarketplaceChargeDto) {
    return this.prisma.marketplaceChargeConfig.create({
      data: {
        chargeType: dto.chargeType,
        name: dto.name.trim(),
        calcMode: dto.calcMode,
        value: new Prisma.Decimal(dto.value),
        scopeType: dto.scopeType || 'GLOBAL',
        scopeId: dto.scopeId || null,
        isActive: true,
        updatedBy: admin.userId,
      },
    });
  }

  async listMarketplaceCharges() {
    return this.prisma.marketplaceChargeConfig.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async resolveApplicableCommission(params: {
    vendorId: string;
    categoryId?: string;
    productId?: string;
    orderValue: number;
  }) {
    const now = new Date();
    const rules = await this.prisma.commissionConfig.findMany({
      where: {
        isActive: true,
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
      },
      orderBy: { createdAt: 'desc' },
    });

    const priorityOrder = [
      { type: 'PRODUCT', id: params.productId },
      { type: 'VENDOR', id: params.vendorId },
      { type: 'CATEGORY', id: params.categoryId },
      { type: 'ORDER_VALUE', id: undefined },
      { type: 'GLOBAL', id: undefined },
    ];

    for (const p of priorityOrder) {
      const matched = rules.find((r) => {
        if (r.scopeType !== p.type) return false;
        if (p.id && r.scopeId !== p.id) return false;
        if (r.minOrderValue && params.orderValue < Number(r.minOrderValue)) return false;
        if (r.maxOrderValue && params.orderValue > Number(r.maxOrderValue)) return false;
        return true;
      });
      if (matched) {
        return {
          commissionType: matched.commissionType as 'PERCENTAGE' | 'FIXED',
          rateValue: Number(matched.rateValue),
          scopeType: matched.scopeType,
          ruleId: matched.id,
        };
      }
    }

    return {
      commissionType: 'PERCENTAGE' as const,
      rateValue: 10,
      scopeType: 'DEFAULT',
      ruleId: null,
    };
  }

  async scheduleSettlementForSuborder(suborderId: string, holdDays = 3) {
    const suborder = await this.prisma.vendorSuborder.findUnique({
      where: { id: suborderId },
      include: { order: true, settlements: true },
    });
    if (!suborder) throw new NotFoundException('Suborder not found');
    if (suborder.settlements.length > 0) {
      return suborder.settlements[0];
    }

    const activeCharges = await this.prisma.marketplaceChargeConfig.findMany({
      where: { isActive: true },
    });
    let logisticsFee = new Decimal(0);
    let collectionFee = new Decimal(0);
    let otherFees = new Decimal(0);
    const gross = new Decimal(suborder.subtotalAmount.toString());

    for (const c of activeCharges) {
      const chargeAmt =
        c.calcMode === 'PERCENTAGE'
          ? gross.mul(c.value.toString()).div(100)
          : new Decimal(c.value.toString());
      if (c.chargeType === 'LOGISTICS_FEE') logisticsFee = logisticsFee.plus(chargeAmt);
      else if (c.chargeType === 'COLLECTION_FEE') collectionFee = collectionFee.plus(chargeAmt);
      else otherFees = otherFees.plus(chargeAmt);
    }

    const commission = new Decimal(suborder.commissionAmount.toString());
    const net = Decimal.max(
      0,
      gross.minus(commission).minus(logisticsFee).minus(collectionFee).minus(otherFees),
    );
    const holdUntil = new Date(
      (suborder.deliveredAt?.getTime() ?? Date.now()) + holdDays * 86400_000,
    );

    const settlement = await this.prisma.runInTransaction(async (tx) => {
      const wallet = await tx.vendorWallet.upsert({
        where: { vendorId: suborder.vendorId },
        create: { vendorId: suborder.vendorId },
        update: {},
      });
      const nextPending = new Decimal(wallet.pendingBalance.toString()).plus(net);
      await tx.vendorWallet.update({
        where: { id: wallet.id },
        data: {
          pendingBalance: new Prisma.Decimal(nextPending.toFixed(2)),
          version: { increment: 1 },
        },
      });
      await tx.vendorLedgerEntry.create({
        data: {
          walletId: wallet.id,
          direction: LedgerDirection.CREDIT,
          bucket: 'PENDING',
          amount: new Prisma.Decimal(net.toFixed(2)),
          balanceAfter: new Prisma.Decimal(nextPending.toFixed(2)),
          entryType: 'SALE_GROSS',
          referenceId: suborder.id,
          idempotencyKey: `settlement-hold:${suborder.id}`,
          description: `Suborder ${suborder.suborderNumber} settlement queued (hold until ${holdUntil.toISOString().slice(0, 10)})`,
        },
      });

      return tx.vendorSettlement.create({
        data: {
          walletId: wallet.id,
          suborderId: suborder.id,
          grossAmount: suborder.subtotalAmount,
          commissionAmount: suborder.commissionAmount,
          logisticsFeeAmount: new Prisma.Decimal(logisticsFee.toFixed(2)),
          collectionFeeAmount: new Prisma.Decimal(collectionFee.toFixed(2)),
          otherFeesAmount: new Prisma.Decimal(otherFees.toFixed(2)),
          netAmount: new Prisma.Decimal(net.toFixed(2)),
          ruleSnapshotJson: {
            commissionRatePct: suborder.commissionRatePct.toString(),
            holdDays,
          },
          status: holdDays <= 0 ? 'RELEASED' : 'PENDING',
          holdUntil,
          releasedAt: holdDays <= 0 ? new Date() : null,
        },
      });
    });

    await this.recordDoubleEntry({
      eventType: 'SUBORDER_SETTLEMENT_CREATED',
      referenceId: settlement.id,
      orderId: suborder.orderId,
      vendorId: suborder.vendorId,
      idempotencyKey: `gl-settlement:${suborder.id}`,
      description: `Recognize commission & seller payable for ${suborder.suborderNumber}`,
      lines: [
        {
          accountCode: 'ASSET_PLATFORM_CLEARING',
          accountName: 'Marketplace Payment Clearing',
          accountType: 'ASSET',
          debitAmount: gross.toFixed(2),
          creditAmount: '0.00',
          description: `Gross order value for ${suborder.suborderNumber}`,
        },
        {
          accountCode: `LIABILITY_SELLER_${suborder.vendorId}`,
          accountName: `Seller Payable (${suborder.vendorId})`,
          accountType: 'LIABILITY',
          ownerType: 'SELLER',
          ownerId: suborder.vendorId,
          debitAmount: '0.00',
          creditAmount: net.toFixed(2),
          description: 'Net seller payable',
        },
        {
          accountCode: 'REVENUE_PLATFORM_COMMISSION',
          accountName: 'Marketplace Commission & Service Revenue',
          accountType: 'REVENUE',
          debitAmount: '0.00',
          creditAmount: gross.minus(net).toFixed(2),
          description: 'Commission + service fees',
        },
      ],
    });

    return settlement;
  }

  async releaseMaturedSettlements(actorId: string) {
    const now = new Date();
    const candidates = await this.prisma.vendorSettlement.findMany({
      where: {
        status: 'PENDING',
        OR: [{ holdUntil: null }, { holdUntil: { lte: now } }],
      },
      include: {
        suborder: {
          include: {
            returnRequests: { where: { status: { notIn: ['REJECTED', 'CANCELLED'] } } },
          },
        },
      },
    });

    let releasedCount = 0;
    for (const s of candidates) {
      if (s.suborder.returnRequests.length > 0) {
        await this.prisma.vendorSettlement.update({
          where: { id: s.id },
          data: { status: 'ON_HOLD' },
        });
        continue;
      }

      await this.prisma.runInTransaction(async (tx) => {
        const wallet = await tx.vendorWallet.findUniqueOrThrow({ where: { id: s.walletId } });
        const net = new Decimal(s.netAmount.toString());
        const nextPending = Decimal.max(
          0,
          new Decimal(wallet.pendingBalance.toString()).minus(net),
        );
        const nextAvail = new Decimal(wallet.availableBalance.toString()).plus(net);

        await tx.vendorWallet.update({
          where: { id: wallet.id },
          data: {
            pendingBalance: new Prisma.Decimal(nextPending.toFixed(2)),
            availableBalance: new Prisma.Decimal(nextAvail.toFixed(2)),
            version: { increment: 1 },
          },
        });
        await tx.vendorSettlement.update({
          where: { id: s.id },
          data: { status: 'RELEASED', releasedAt: new Date() },
        });
        await tx.vendorLedgerEntry.create({
          data: {
            walletId: wallet.id,
            direction: LedgerDirection.CREDIT,
            bucket: 'AVAILABLE',
            amount: new Prisma.Decimal(net.toFixed(2)),
            balanceAfter: new Prisma.Decimal(nextAvail.toFixed(2)),
            entryType: 'SETTLEMENT_RELEASE',
            referenceId: s.suborderId,
            idempotencyKey: `settlement-release:${s.id}`,
            description: `Released matured settlement for ${s.suborder.suborderNumber} (actor=${actorId})`,
          },
        });
      });
      releasedCount += 1;
    }

    return { checkedCount: candidates.length, releasedCount };
  }

  async createSellerPayoutBatch(
    admin: RequestUserContext,
    scheduleType: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM',
    minThreshold = 100,
  ) {
    const eligibleWallets = await this.prisma.vendorWallet.findMany({
      where: { availableBalance: { gte: new Prisma.Decimal(minThreshold) } },
    });

    const batch = await this.prisma.payoutBatch.create({
      data: {
        batchCode: `BATCH-${scheduleType}-${Date.now().toString(36).toUpperCase()}`,
        targetType: 'SELLER',
        scheduleType,
        totalAmount: new Prisma.Decimal(
          eligibleWallets
            .reduce((acc, w) => acc.plus(w.availableBalance.toString()), new Decimal(0))
            .toFixed(2),
        ),
        itemCount: eligibleWallets.length,
        status: 'APPROVED',
        approvedBy: admin.userId,
        processedAt: new Date(),
      },
    });

    const payoutsCreated: string[] = [];
    for (const wallet of eligibleWallets) {
      const bank = await this.prisma.sellerBankAccount.findFirst({
        where: { sellerId: wallet.vendorId, verificationStatus: 'VERIFIED' },
      });
      if (!bank) continue;

      const amt = new Decimal(wallet.availableBalance.toString());
      await this.prisma.runInTransaction(async (tx) => {
        const fresh = await tx.vendorWallet.findUniqueOrThrow({ where: { id: wallet.id } });
        const withdraw = await tx.vendorWithdrawal.create({
          data: {
            walletId: fresh.id,
            vendorId: fresh.vendorId,
            amount: new Prisma.Decimal(amt.toFixed(2)),
            status: WithdrawalStatusType.PAID,
            reviewedBy: admin.userId,
            bankSnapshotJson: {
              bankName: bank.bankName,
              maskedAccountNumber: bank.maskedAccountNumber,
            },
            idempotencyKey: `batch:${batch.id}:${fresh.vendorId}`,
          },
        });
        await tx.vendorWallet.update({
          where: { id: fresh.id },
          data: {
            availableBalance: new Prisma.Decimal('0.00'),
            withdrawnBalance: new Prisma.Decimal(
              new Decimal(fresh.withdrawnBalance.toString()).plus(amt).toFixed(2),
            ),
            version: { increment: 1 },
          },
        });
        await tx.vendorLedgerEntry.create({
          data: {
            walletId: fresh.id,
            direction: LedgerDirection.DEBIT,
            bucket: 'AVAILABLE',
            amount: new Prisma.Decimal(amt.toFixed(2)),
            balanceAfter: new Prisma.Decimal('0.00'),
            entryType: 'WITHDRAWAL',
            referenceId: batch.batchCode,
            idempotencyKey: `batch-ledger:${batch.id}:${fresh.vendorId}`,
            description: `Scheduled ${scheduleType} payout batch ${batch.batchCode}`,
          },
        });
        const payout = await tx.vendorPayout.create({
          data: {
            withdrawalId: withdraw.id,
            payoutRef: `BCH-PAY-${randomUUID().slice(0, 8).toUpperCase()}`,
            amount: new Prisma.Decimal(amt.toFixed(2)),
            status: 'PAID',
            paidAt: new Date(),
          },
        });
        payoutsCreated.push(payout.payoutRef);
      });
    }

    return { batch, payoutsCreatedCount: payoutsCreated.length, payoutsCreated };
  }

  async recordCodCollection(user: RequestUserContext, dto: RecordCodCollectionDto) {
    const suborder = await this.prisma.vendorSuborder.findUnique({
      where: { id: dto.suborderId },
      include: {
        order: { include: { suborders: { select: { id: true, payableAmount: true } } } },
      },
    });
    if (!suborder) throw new NotFoundException('Suborder not found');
    const expected = new Decimal(
      resolveSuborderPayables(suborder.order).get(suborder.id) ?? suborder.payableAmount.toString(),
    );
    const collected = new Decimal(dto.collectedAmount);
    const discrepancy = expected.minus(collected);
    const hasMismatch = !discrepancy.eq(0);

    const record = await this.prisma.codReconciliation.upsert({
      where: { suborderId: dto.suborderId },
      create: {
        suborderId: dto.suborderId,
        partnerId: user.deliveryPartnerId || user.userId,
        expectedAmount: expected,
        collectedAmount: new Prisma.Decimal(collected.toFixed(2)),
        discrepancyAmount: new Prisma.Decimal(discrepancy.toFixed(2)),
        collectionMethod: dto.collectionMethod,
        depositReference: dto.depositReference ?? null,
        depositProofUrl: dto.depositProofUrl ?? null,
        disputeNote: dto.disputeNote ?? null,
        status: hasMismatch ? 'DISPUTED' : dto.depositReference ? 'DEPOSITED' : 'COLLECTED',
        collectedAt: new Date(),
        depositedAt: dto.depositReference ? new Date() : null,
      },
      update: {
        collectedAmount: new Prisma.Decimal(collected.toFixed(2)),
        discrepancyAmount: new Prisma.Decimal(discrepancy.toFixed(2)),
        collectionMethod: dto.collectionMethod,
        depositReference: dto.depositReference ?? null,
        depositProofUrl: dto.depositProofUrl ?? null,
        disputeNote: dto.disputeNote ?? null,
        status: hasMismatch ? 'DISPUTED' : dto.depositReference ? 'DEPOSITED' : 'COLLECTED',
        depositedAt: dto.depositReference ? new Date() : null,
      },
    });

    await this.rabbitmq.publish(
      DomainEventName.COD_COLLECTION_RECORDED,
      {
        suborderId: dto.suborderId,
        partnerId: record.partnerId,
        collectedAmount: collected.toFixed(2),
        status: record.status,
      },
      { producer: 'finance-service' },
    );
    return record;
  }

  async verifyAndSettleCodAdmin(
    admin: RequestUserContext,
    reconciliationId: string,
    approved: boolean,
    note?: string,
  ) {
    const rec = await this.prisma.codReconciliation.findUnique({ where: { id: reconciliationId } });
    if (!rec) throw new NotFoundException('COD reconciliation record not found');
    return this.prisma.codReconciliation.update({
      where: { id: reconciliationId },
      data: {
        status: approved ? 'SETTLED' : 'DISPUTED',
        settledAmount: approved ? rec.collectedAmount : new Prisma.Decimal('0.00'),
        settledAt: approved ? new Date() : null,
        verifiedBy: admin.userId,
        disputeNote: note ?? rec.disputeNote,
      },
    });
  }

  async executeRefundWithThreshold(
    user: RequestUserContext,
    dto: {
      paymentId: string;
      suborderId?: string;
      returnRequestId?: string;
      amount: number;
      refundType?: string;
      reason: string;
      idempotencyKey?: string;
    },
  ) {
    const rules = await this.prisma.refundApprovalRule.findMany({
      where: { isActive: true },
      orderBy: { maxAmount: 'asc' },
    });
    const matchedRule = rules.find(
      (r) => dto.amount >= Number(r.minAmount) && dto.amount <= Number(r.maxAmount),
    );
    if (
      matchedRule &&
      !matchedRule.autoApprove &&
      user.role !== UserRole.SUPER_ADMIN &&
      user.role !== (matchedRule.requiredRole as UserRole) &&
      user.role !== UserRole.FINANCE_ADMIN &&
      user.role !== UserRole.FINANCE_MANAGER
    ) {
      throw new ForbiddenException({
        message: `Refund of ${dto.amount} requires ${matchedRule.requiredRole} authorization`,
        errorCode: 'REFUND_THRESHOLD_REQUIRES_ESCALATION',
      });
    }

    const idempotencyKey = dto.idempotencyKey || randomUUID();
    const existing = await this.prisma.paymentRefund.findUnique({ where: { idempotencyKey } });
    if (existing) return existing;

    const payment = await this.prisma.payment.findUnique({ where: { id: dto.paymentId } });
    if (!payment) throw new NotFoundException('Payment not found');
    // Cash orders have no online payment record to check; the money was collected on delivery
    const wasPaid =
      payment.provider === PaymentMethodType.COD
        ? (await this.prisma.vendorSuborder.count({
            where: { orderId: payment.orderId, deliveredAt: { not: null } },
          })) > 0
        : payment.status === PaymentStatusType.PAID ||
          payment.status === PaymentStatusType.PARTIALLY_REFUNDED;
    if (!wasPaid) {
      throw new BadRequestException({
        message: 'Only paid or partially refunded payments can be refunded',
        errorCode: 'PAYMENT_NOT_REFUNDABLE',
      });
    }
    // Money already promised in a pending refund must not be refunded a second time
    const pending = await this.prisma.paymentRefund.aggregate({
      where: { paymentId: payment.id, status: PaymentStatusType.REFUND_PENDING },
      _sum: { amount: true },
    });
    const remaining = new Decimal(payment.amount.toString())
      .minus(payment.refundedAmount.toString())
      .minus(pending._sum.amount?.toString() ?? 0);
    const reqAmt = new Decimal(dto.amount);
    if (reqAmt.gt(remaining)) {
      throw new BadRequestException({
        message: `Requested refund ${reqAmt.toFixed(2)} exceeds remaining paid amount ${remaining.toFixed(2)}`,
        errorCode: 'REFUND_EXCEEDS_PAID_AMOUNT',
      });
    }

    let gatewayRefundStatus: PaymentStatusType = PaymentStatusType.REFUNDED;
    let gatewayRef: string | null = null;
    let gatewayError: string | null = null;

    if (payment.provider !== PaymentMethodType.COD && payment.providerRef) {
      try {
        const adapter = this.paymentAdapters.getAdapter(
          payment.provider as unknown as PaymentMethod,
        );
        if (adapter.initiateRefund) {
          const gwRes = await adapter.initiateRefund({
            providerRef: payment.providerRef,
            amount: reqAmt.toFixed(2),
            refundId: idempotencyKey,
            reason: dto.reason,
          });
          gatewayRef = gwRes.refundRef;
          gatewayRefundStatus =
            gwRes.status === 'FAILED'
              ? PaymentStatusType.FAILED
              : gwRes.status === 'PROCESSING'
                ? PaymentStatusType.REFUND_PENDING
                : PaymentStatusType.REFUNDED;
        }
      } catch (err) {
        gatewayError =
          err instanceof Error ? err.message : 'Gateway refund invocation skipped/failed';
        // Nobody has sent the money back yet, so an automatic refund must not be shown as done.
        // (When a person records a refund here they have paid it out by hand.)
        if (SYSTEM_REFUND_ACTORS.has(user.userId)) {
          gatewayRefundStatus = PaymentStatusType.REFUND_PENDING;
        }
      }
    }

    return this.prisma.runInTransaction(async (tx) => {
      const refund = await tx.paymentRefund.create({
        data: {
          paymentId: payment.id,
          suborderId: dto.suborderId ?? null,
          returnRequestId: dto.returnRequestId ?? null,
          refundType: dto.refundType || 'RETURN_REFUND',
          amount: new Prisma.Decimal(reqAmt.toFixed(2)),
          itemAmount: new Prisma.Decimal(reqAmt.toFixed(2)),
          reason: dto.reason,
          status: gatewayRefundStatus,
          providerRef: gatewayRef,
          gatewayError,
          approvedBy: user.userId,
          approvedByRole: user.role,
          idempotencyKey,
          processedAt: gatewayRefundStatus === PaymentStatusType.REFUNDED ? new Date() : null,
        },
      });

      if (gatewayRefundStatus === PaymentStatusType.REFUNDED) {
        const newRefunded = new Decimal(payment.refundedAmount.toString()).plus(reqAmt);
        const newPayStatus = newRefunded.eq(payment.amount.toString())
          ? PaymentStatusType.REFUNDED
          : PaymentStatusType.PARTIALLY_REFUNDED;
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            refundedAmount: new Prisma.Decimal(newRefunded.toFixed(2)),
            status: newPayStatus,
          },
        });
        if (dto.suborderId) {
          await tx.vendorSuborder.updateMany({
            where: { id: dto.suborderId },
            data: { status: SuborderStatusType.REFUNDED },
          });
        }
      }

      return refund;
    });
  }

  async listPendingCustomerRefunds() {
    const refunds = await this.prisma.paymentRefund.findMany({
      where: { status: { in: OPEN_REFUND_STATUSES } },
      orderBy: { createdAt: 'asc' },
      take: 200,
      include: {
        payment: {
          select: {
            provider: true,
            providerRef: true,
            order: {
              select: {
                orderNumber: true,
                addressSnapshot: { select: { fullName: true, phone: true } },
              },
            },
          },
        },
      },
    });
    return refunds.map((r) => ({
      id: r.id,
      orderNumber: r.payment.order.orderNumber,
      customerName: r.payment.order.addressSnapshot?.fullName ?? null,
      customerPhone: r.payment.order.addressSnapshot?.phone ?? null,
      provider: r.payment.provider,
      paymentReference: r.payment.providerRef,
      amount: r.amount.toString(),
      reason: r.reason,
      status: r.status,
      gatewayError: r.gatewayError,
      createdAt: r.createdAt,
    }));
  }

  async completePendingCustomerRefund(
    admin: RequestUserContext,
    refundId: string,
    refundReference: string,
  ) {
    return this.prisma.runInTransaction(async (tx) => {
      const refund = await tx.paymentRefund.findUnique({
        where: { id: refundId },
        include: { payment: true },
      });
      if (!refund) throw new NotFoundException('Refund not found');
      if (!OPEN_REFUND_STATUSES.includes(refund.status)) {
        throw new ConflictException('This refund is already completed');
      }
      const { payment } = refund;
      const refunded = new Decimal(payment.refundedAmount.toString()).plus(
        refund.amount.toString(),
      );
      if (refunded.gt(payment.amount.toString())) {
        throw new BadRequestException({
          message: 'This payment has already been refunded in full',
          errorCode: 'REFUND_EXCEEDS_PAID_AMOUNT',
        });
      }

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          refundedAmount: new Prisma.Decimal(refunded.toFixed(2)),
          status: refunded.eq(payment.amount.toString())
            ? PaymentStatusType.REFUNDED
            : PaymentStatusType.PARTIALLY_REFUNDED,
        },
      });
      if (refund.suborderId) {
        await tx.vendorSuborder.updateMany({
          where: { id: refund.suborderId },
          data: { status: SuborderStatusType.REFUNDED },
        });
      }
      await tx.auditRecord.create({
        data: {
          service: 'finance-service',
          actorId: admin.userId,
          actorRole: admin.role,
          action: 'PAYMENT_REFUND_COMPLETED_MANUALLY',
          entityType: 'PaymentRefund',
          entityId: refund.id,
          afterJson: { amount: refund.amount.toString(), refundReference },
        },
      });
      return tx.paymentRefund.update({
        where: { id: refund.id },
        data: {
          status: PaymentStatusType.REFUNDED,
          providerRef: refundReference,
          approvedBy: admin.userId,
          approvedByRole: admin.role,
          processedAt: new Date(),
        },
      });
    });
  }

  async listCommissions() {
    return this.prisma.commissionConfig.findMany({
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
      take: 60,
    });
  }

  async upsertRefundApprovalRule(
    admin: RequestUserContext,
    body: {
      name: string;
      minAmount: number;
      maxAmount: number;
      requiredRole: string;
      autoApprove?: boolean;
    },
  ) {
    return this.prisma.refundApprovalRule.create({
      data: {
        name: body.name.trim(),
        minAmount: new Prisma.Decimal(body.minAmount),
        maxAmount: new Prisma.Decimal(body.maxAmount),
        requiredRole: body.requiredRole,
        autoApprove: Boolean(body.autoApprove),
        isActive: true,
        updatedBy: admin.userId,
      },
    });
  }

  async getDoubleEntryOverview() {
    const [accounts, transactions, reconciliations, charges, settlements, batches, refundRules] =
      await Promise.all([
        this.prisma.financialAccount.findMany({ orderBy: { accountCode: 'asc' } }),
        this.prisma.ledgerTransaction.findMany({
          include: {
            entries: { include: { account: { select: { accountCode: true, accountName: true } } } },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        this.prisma.paymentReconciliationRecord.findMany({
          orderBy: { createdAt: 'desc' },
          take: 40,
        }),
        this.prisma.marketplaceChargeConfig.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
        this.prisma.vendorSettlement.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
        this.prisma.payoutBatch.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
        this.prisma.refundApprovalRule.findMany({ orderBy: { minAmount: 'asc' } }),
      ]);
    return { accounts, transactions, reconciliations, charges, settlements, batches, refundRules };
  }
}
