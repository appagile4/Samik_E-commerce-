import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeliveryDepositTxType,
  LedgerDirection,
  Prisma,
  SecurityDepositStatusType,
} from '@prisma/client';
import axios from 'axios';
import { randomUUID } from 'crypto';
import Decimal from 'decimal.js';
import { CryptoSecurityUtil } from '@app/authentication';
import { PaymentMethod, Permission, RequestUserContext, UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import {
  AdminRecordDepositDeductionDto,
  InitiateDepositPaymentDto,
  RaiseDepositDisputeDto,
  RequestDepositRefundDto,
  ReviewDepositRefundDto,
  UpsertSecurityDepositConfigDto,
  VerifyDepositPaymentDto,
} from './dto/security-deposit.dto';
import { PaymentAdapterRegistry } from './payment-adapters.service';

@Injectable()
export class SecurityDepositService {
  private readonly logger = new Logger(SecurityDepositService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitmqService,
    private readonly paymentAdapters: PaymentAdapterRegistry,
    private readonly configService: ConfigService,
  ) {}

  async listConfigs() {
    return this.prisma.deliverySecurityDepositConfig.findMany({
      orderBy: { vehicleType: 'asc' },
    });
  }

  async upsertConfig(admin: RequestUserContext, dto: UpsertSecurityDepositConfigDto) {
    const vehicleType = dto.vehicleType.trim().toUpperCase();
    const requiredAmount = dto.isDepositRequired ? Number(dto.requiredAmount || 0) : 0;
    const saved = await this.prisma.deliverySecurityDepositConfig.upsert({
      where: { vehicleType },
      create: {
        vehicleType,
        requiredAmount: new Prisma.Decimal(requiredAmount.toFixed(2)),
        isDepositRequired: dto.isDepositRequired,
        allowPartialPayment: Boolean(dto.allowPartialPayment),
        minPartialAmount: new Prisma.Decimal(Number(dto.minPartialAmount || 0).toFixed(2)),
        dueDaysAfterApproval: dto.dueDaysAfterApproval ?? 7,
        refundEligibilityNote: dto.refundEligibilityNote?.trim() || null,
        isActive: dto.isActive ?? true,
        updatedBy: admin.userId,
      },
      update: {
        requiredAmount: new Prisma.Decimal(requiredAmount.toFixed(2)),
        isDepositRequired: dto.isDepositRequired,
        allowPartialPayment: Boolean(dto.allowPartialPayment),
        minPartialAmount: new Prisma.Decimal(Number(dto.minPartialAmount || 0).toFixed(2)),
        dueDaysAfterApproval: dto.dueDaysAfterApproval ?? 7,
        refundEligibilityNote: dto.refundEligibilityNote?.trim() || null,
        isActive: dto.isActive ?? true,
        updatedBy: admin.userId,
      },
    });
    return saved;
  }

  async syncPartnerDepositAccount(params: {
    partnerId: string;
    vehicleType: string;
    notifyIfDue?: boolean;
  }) {
    const normalizedVehicle = (params.vehicleType || 'MOTORCYCLE').trim().toUpperCase();
    const config = await this.prisma.deliverySecurityDepositConfig.findUnique({
      where: { vehicleType: normalizedVehicle },
    });

    const isRequired = Boolean(config && config.isActive && config.isDepositRequired && Number(config.requiredAmount) > 0);
    const requiredAmt = isRequired && config ? new Decimal(config.requiredAmount.toString()) : new Decimal(0);
    const dueDays = config?.dueDaysAfterApproval ?? 7;

    const existing = await this.prisma.deliverySecurityDepositAccount.findUnique({
      where: { partnerId: params.partnerId },
    });

    if (!existing) {
      const dueDate = isRequired ? new Date(Date.now() + dueDays * 24 * 60 * 60 * 1000) : null;
      const status = isRequired
        ? SecurityDepositStatusType.PENDING
        : SecurityDepositStatusType.NOT_REQUIRED;
      const created = await this.prisma.deliverySecurityDepositAccount.create({
        data: {
          partnerId: params.partnerId,
          vehicleType: normalizedVehicle,
          requiredAmount: new Prisma.Decimal(requiredAmt.toFixed(2)),
          status,
          dueDate,
        },
      });
      if (isRequired && params.notifyIfDue) {
        await this.rabbitmq
          .publish(
            DomainEventName.DELIVERY_SECURITY_DEPOSIT_DUE,
            {
              partnerId: params.partnerId,
              vehicleType: normalizedVehicle,
              requiredAmount: requiredAmt.toFixed(2),
              dueDate: dueDate?.toISOString() ?? null,
            },
            { producer: 'finance-service' },
          )
          .catch(() => undefined);
      }
      return { account: created, config };
    }

    const paid = new Decimal(existing.paidAmount.toString());
    let nextStatus = existing.status;
    if (
      existing.status !== SecurityDepositStatusType.REFUND_PENDING &&
      existing.status !== SecurityDepositStatusType.REFUNDED &&
      existing.status !== SecurityDepositStatusType.PARTIALLY_REFUNDED &&
      existing.status !== SecurityDepositStatusType.UNDER_DISPUTE
    ) {
      if (!isRequired || requiredAmt.lte(0)) {
        nextStatus = paid.gt(0)
          ? SecurityDepositStatusType.PAID
          : SecurityDepositStatusType.NOT_REQUIRED;
      } else if (paid.gte(requiredAmt)) {
        nextStatus = SecurityDepositStatusType.PAID;
      } else if (paid.gt(0)) {
        nextStatus = SecurityDepositStatusType.PARTIALLY_PAID;
      } else {
        nextStatus = SecurityDepositStatusType.PENDING;
      }
    }

    const updated = await this.prisma.deliverySecurityDepositAccount.update({
      where: { partnerId: params.partnerId },
      data: {
        vehicleType: normalizedVehicle,
        requiredAmount: new Prisma.Decimal(requiredAmt.toFixed(2)),
        status: nextStatus,
        dueDate:
          existing.dueDate ??
          (isRequired ? new Date(Date.now() + dueDays * 24 * 60 * 60 * 1000) : null),
      },
    });
    return { account: updated, config };
  }

  async getPartnerDepositSummary(partnerId: string, vehicleType?: string) {
    const resolvedVehicle =
      vehicleType ||
      (await this.lookupPartnerVehicleType(partnerId)) ||
      'MOTORCYCLE';
    const { account, config } = await this.syncPartnerDepositAccount({
      partnerId,
      vehicleType: resolvedVehicle,
    });

    const [ledgerEntries, refundRequests, eligibility] = await Promise.all([
      this.prisma.deliverySecurityDepositLedger.findMany({
        where: { accountId: account.id },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.prisma.deliveryDepositRefundRequest.findMany({
        where: { accountId: account.id },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.computeRefundEligibility(partnerId, account),
    ]);

    const required = new Decimal(account.requiredAmount.toString());
    const paid = new Decimal(account.paidAmount.toString());
    const deducted = new Decimal(account.deductedAmount.toString());
    const refunded = new Decimal(account.refundedAmount.toString());
    const pendingAmount = Decimal.max(new Decimal(0), required.minus(paid));
    const currentHeldBalance = Decimal.max(new Decimal(0), paid.minus(deducted).minus(refunded));

    const isBlockingActiveDuty =
      account.status === SecurityDepositStatusType.PENDING ||
      account.status === SecurityDepositStatusType.PARTIALLY_PAID ||
      account.status === SecurityDepositStatusType.REFUND_PENDING ||
      account.status === SecurityDepositStatusType.REFUNDED;

    return {
      account,
      config,
      requiredAmount: required.toFixed(2),
      paidAmount: paid.toFixed(2),
      pendingAmount: pendingAmount.toFixed(2),
      deductedAmount: deducted.toFixed(2),
      refundedAmount: refunded.toFixed(2),
      currentHeldBalance: currentHeldBalance.toFixed(2),
      status: account.status,
      dueDate: account.dueDate,
      refundEligible: eligibility.eligible && currentHeldBalance.gt(0),
      eligibilityDetails: eligibility,
      isBlockingActiveDuty,
      bannerAlert:
        account.status === SecurityDepositStatusType.PENDING ||
        account.status === SecurityDepositStatusType.PARTIALLY_PAID
          ? 'Your security deposit is pending. Please complete the payment to activate your delivery account.'
          : null,
      ledgerEntries,
      refundRequests,
    };
  }

  async getPartnerDepositLedger(partnerId: string, page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const [items, total] = await Promise.all([
      this.prisma.deliverySecurityDepositLedger.findMany({
        where: { partnerId },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.deliverySecurityDepositLedger.count({ where: { partnerId } }),
    ]);
    return {
      items,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  async initiateDepositPayment(
    user: RequestUserContext,
    dto: InitiateDepositPaymentDto,
  ) {
    if (dto.provider === PaymentMethod.COD) {
      throw new BadRequestException('Cash on delivery cannot be used for security deposit payment');
    }
    const partnerId = user.deliveryPartnerId || user.userId;
    const summary = await this.getPartnerDepositSummary(partnerId);
    const pending = new Decimal(summary.pendingAmount);
    if (pending.lte(0)) {
      throw new BadRequestException({
        message: 'Security deposit is already fully paid or not required',
        errorCode: 'DEPOSIT_ALREADY_SETTLED',
      });
    }

    const allowPartial = Boolean(summary.config?.allowPartialPayment);
    const minPartial = new Decimal(summary.config?.minPartialAmount?.toString() || '0');
    const requested = dto.amount ? new Decimal(dto.amount) : pending;

    if (requested.lte(0) || requested.gt(pending)) {
      throw new BadRequestException({
        message: `Deposit payment must be between NPR 1 and ${pending.toFixed(2)}`,
        errorCode: 'INVALID_DEPOSIT_AMOUNT',
      });
    }
    if (!allowPartial && requested.lt(pending)) {
      throw new BadRequestException({
        message: `Full remaining security deposit (NPR ${pending.toFixed(2)}) is required`,
        errorCode: 'PARTIAL_DEPOSIT_NOT_ALLOWED',
      });
    }
    if (allowPartial && requested.lt(pending) && minPartial.gt(0) && requested.lt(minPartial)) {
      throw new BadRequestException({
        message: `Minimum partial security deposit instalment is NPR ${minPartial.toFixed(2)}`,
        errorCode: 'BELOW_MIN_INSTALMENT',
      });
    }

    const paymentRef = `DEP-${randomUUID().replace(/-/g, '').slice(0, 14).toUpperCase()}`;
    const idempKey = dto.idempotencyKey?.trim() || `dep-init:${paymentRef}`;

    const adapter = this.paymentAdapters.getAdapter(dto.provider);
    const initResult = await adapter.initiate({
      paymentId: paymentRef,
      orderNumber: `SECDEP-${partnerId.slice(-6).toUpperCase()}`,
      amount: requested.toFixed(2),
      currency: summary.account.currency || 'NPR',
      preferredMethodLabel: 'Security Deposit',
    });

    await this.prisma.deliverySecurityDepositLedger.create({
      data: {
        accountId: summary.account.id,
        partnerId,
        direction: LedgerDirection.CREDIT,
        txType: DeliveryDepositTxType.PAYMENT_INITIATED,
        amount: new Prisma.Decimal(requested.toFixed(2)),
        balanceAfter: new Prisma.Decimal(summary.currentHeldBalance),
        paymentMethod: dto.provider,
        gatewayName: String(initResult.provider),
        gatewayTxRef: initResult.providerRef || paymentRef,
        gatewayStatus: 'INITIATED',
        reason: `Security deposit payment initiated via ${dto.provider}`,
        actorId: user.userId,
        idempotencyKey: idempKey,
        metadataJson: {
          requestedAmount: requested.toFixed(2),
          vehicleType: summary.account.vehicleType,
        } as Prisma.InputJsonValue,
      },
    });

    return {
      paymentRef: initResult.providerRef || paymentRef,
      amount: requested.toFixed(2),
      currency: summary.account.currency || 'NPR',
      provider: initResult.provider,
      redirectUrl: initResult.redirectUrl,
      formFields: initResult.formFields,
      checkoutOptions: initResult.checkoutOptions,
    };
  }

  async verifyDepositPayment(user: RequestUserContext, dto: VerifyDepositPaymentDto) {
    const partnerId = user.deliveryPartnerId || user.userId;
    const initEntry = await this.prisma.deliverySecurityDepositLedger.findFirst({
      where: {
        partnerId,
        gatewayTxRef: dto.paymentRef,
        txType: DeliveryDepositTxType.PAYMENT_INITIATED,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!initEntry) {
      throw new NotFoundException('Initiated security deposit transaction not found');
    }

    const alreadyVerified = await this.prisma.deliverySecurityDepositLedger.findFirst({
      where: {
        partnerId,
        gatewayTxRef: dto.paymentRef,
        txType: DeliveryDepositTxType.PAYMENT_VERIFIED,
      },
    });
    if (alreadyVerified) {
      return {
        verified: true,
        alreadyProcessed: true,
        summary: await this.getPartnerDepositSummary(partnerId),
      };
    }

    const adapter = this.paymentAdapters.getAdapter(dto.provider);
    const amountStr = Number(initEntry.amount).toFixed(2);
    const result = await adapter.verify(dto.paymentRef, amountStr, dto.payload);

    if (!result.verified) {
      await this.prisma.deliverySecurityDepositLedger.create({
        data: {
          accountId: initEntry.accountId,
          partnerId,
          direction: LedgerDirection.CREDIT,
          txType: DeliveryDepositTxType.PAYMENT_FAILED,
          amount: initEntry.amount,
          balanceAfter: initEntry.balanceAfter,
          paymentMethod: dto.provider,
          gatewayName: String(adapter.provider),
          gatewayTxRef: dto.paymentRef,
          gatewayStatus: 'FAILED',
          reason: `Security deposit gateway verification failed via ${dto.provider}`,
          actorId: user.userId,
          idempotencyKey: `dep-fail:${dto.paymentRef}:${randomUUID().slice(0, 8)}`,
          metadataJson: result.rawResponse as Prisma.InputJsonValue,
        },
      });
      await this.rabbitmq
        .publish(
          DomainEventName.DELIVERY_SECURITY_DEPOSIT_FAILED,
          { partnerId, paymentRef: dto.paymentRef, amount: amountStr },
          { producer: 'finance-service' },
        )
        .catch(() => undefined);

      throw new BadRequestException({
        message: 'Security deposit payment could not be verified by the gateway',
        errorCode: 'DEPOSIT_PAYMENT_VERIFICATION_FAILED',
      });
    }

    return this.applyVerifiedDepositCredit(
      initEntry.accountId,
      partnerId,
      dto.paymentRef,
      String(dto.provider),
      new Decimal(initEntry.amount.toString()),
      result.rawResponse,
      user.userId,
    );
  }

  async handleDepositWebhook(
    provider: PaymentMethod,
    payload: Record<string, unknown>,
    signatureHeader?: string,
  ) {
    const adapter = this.paymentAdapters.getAdapter(provider);
    if (!adapter.verifyWebhookSignature(payload, signatureHeader)) {
      throw new ForbiddenException('Invalid security deposit webhook signature');
    }
    const paymentRef = String(
      payload.transaction_uuid || payload.pidx || payload.PRN || payload.paymentRef || '',
    );
    if (!paymentRef) throw new BadRequestException('Missing gateway payment reference');

    const initEntry = await this.prisma.deliverySecurityDepositLedger.findFirst({
      where: {
        gatewayTxRef: paymentRef,
        txType: DeliveryDepositTxType.PAYMENT_INITIATED,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!initEntry) {
      return { ignored: true, reason: 'No matching security deposit initiation record' };
    }

    return this.applyVerifiedDepositCredit(
      initEntry.accountId,
      initEntry.partnerId,
      paymentRef,
      String(provider),
      new Decimal(initEntry.amount.toString()),
      payload,
      'webhook',
    );
  }

  private async applyVerifiedDepositCredit(
    accountId: string,
    partnerId: string,
    paymentRef: string,
    provider: string,
    paidAmt: Decimal,
    rawResponse: Record<string, unknown>,
    actorId: string,
  ) {
    const idempKey = `dep-verified:${paymentRef}`;
    const updated = await this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.deliverySecurityDepositLedger.findUnique({
        where: { idempotencyKey: idempKey },
      });
      if (existing) {
        return tx.deliverySecurityDepositAccount.findUniqueOrThrow({ where: { id: accountId } });
      }
      const account = await tx.deliverySecurityDepositAccount.findUniqueOrThrow({
        where: { id: accountId },
      });
      const nextPaid = new Decimal(account.paidAmount.toString()).plus(paidAmt);
      const req = new Decimal(account.requiredAmount.toString());
      const nextStatus =
        req.lte(0) || nextPaid.gte(req)
          ? SecurityDepositStatusType.PAID
          : SecurityDepositStatusType.PARTIALLY_PAID;
      const heldBalance = Decimal.max(
        new Decimal(0),
        nextPaid
          .minus(account.deductedAmount.toString())
          .minus(account.refundedAmount.toString()),
      );

      const savedAcc = await tx.deliverySecurityDepositAccount.update({
        where: { id: accountId },
        data: {
          paidAmount: new Prisma.Decimal(nextPaid.toFixed(2)),
          status: nextStatus,
          lastPaymentRef: paymentRef,
          refundEligible: nextStatus === SecurityDepositStatusType.PAID,
          version: { increment: 1 },
        },
      });

      await tx.deliverySecurityDepositLedger.create({
        data: {
          accountId,
          partnerId,
          direction: LedgerDirection.CREDIT,
          txType: DeliveryDepositTxType.PAYMENT_VERIFIED,
          amount: new Prisma.Decimal(paidAmt.toFixed(2)),
          balanceAfter: new Prisma.Decimal(heldBalance.toFixed(2)),
          paymentMethod: provider,
          gatewayName: provider,
          gatewayTxRef: paymentRef,
          gatewayStatus: 'VERIFIED',
          reason: `Security deposit payment verified (${provider})`,
          actorId,
          idempotencyKey: idempKey,
          metadataJson: rawResponse as Prisma.InputJsonValue,
        },
      });
      return savedAcc;
    });

    await this.notifyLogisticsDepositState(partnerId, updated.status);
    await this.rabbitmq
      .publish(
        DomainEventName.DELIVERY_SECURITY_DEPOSIT_PAID,
        {
          partnerId,
          paymentRef,
          paidAmount: paidAmt.toFixed(2),
          status: updated.status,
        },
        { producer: 'finance-service' },
      )
      .catch(() => undefined);

    return {
      verified: true,
      account: updated,
      summary: await this.getPartnerDepositSummary(partnerId),
    };
  }

  async requestRefund(user: RequestUserContext, dto: RequestDepositRefundDto) {
    const partnerId = user.deliveryPartnerId || user.userId;
    const summary = await this.getPartnerDepositSummary(partnerId);
    const held = new Decimal(summary.currentHeldBalance);
    if (held.lte(0)) {
      throw new BadRequestException('No refundable security deposit balance is held');
    }

    const activeReq = await this.prisma.deliveryDepositRefundRequest.findFirst({
      where: { partnerId, status: { in: ['PENDING_REVIEW', 'APPROVED', 'INITIATED'] } },
    });
    if (activeReq) {
      throw new ConflictException('A security deposit refund request is already in progress');
    }

    const eligibility = await this.computeRefundEligibility(partnerId, summary.account);
    if (!eligibility.eligible) {
      throw new BadRequestException({
        message: `Deposit refund blocked: ${eligibility.blockers.join('; ')}`,
        errorCode: 'DEPOSIT_REFUND_INELIGIBLE',
        blockers: eligibility.blockers,
      });
    }

    const created = await this.prisma.runInTransaction(async (tx) => {
      await tx.deliverySecurityDepositAccount.update({
        where: { id: summary.account.id },
        data: {
          status: SecurityDepositStatusType.REFUND_PENDING,
          refundReason: dto.reason?.trim() || 'Partner deposit refund request',
          version: { increment: 1 },
        },
      });
      await tx.deliverySecurityDepositLedger.create({
        data: {
          accountId: summary.account.id,
          partnerId,
          direction: LedgerDirection.DEBIT,
          txType: DeliveryDepositTxType.REFUND_REQUESTED,
          amount: new Prisma.Decimal(held.toFixed(2)),
          balanceAfter: new Prisma.Decimal(held.toFixed(2)),
          reason: dto.reason?.trim() || 'Partner requested refundable security deposit clearance',
          actorId: user.userId,
          idempotencyKey: `dep-ref-req:${partnerId}:${Date.now()}`,
        },
      });
      return tx.deliveryDepositRefundRequest.create({
        data: {
          accountId: summary.account.id,
          partnerId,
          requestedAmount: new Prisma.Decimal(held.toFixed(2)),
          eligibilityCheckJson: eligibility as unknown as Prisma.InputJsonValue,
          status: 'PENDING_REVIEW',
          partnerReason: dto.reason?.trim() || null,
        },
      });
    });

    await this.notifyLogisticsDepositState(partnerId, SecurityDepositStatusType.REFUND_PENDING);
    await this.rabbitmq
      .publish(
        DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_REQUESTED,
        {
          partnerId,
          refundRequestId: created.id,
          requestedAmount: held.toFixed(2),
          deactivateAccount: Boolean(dto.deactivateAccount),
        },
        { producer: 'finance-service' },
      )
      .catch(() => undefined);

    return created;
  }

  async reviewRefundRequest(
    admin: RequestUserContext,
    requestId: string,
    dto: ReviewDepositRefundDto,
  ) {
    const reqRecord = await this.prisma.deliveryDepositRefundRequest.findUnique({
      where: { id: requestId },
      include: { account: true },
    });
    if (!reqRecord) throw new NotFoundException('Deposit refund request not found');
    if (reqRecord.status === 'REFUNDED' || reqRecord.status === 'REJECTED') {
      throw new ConflictException(`Refund request already closed as ${reqRecord.status}`);
    }

    const reqAmt = new Decimal(reqRecord.requestedAmount.toString());
    const deductionAmt = new Decimal(Number(dto.deductionAmount || 0));
    if (deductionAmt.gt(0)) {
      if (!dto.deductionReason?.trim() || !dto.deductionPolicyBasis?.trim() || !dto.deductionEvidenceUrl?.trim()) {
        throw new BadRequestException(
          'Documented reason, policy basis, and supporting evidence URL are mandatory for any deduction',
        );
      }
      if (deductionAmt.gt(reqAmt)) {
        throw new BadRequestException('Deduction cannot exceed held deposit amount');
      }
    }

    const approvedRefund = Decimal.max(new Decimal(0), reqAmt.minus(deductionAmt));
    const payoutRef = dto.refundReference?.trim() || `DEPREF-${randomUUID().slice(0, 8).toUpperCase()}`;

    const result = await this.prisma.runInTransaction(async (tx) => {
      if (dto.decision === 'REJECTED') {
        await tx.deliverySecurityDepositAccount.update({
          where: { id: reqRecord.accountId },
          data: {
            status: SecurityDepositStatusType.PAID,
            version: { increment: 1 },
          },
        });
        return tx.deliveryDepositRefundRequest.update({
          where: { id: requestId },
          data: {
            status: 'REJECTED',
            adminNotes: dto.adminNotes?.trim() || 'Refund request rejected',
            reviewedBy: admin.userId,
            reviewedAt: new Date(),
          },
        });
      }

      if (deductionAmt.gt(0)) {
        await tx.deliverySecurityDepositLedger.create({
          data: {
            accountId: reqRecord.accountId,
            partnerId: reqRecord.partnerId,
            direction: LedgerDirection.DEBIT,
            txType: DeliveryDepositTxType.DEDUCTION,
            amount: new Prisma.Decimal(deductionAmt.toFixed(2)),
            balanceAfter: new Prisma.Decimal(approvedRefund.toFixed(2)),
            policyBasis: dto.deductionPolicyBasis!.trim(),
            evidenceUrl: dto.deductionEvidenceUrl!.trim(),
            reason: dto.deductionReason!.trim(),
            actorId: admin.userId,
            idempotencyKey: `dep-ded:${requestId}`,
          },
        });
      }

      const nextDeducted = new Decimal(reqRecord.account.deductedAmount.toString()).plus(deductionAmt);
      const isComplete = dto.decision === 'REFUNDED';
      const nextRefunded = isComplete
        ? new Decimal(reqRecord.account.refundedAmount.toString()).plus(approvedRefund)
        : new Decimal(reqRecord.account.refundedAmount.toString());

      const nextStatus = !isComplete
        ? SecurityDepositStatusType.REFUND_PENDING
        : deductionAmt.gt(0)
          ? SecurityDepositStatusType.PARTIALLY_REFUNDED
          : SecurityDepositStatusType.REFUNDED;

      await tx.deliverySecurityDepositAccount.update({
        where: { id: reqRecord.accountId },
        data: {
          deductedAmount: new Prisma.Decimal(nextDeducted.toFixed(2)),
          refundedAmount: new Prisma.Decimal(nextRefunded.toFixed(2)),
          status: nextStatus,
          version: { increment: 1 },
        },
      });

      await tx.deliverySecurityDepositLedger.create({
        data: {
          accountId: reqRecord.accountId,
          partnerId: reqRecord.partnerId,
          direction: LedgerDirection.DEBIT,
          txType: isComplete
            ? DeliveryDepositTxType.REFUND_COMPLETED
            : DeliveryDepositTxType.REFUND_APPROVED,
          amount: new Prisma.Decimal(approvedRefund.toFixed(2)),
          balanceAfter: new Prisma.Decimal(isComplete ? '0.00' : approvedRefund.toFixed(2)),
          gatewayTxRef: payoutRef,
          gatewayStatus: isComplete ? 'REFUNDED' : 'APPROVED',
          reason:
            dto.adminNotes?.trim() ||
            `Security deposit refund ${isComplete ? 'completed' : 'approved'} (${payoutRef})`,
          actorId: admin.userId,
          idempotencyKey: `dep-ref-done:${requestId}:${dto.decision}`,
        },
      });

      return tx.deliveryDepositRefundRequest.update({
        where: { id: requestId },
        data: {
          approvedAmount: new Prisma.Decimal(approvedRefund.toFixed(2)),
          deductionAmount: new Prisma.Decimal(deductionAmt.toFixed(2)),
          deductionReason: dto.deductionReason?.trim() || null,
          deductionPolicyBasis: dto.deductionPolicyBasis?.trim() || null,
          deductionEvidenceUrl: dto.deductionEvidenceUrl?.trim() || null,
          adminNotes: dto.adminNotes?.trim() || null,
          reviewedBy: admin.userId,
          refundReference: payoutRef,
          reviewedAt: new Date(),
          refundedAt: isComplete ? new Date() : null,
          status: isComplete ? 'REFUNDED' : 'APPROVED',
        },
      });
    });

    await this.notifyLogisticsDepositState(
      reqRecord.partnerId,
      dto.decision === 'REJECTED'
        ? 'PAID'
        : dto.decision === 'REFUNDED'
          ? deductionAmt.gt(0)
            ? 'PARTIALLY_REFUNDED'
            : 'REFUNDED'
          : 'REFUND_PENDING',
    );
    await this.rabbitmq
      .publish(
        DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUNDED,
        {
          partnerId: reqRecord.partnerId,
          refundRequestId: requestId,
          decision: dto.decision,
          approvedAmount: approvedRefund.toFixed(2),
          deductionAmount: deductionAmt.toFixed(2),
          refundReference: payoutRef,
        },
        { producer: 'finance-service' },
      )
      .catch(() => undefined);

    return result;
  }

  async raiseDispute(user: RequestUserContext, dto: RaiseDepositDisputeDto) {
    const partnerId = user.deliveryPartnerId || user.userId;
    const summary = await this.getPartnerDepositSummary(partnerId);
    const updated = await this.prisma.runInTransaction(async (tx) => {
      if (dto.refundRequestId) {
        await tx.deliveryDepositRefundRequest.updateMany({
          where: { id: dto.refundRequestId, partnerId },
          data: { status: 'DISPUTED' },
        });
      }
      await tx.deliverySecurityDepositLedger.create({
        data: {
          accountId: summary.account.id,
          partnerId,
          direction: LedgerDirection.CREDIT,
          txType: DeliveryDepositTxType.DISPUTE_OPENED,
          amount: new Prisma.Decimal('0.00'),
          balanceAfter: new Prisma.Decimal(summary.currentHeldBalance),
          reason: dto.reason.trim(),
          actorId: user.userId,
          idempotencyKey: `dep-dispute:${partnerId}:${Date.now()}`,
        },
      });
      return tx.deliverySecurityDepositAccount.update({
        where: { id: summary.account.id },
        data: {
          status: SecurityDepositStatusType.UNDER_DISPUTE,
          disputeReason: dto.reason.trim(),
          disputeStatus: 'OPEN',
          version: { increment: 1 },
        },
      });
    });

    await this.rabbitmq
      .publish(
        DomainEventName.DELIVERY_SECURITY_DEPOSIT_DISPUTED,
        { partnerId, reason: dto.reason.trim() },
        { producer: 'finance-service' },
      )
      .catch(() => undefined);

    return updated;
  }

  async recordAdminDeduction(
    admin: RequestUserContext,
    partnerId: string,
    dto: AdminRecordDepositDeductionDto,
  ) {
    const summary = await this.getPartnerDepositSummary(partnerId);
    const held = new Decimal(summary.currentHeldBalance);
    const amt = new Decimal(dto.amount);
    if (amt.gt(held)) {
      throw new BadRequestException('Deduction exceeds held deposit balance');
    }
    const nextBalance = held.minus(amt);
    return this.prisma.runInTransaction(async (tx) => {
      const acc = await tx.deliverySecurityDepositAccount.update({
        where: { id: summary.account.id },
        data: {
          deductedAmount: new Prisma.Decimal(
            new Decimal(summary.account.deductedAmount.toString()).plus(amt).toFixed(2),
          ),
          version: { increment: 1 },
        },
      });
      await tx.deliverySecurityDepositLedger.create({
        data: {
          accountId: acc.id,
          partnerId,
          direction: LedgerDirection.DEBIT,
          txType: DeliveryDepositTxType.DEDUCTION,
          amount: new Prisma.Decimal(amt.toFixed(2)),
          balanceAfter: new Prisma.Decimal(nextBalance.toFixed(2)),
          policyBasis: dto.policyBasis.trim(),
          evidenceUrl: dto.evidenceUrl.trim(),
          reason: dto.reason.trim(),
          actorId: admin.userId,
          idempotencyKey: `dep-admin-ded:${partnerId}:${Date.now()}`,
        },
      });
      return acc;
    });
  }

  async listAdminAccounts(status?: string, page = 1, limit = 30) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const where: Prisma.DeliverySecurityDepositAccountWhereInput =
      status && status !== 'ALL'
        ? { status: status as SecurityDepositStatusType }
        : {};
    const [items, total] = await Promise.all([
      this.prisma.deliverySecurityDepositAccount.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.deliverySecurityDepositAccount.count({ where }),
    ]);
    return {
      items,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  async listAdminRefundRequests(status?: string, page = 1, limit = 30) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(1, limit));
    const where: Prisma.DeliveryDepositRefundRequestWhereInput =
      status && status !== 'ALL' ? { status } : {};
    const [items, total] = await Promise.all([
      this.prisma.deliveryDepositRefundRequest.findMany({
        where,
        include: { account: true },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.deliveryDepositRefundRequest.count({ where }),
    ]);
    return {
      items,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  private async computeRefundEligibility(
    partnerId: string,
    account: { id: string; status: SecurityDepositStatusType; paidAmount: Prisma.Decimal },
  ) {
    const [unresolvedCodCount, pendingDeliveriesCount] = await Promise.all([
      this.prisma.codReconciliation.count({
        where: {
          partnerId,
          status: { in: ['PENDING', 'COLLECTED', 'DISPUTED'] },
        },
      }),
      this.lookupPendingDeliveriesCount(partnerId),
    ]);

    const blockers: string[] = [];
    if (unresolvedCodCount > 0) {
      blockers.push(`${unresolvedCodCount} unresolved COD balance(s) must be deposited and verified`);
    }
    if (pendingDeliveriesCount > 0) {
      blockers.push(`${pendingDeliveriesCount} active delivery assignment(s) must be completed or handed over`);
    }
    if (account.status === SecurityDepositStatusType.UNDER_DISPUTE) {
      blockers.push('An open security deposit dispute must be resolved first');
    }

    return {
      eligible: blockers.length === 0,
      unresolvedCodCount,
      pendingDeliveriesCount,
      blockers,
    };
  }

  private async lookupPendingDeliveriesCount(partnerId: string): Promise<number> {
    try {
      const headers = this.buildInternalHeaders();
      const logisticsUrl = this.configService.get<string>(
        'LOGISTICS_SERVICE_URL',
        'http://localhost:3009',
      );
      const res = await axios.get<{ data?: { pendingDeliveriesCount?: number } }>(
        `${logisticsUrl}/deliveries/internal/partner-check/${encodeURIComponent(partnerId)}`,
        { headers, timeout: 3000 },
      );
      return Number(res.data?.data?.pendingDeliveriesCount ?? 0);
    } catch {
      return 0;
    }
  }

  private async lookupPartnerVehicleType(partnerId: string): Promise<string | null> {
    try {
      const headers = this.buildInternalHeaders();
      const logisticsUrl = this.configService.get<string>(
        'LOGISTICS_SERVICE_URL',
        'http://localhost:3009',
      );
      const res = await axios.get<{ data?: { vehicleType?: string } }>(
        `${logisticsUrl}/deliveries/internal/partner-check/${encodeURIComponent(partnerId)}`,
        { headers, timeout: 2500 },
      );
      return res.data?.data?.vehicleType || null;
    } catch {
      return null;
    }
  }

  private async notifyLogisticsDepositState(partnerId: string, status: string) {
    try {
      const headers = this.buildInternalHeaders();
      const logisticsUrl = this.configService.get<string>(
        'LOGISTICS_SERVICE_URL',
        'http://localhost:3009',
      );
      await axios.post(
        `${logisticsUrl}/deliveries/internal/partner-deposit-sync`,
        { partnerId, depositStatus: status },
        { headers, timeout: 3000 },
      );
    } catch (err) {
      this.logger.warn(`Logistics deposit status sync deferred: ${(err as Error).message}`);
    }
  }

  private buildInternalHeaders(): Record<string, string> {
    const internalSecret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
    const ctx: RequestUserContext = {
      userId: 'finance-service-deposit',
      email: 'finance@shopixo.internal',
      role: UserRole.SUPER_ADMIN,
      permissions: Object.values(Permission),
    };
    const encoded = Buffer.from(JSON.stringify(ctx), 'utf8').toString('base64');
    return {
      'x-internal-user-context': encoded,
      'x-internal-signature': CryptoSecurityUtil.hmacHash(encoded, internalSecret),
    };
  }
}
