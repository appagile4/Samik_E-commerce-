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
import {
  DeliveryDepositRefundStatus,
  PaymentMethod,
  Permission,
  RequestUserContext,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import {
  AdminRecordDepositDeductionDto,
  InitiateDepositPaymentDto,
  InitiateDepositRefundDto,
  ProcessRejectionDepositDto,
  RaiseDepositDisputeDto,
  RecordManualDepositRefundDto,
  RequestDepositRefundDto,
  RetryDepositRefundDto,
  ReviewDepositRefundDto,
  UpsertSecurityDepositConfigDto,
  VerifyDepositPaymentDto,
  VerifyDepositRefundDto,
} from './dto/security-deposit.dto';
import { PaymentAdapterRegistry } from './payment-adapters.service';

const TERMINAL_COMPLETED_REFUND_STATUSES = [
  DeliveryDepositRefundStatus.REFUND_COMPLETED,
  'REFUNDED',
];

const ACTIVE_IN_FLIGHT_REFUND_STATUSES = [
  DeliveryDepositRefundStatus.REFUND_PENDING,
  DeliveryDepositRefundStatus.REFUND_PROCESSING,
  DeliveryDepositRefundStatus.MANUAL_REFUND_REQUIRED,
  'PENDING_REVIEW',
  'APPROVED',
  'INITIATED',
];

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
        await this.publishOrFallbackEvent(DomainEventName.DELIVERY_SECURITY_DEPOSIT_DUE, {
          partnerId: params.partnerId,
          vehicleType: normalizedVehicle,
          requiredAmount: requiredAmt.toFixed(2),
          dueDate: dueDate?.toISOString() ?? null,
        });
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
    const partnerInfo = await this.lookupPartnerInfo(partnerId);
    const effectivePartnerId = partnerInfo?.partnerId || partnerId;
    const resolvedVehicle = vehicleType || partnerInfo?.vehicleType || 'MOTORCYCLE';
    const { account, config } = await this.syncPartnerDepositAccount({
      partnerId: effectivePartnerId,
      vehicleType: resolvedVehicle,
    });

    const [ledgerEntries, refundRequests, eligibility, latestRejection] = await Promise.all([
      this.prisma.deliverySecurityDepositLedger.findMany({
        where: { accountId: account.id },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.prisma.deliveryDepositRefundRequest.findMany({
        where: { accountId: account.id },
        include: {
          auditLogs: { orderBy: { createdAt: 'desc' }, take: 10 },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.computeRefundEligibility(effectivePartnerId, account),
      this.prisma.deliveryRiderRejection.findFirst({
        where: { partnerId: effectivePartnerId },
        orderBy: { rejectedAt: 'desc' },
      }),
    ]);

    const verifiedDeposit = await this.computeVerifiedDepositPaymentSummary(effectivePartnerId);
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
      verifiedPaidAmount: verifiedDeposit.verifiedPaidAmount.toFixed(2),
      originalPaymentGateway: verifiedDeposit.originalGateway,
      originalPaymentTxId: verifiedDeposit.originalPaymentTxId,
      originalPaymentStatus: verifiedDeposit.verificationStatus,
      pendingAmount: pendingAmount.toFixed(2),
      deductedAmount: deducted.toFixed(2),
      refundedAmount: refunded.toFixed(2),
      currentHeldBalance: currentHeldBalance.toFixed(2),
      status: account.status,
      dueDate: account.dueDate,
      refundEligible: eligibility.eligible && currentHeldBalance.gt(0),
      eligibilityDetails: eligibility,
      latestRejection,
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
    await this.publishOrFallbackEvent(DomainEventName.DELIVERY_SECURITY_DEPOSIT_PAID, {
      partnerId,
      paymentRef,
      paidAmount: paidAmt.toFixed(2),
      status: updated.status,
    });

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
      where: {
        partnerId,
        status: { in: ACTIVE_IN_FLIGHT_REFUND_STATUSES },
      },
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

    const verifiedSummary = await this.computeVerifiedDepositPaymentSummary(partnerId);
    const refundAmount = Decimal.min(held, verifiedSummary.verifiedPaidAmount);
    if (refundAmount.lte(0)) {
      throw new BadRequestException('Only verified security deposit payments are refundable');
    }
    const autoSupported = this.paymentAdapters.supportsAutomaticRefund(
      verifiedSummary.originalGateway,
    );
    const initialStatus = autoSupported
      ? DeliveryDepositRefundStatus.REFUND_PENDING
      : DeliveryDepositRefundStatus.MANUAL_REFUND_REQUIRED;
    const refundCode = `DEPREF-${randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;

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
          amount: new Prisma.Decimal(refundAmount.toFixed(2)),
          balanceAfter: new Prisma.Decimal(held.toFixed(2)),
          reason: dto.reason?.trim() || 'Partner requested refundable security deposit clearance',
          actorId: user.userId,
          idempotencyKey: `dep-ref-req:${partnerId}:${Date.now()}`,
        },
      });
      const reqRow = await tx.deliveryDepositRefundRequest.create({
        data: {
          refundCode,
          accountId: summary.account.id,
          partnerId,
          refundTriggerType: 'PARTNER_REQUESTED',
          originalPaymentLedgerId: verifiedSummary.originalPaymentLedgerId,
          originalPaymentAmount: new Prisma.Decimal(
            verifiedSummary.verifiedPaidAmount.toFixed(2),
          ),
          originalPaymentGateway: verifiedSummary.originalGateway,
          originalPaymentTxId: verifiedSummary.originalPaymentTxId,
          originalPaymentStatus: verifiedSummary.verificationStatus,
          requestedAmount: new Prisma.Decimal(refundAmount.toFixed(2)),
          eligibilityCheckJson: eligibility as unknown as Prisma.InputJsonValue,
          status: initialStatus,
          refundChannel: autoSupported ? 'GATEWAY_API' : 'MANUAL_BANK_TRANSFER',
          refundGateway: verifiedSummary.originalGateway,
          partnerReason: dto.reason?.trim() || null,
          idempotencyKey: `partner-ref:${partnerId}:${Date.now()}`,
        },
      });
      await tx.deliveryDepositRefundAuditLog.create({
        data: {
          refundRequestId: reqRow.id,
          partnerId,
          action: 'PARTNER_REFUND_REQUEST_CREATED',
          fromStatus: null,
          toStatus: initialStatus,
          actorId: user.userId,
          actorRole: user.role,
          notes: dto.reason?.trim() || 'Partner requested deposit refund',
        },
      });
      return reqRow;
    });

    await this.notifyLogisticsDepositState(partnerId, SecurityDepositStatusType.REFUND_PENDING);
    await this.publishOrFallbackEvent(DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_REQUESTED, {
      partnerId,
      refundRequestId: created.id,
      requestedAmount: held.toFixed(2),
      status: created.status,
      deactivateAccount: Boolean(dto.deactivateAccount),
    });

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
    if (
      TERMINAL_COMPLETED_REFUND_STATUSES.includes(reqRecord.status) ||
      reqRecord.status === 'REJECTED'
    ) {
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
    await this.publishOrFallbackEvent(DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUNDED, {
      partnerId: reqRecord.partnerId,
      refundRequestId: requestId,
      decision: dto.decision,
      approvedAmount: approvedRefund.toFixed(2),
      deductionAmount: deductionAmt.toFixed(2),
      refundReference: payoutRef,
    });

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

    await this.publishOrFallbackEvent(DomainEventName.DELIVERY_SECURITY_DEPOSIT_DISPUTED, {
      partnerId,
      reason: dto.reason.trim(),
    });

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
    return this.listRefundRequestsAdmin({ status, page, limit });
  }

  private buildStatusFilterWhere(
    status?: string,
  ): Prisma.DeliveryDepositRefundRequestWhereInput {
    const clean = (status || 'ALL').trim().toUpperCase();
    if (!clean || clean === 'ALL') return {};
    if (clean === DeliveryDepositRefundStatus.REFUND_PENDING) {
      return { status: { in: [DeliveryDepositRefundStatus.REFUND_PENDING, 'PENDING_REVIEW', 'APPROVED'] } };
    }
    if (clean === DeliveryDepositRefundStatus.REFUND_PROCESSING) {
      return { status: { in: [DeliveryDepositRefundStatus.REFUND_PROCESSING, 'INITIATED'] } };
    }
    if (clean === DeliveryDepositRefundStatus.REFUND_COMPLETED) {
      return { status: { in: TERMINAL_COMPLETED_REFUND_STATUSES } };
    }
    return { status: clean };
  }

  async listRefundRequestsAdmin(query: {
    status?: string;
    partnerId?: string;
    search?: string;
    gateway?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) {
    const safePage = Math.max(1, Number(query.page || 1));
    const safeLimit = Math.min(100, Math.max(1, Number(query.limit || 20)));

    const where: Prisma.DeliveryDepositRefundRequestWhereInput = {
      ...this.buildStatusFilterWhere(query.status),
    };
    if (query.partnerId?.trim()) {
      where.partnerId = query.partnerId.trim();
    }
    if (query.gateway?.trim() && query.gateway !== 'ALL') {
      where.originalPaymentGateway = query.gateway.trim().toUpperCase();
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { refundCode: { contains: term, mode: 'insensitive' } },
        { partnerId: { contains: term, mode: 'insensitive' } },
        { originalPaymentTxId: { contains: term, mode: 'insensitive' } },
        { gatewayRefundRef: { contains: term, mode: 'insensitive' } },
        { refundReference: { contains: term, mode: 'insensitive' } },
        { rejectionRecord: { riderName: { contains: term, mode: 'insensitive' } } },
        { rejectionRecord: { riderPhone: { contains: term, mode: 'insensitive' } } },
        { rejectionRecord: { applicationId: { contains: term, mode: 'insensitive' } } },
      ];
    }
    if (query.fromDate || query.toDate) {
      const createdAtFilter: Prisma.DateTimeFilter = {};
      if (query.fromDate) {
        const start = new Date(query.fromDate);
        if (!Number.isNaN(start.getTime())) createdAtFilter.gte = start;
      }
      if (query.toDate) {
        const end = new Date(query.toDate);
        if (!Number.isNaN(end.getTime())) {
          end.setHours(23, 59, 59, 999);
          createdAtFilter.lte = end;
        }
      }
      if (createdAtFilter.gte || createdAtFilter.lte) {
        where.createdAt = createdAtFilter;
      }
    }

    const [items, total, grouped] = await Promise.all([
      this.prisma.deliveryDepositRefundRequest.findMany({
        where,
        include: {
          account: true,
          rejectionRecord: true,
          originalPaymentLedger: true,
          auditLogs: { orderBy: { createdAt: 'desc' }, take: 5 },
        },
        orderBy: { createdAt: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.deliveryDepositRefundRequest.count({ where }),
      this.prisma.deliveryDepositRefundRequest.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ]);

    const countsByStatus: Record<string, number> = {
      ALL: 0,
      [DeliveryDepositRefundStatus.REFUND_PENDING]: 0,
      [DeliveryDepositRefundStatus.REFUND_PROCESSING]: 0,
      [DeliveryDepositRefundStatus.REFUND_COMPLETED]: 0,
      [DeliveryDepositRefundStatus.REFUND_FAILED]: 0,
      [DeliveryDepositRefundStatus.MANUAL_REFUND_REQUIRED]: 0,
      [DeliveryDepositRefundStatus.NOT_ELIGIBLE]: 0,
    };
    for (const row of grouped) {
      const c = Number(row._count._all || 0);
      countsByStatus.ALL += c;
      if (row.status === 'PENDING_REVIEW' || row.status === 'APPROVED') {
        countsByStatus[DeliveryDepositRefundStatus.REFUND_PENDING] += c;
      } else if (row.status === 'INITIATED') {
        countsByStatus[DeliveryDepositRefundStatus.REFUND_PROCESSING] += c;
      } else if (row.status === 'REFUNDED') {
        countsByStatus[DeliveryDepositRefundStatus.REFUND_COMPLETED] += c;
      } else if (row.status in countsByStatus) {
        countsByStatus[row.status] += c;
      }
    }

    return {
      items,
      countsByStatus,
      meta: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  async getRefundRequestDetail(refundId: string) {
    const refund = await this.prisma.deliveryDepositRefundRequest.findUnique({
      where: { id: refundId },
      include: {
        account: true,
        rejectionRecord: true,
        originalPaymentLedger: true,
        auditLogs: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!refund) throw new NotFoundException('Deposit refund request not found');
    const [eligibility, ledgerEntries] = await Promise.all([
      this.getPartnerRefundEligibilitySummary(refund.partnerId),
      this.prisma.deliverySecurityDepositLedger.findMany({
        where: { partnerId: refund.partnerId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);
    return {
      refund,
      eligibility,
      ledgerEntries,
    };
  }

  async getPartnerRefundEligibilitySummary(partnerId: string) {
    const account = await this.prisma.deliverySecurityDepositAccount.findUnique({
      where: { partnerId },
    });
    const verified = await this.computeVerifiedDepositPaymentSummary(partnerId);
    const [completedAgg, activeReqs, latestRejection] = await Promise.all([
      this.prisma.deliveryDepositRefundRequest.findMany({
        where: {
          partnerId,
          status: { in: TERMINAL_COMPLETED_REFUND_STATUSES },
        },
        select: { approvedAmount: true, requestedAmount: true },
      }),
      this.prisma.deliveryDepositRefundRequest.findMany({
        where: {
          partnerId,
          status: { in: ACTIVE_IN_FLIGHT_REFUND_STATUSES },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.deliveryRiderRejection.findFirst({
        where: { partnerId },
        orderBy: { rejectedAt: 'desc' },
      }),
    ]);

    const completedRefunded = completedAgg.reduce((sum, r) => {
      const amt = Number(r.approvedAmount) > 0 ? r.approvedAmount : r.requestedAmount;
      return sum.plus(amt.toString());
    }, new Decimal(0));
    const inFlightAmount = activeReqs.reduce(
      (sum, r) => sum.plus(r.requestedAmount.toString()),
      new Decimal(0),
    );
    const deducted = account ? new Decimal(account.deductedAmount.toString()) : new Decimal(0);
    const maxCapByVerified = Decimal.max(
      new Decimal(0),
      verified.verifiedPaidAmount.minus(completedRefunded),
    );
    const remainingAfterDeductions = Decimal.max(
      new Decimal(0),
      verified.verifiedPaidAmount.minus(deducted).minus(completedRefunded).minus(inFlightAmount),
    );
    const refundableAmount = Decimal.min(maxCapByVerified, remainingAfterDeductions);

    const eligibility = account
      ? await this.computeRefundEligibility(partnerId, account)
      : {
          eligible: false,
          unresolvedCodCount: 0,
          unresolvedCodAmount: '0.00',
          pendingDeliveriesCount: 0,
          blockers: ['No security deposit account found for this rider'],
        };

    const hasVerifiedDeposit = verified.verifiedPaidAmount.gt(0);
    const autoSupported = this.paymentAdapters.supportsAutomaticRefund(verified.originalGateway);
    const latestRefund =
      activeReqs[0] ??
      (await this.prisma.deliveryDepositRefundRequest.findFirst({
        where: { partnerId },
        orderBy: { createdAt: 'desc' },
      }));

    return {
      partnerId,
      hasVerifiedDeposit,
      requiredAmount: account ? Number(account.requiredAmount).toFixed(2) : '0.00',
      verifiedPaidAmount: verified.verifiedPaidAmount.toFixed(2),
      deductedAmount: deducted.toFixed(2),
      previousCompletedRefundAmount: completedRefunded.toFixed(2),
      inFlightRefundAmount: inFlightAmount.toFixed(2),
      refundableAmount: refundableAmount.toFixed(2),
      originalPaymentLedgerId: verified.originalPaymentLedgerId,
      originalGateway: verified.originalGateway,
      originalPaymentTxId: verified.originalPaymentTxId,
      originalPaymentStatus: verified.verificationStatus,
      accountStatus: account?.status || 'NOT_REQUIRED',
      automaticRefundSupported: autoSupported,
      refundEligible: hasVerifiedDeposit && refundableAmount.gt(0) && eligibility.eligible,
      outstandingLiabilityAmount: eligibility.unresolvedCodAmount || '0.00',
      eligibilityDetails: eligibility,
      latestRejection,
      latestRefund,
    };
  }

  async processRiderRejectionDeposit(dto: ProcessRejectionDepositDto) {
    const idempKey =
      dto.idempotencyKey?.trim() ||
      `rider-rej:${dto.partnerId}:${dto.rejectedAt || new Date().toISOString()}`;

    const existingRejection = await this.prisma.deliveryRiderRejection.findUnique({
      where: { idempotencyKey: idempKey },
      include: { refundRequests: true },
    });
    if (existingRejection) {
      return {
        alreadyProcessed: true,
        rejectionRecord: existingRejection,
        refundRequest: existingRejection.refundRequests[0] ?? null,
      };
    }

    const txOutcome = await this.prisma.runInTransaction(async (tx) => {
      const account = await tx.deliverySecurityDepositAccount.findUnique({
        where: { partnerId: dto.partnerId },
      });
      if (account) {
        await tx.$queryRawUnsafe(
          'SELECT id FROM "DeliverySecurityDepositAccount" WHERE id = $1::uuid FOR UPDATE',
          account.id,
        );
      }

      const verifiedSummary = await this.computeVerifiedDepositPaymentSummary(dto.partnerId, tx);
      const completedRows = await tx.deliveryDepositRefundRequest.findMany({
        where: {
          partnerId: dto.partnerId,
          status: { in: TERMINAL_COMPLETED_REFUND_STATUSES },
        },
        select: { approvedAmount: true, requestedAmount: true },
      });
      const completedRefunded = completedRows.reduce((sum, r) => {
        const amt = Number(r.approvedAmount) > 0 ? r.approvedAmount : r.requestedAmount;
        return sum.plus(amt.toString());
      }, new Decimal(0));

      const activeRefund = await tx.deliveryDepositRefundRequest.findFirst({
        where: {
          partnerId: dto.partnerId,
          status: { in: ACTIVE_IN_FLIGHT_REFUND_STATUSES },
        },
        orderBy: { createdAt: 'desc' },
      });

      const deducted = account ? new Decimal(account.deductedAmount.toString()) : new Decimal(0);
      const capRemaining = Decimal.max(
        new Decimal(0),
        verifiedSummary.verifiedPaidAmount.minus(completedRefunded),
      );
      const refundableAmount = Decimal.min(
        capRemaining,
        Decimal.max(
          new Decimal(0),
          verifiedSummary.verifiedPaidAmount.minus(deducted).minus(completedRefunded),
        ),
      );

      const eligibility = await this.computeRefundEligibility(
        dto.partnerId,
        account ?? {
          id: '',
          status: SecurityDepositStatusType.NOT_REQUIRED,
          paidAmount: new Prisma.Decimal(0),
        },
        tx,
        dto.pendingDeliveriesCount,
      );

      const hasVerifiedDeposit = verifiedSummary.verifiedPaidAmount.gt(0);
      const outstandingLiability = new Decimal(eligibility.unresolvedCodAmount || '0');
      const hasLiabilityBlocker =
        outstandingLiability.gt(0) ||
        eligibility.pendingDeliveriesCount > 0 ||
        !eligibility.eligible;

      const autoSupported = this.paymentAdapters.supportsAutomaticRefund(
        verifiedSummary.originalGateway,
      );

      const verificationSnapshot = {
        depositReceived: hasVerifiedDeposit,
        verifiedPaidAmount: verifiedSummary.verifiedPaidAmount.toFixed(2),
        originalGateway: verifiedSummary.originalGateway,
        originalPaymentTxId: verifiedSummary.originalPaymentTxId,
        paymentVerificationStatus: verifiedSummary.verificationStatus,
        previousCompletedRefundAmount: completedRefunded.toFixed(2),
        deductedAmount: deducted.toFixed(2),
        refundableAmount: refundableAmount.toFixed(2),
        outstandingLiabilityAmount: outstandingLiability.toFixed(2),
        eligibility,
        checkedAt: new Date().toISOString(),
      };

      const rejectionRecord = await tx.deliveryRiderRejection.create({
        data: {
          partnerId: dto.partnerId,
          userId: dto.userId,
          applicationId: dto.applicationId || null,
          riderName: dto.riderName || null,
          riderPhone: dto.riderPhone || null,
          vehicleType: dto.vehicleType || account?.vehicleType || null,
          rejectionCategory: dto.rejectionCategory,
          rejectionReason: dto.rejectionReason.trim(),
          rejectedBy: dto.rejectedBy,
          rejectedByRole: dto.rejectedByRole || 'ADMIN',
          rejectedAt: dto.rejectedAt ? new Date(dto.rejectedAt) : new Date(),
          idempotencyKey: idempKey,
          depositAccountId: account?.id || null,
          depositVerificationJson: verificationSnapshot as Prisma.InputJsonValue,
          refundCreated: false,
        },
      });

      if (!account || !hasVerifiedDeposit || refundableAmount.lte(0)) {
        return {
          rejectionRecord,
          refundRequest: null,
          notificationEvent: null as DomainEventName | null,
          accountStatusSynced: account?.status ?? null,
        };
      }

      if (activeRefund) {
        const linked = await tx.deliveryDepositRefundRequest.update({
          where: { id: activeRefund.id },
          data: { rejectionRecordId: activeRefund.rejectionRecordId ?? rejectionRecord.id },
        });
        await tx.deliveryRiderRejection.update({
          where: { id: rejectionRecord.id },
          data: { refundCreated: true },
        });
        return {
          rejectionRecord: { ...rejectionRecord, refundCreated: true },
          refundRequest: linked,
          notificationEvent: null as DomainEventName | null,
          accountStatusSynced: account.status,
        };
      }

      const refundStatus = hasLiabilityBlocker
        ? DeliveryDepositRefundStatus.NOT_ELIGIBLE
        : autoSupported
          ? DeliveryDepositRefundStatus.REFUND_PENDING
          : DeliveryDepositRefundStatus.MANUAL_REFUND_REQUIRED;

      const refundCode = `DEPREF-${randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;

      const refundRequest = await tx.deliveryDepositRefundRequest.create({
        data: {
          refundCode,
          accountId: account.id,
          partnerId: dto.partnerId,
          refundTriggerType: 'RIDER_REJECTED',
          rejectionRecordId: rejectionRecord.id,
          originalPaymentLedgerId: verifiedSummary.originalPaymentLedgerId,
          originalPaymentAmount: new Prisma.Decimal(
            verifiedSummary.verifiedPaidAmount.toFixed(2),
          ),
          originalPaymentGateway: verifiedSummary.originalGateway,
          originalPaymentTxId: verifiedSummary.originalPaymentTxId,
          originalPaymentStatus: verifiedSummary.verificationStatus,
          requestedAmount: new Prisma.Decimal(refundableAmount.toFixed(2)),
          outstandingLiabilityAmount: new Prisma.Decimal(outstandingLiability.toFixed(2)),
          liabilityDetailsJson: eligibility as unknown as Prisma.InputJsonValue,
          eligibilityCheckJson: verificationSnapshot as unknown as Prisma.InputJsonValue,
          status: refundStatus,
          refundChannel: hasLiabilityBlocker
            ? 'NONE'
            : autoSupported
              ? 'GATEWAY_API'
              : 'MANUAL_BANK_TRANSFER',
          refundGateway: verifiedSummary.originalGateway,
          partnerReason: `Automatic deposit refund evaluation on rider rejection (${dto.rejectionCategory})`,
          adminNotes: hasLiabilityBlocker
            ? `Blocked by outstanding financial liabilities: ${eligibility.blockers.join('; ')}`
            : autoSupported
              ? `Ready for automatic ${verifiedSummary.originalGateway} gateway refund initiation.`
              : `${verifiedSummary.originalGateway || 'Original gateway'} requires verified manual bank/wallet transfer.`,
          idempotencyKey: `rej-refund:${rejectionRecord.id}`,
        },
      });

      await tx.deliveryRiderRejection.update({
        where: { id: rejectionRecord.id },
        data: { refundCreated: true },
      });

      const nextAccStatus = hasLiabilityBlocker
        ? account.status
        : SecurityDepositStatusType.REFUND_PENDING;

      await tx.deliverySecurityDepositAccount.update({
        where: { id: account.id },
        data: {
          status: nextAccStatus,
          refundEligible: !hasLiabilityBlocker,
          refundReason: hasLiabilityBlocker
            ? `Liability hold: ${eligibility.blockers.join('; ')}`
            : `Application rejected (${dto.rejectionCategory}): deposit queued for refund`,
          version: { increment: 1 },
        },
      });

      if (!hasLiabilityBlocker) {
        await tx.deliverySecurityDepositLedger.create({
          data: {
            accountId: account.id,
            partnerId: dto.partnerId,
            direction: LedgerDirection.DEBIT,
            txType: DeliveryDepositTxType.REFUND_REQUESTED,
            amount: new Prisma.Decimal(refundableAmount.toFixed(2)),
            balanceAfter: new Prisma.Decimal(refundableAmount.toFixed(2)),
            paymentMethod: verifiedSummary.originalGateway,
            gatewayName: verifiedSummary.originalGateway,
            gatewayTxRef: refundCode,
            gatewayStatus: refundStatus,
            reason: `Auto refund created on rider rejection (${dto.rejectionCategory})`,
            actorId: dto.rejectedBy,
            idempotencyKey: `dep-rej-req:${refundRequest.id}`,
          },
        });
      }

      await tx.deliveryDepositRefundAuditLog.create({
        data: {
          refundRequestId: refundRequest.id,
          partnerId: dto.partnerId,
          action: hasLiabilityBlocker
            ? 'REFUND_BLOCKED_OUTSTANDING_LIABILITY'
            : 'REFUND_CREATED_ON_REJECTION',
          fromStatus: null,
          toStatus: refundStatus,
          actorId: dto.rejectedBy,
          actorRole: dto.rejectedByRole || 'ADMIN',
          notes: hasLiabilityBlocker
            ? eligibility.blockers.join('; ')
            : `Refund request ${refundCode} created for NPR ${refundableAmount.toFixed(2)}`,
          metadataJson: verificationSnapshot as Prisma.InputJsonValue,
        },
      });

      await tx.auditRecord.create({
        data: {
          service: 'finance-service',
          actorId: dto.rejectedBy,
          actorRole: dto.rejectedByRole || 'ADMIN',
          action: hasLiabilityBlocker
            ? 'RIDER_REJECTION_REFUND_BLOCKED_LIABILITY'
            : 'RIDER_REJECTION_REFUND_CREATED',
          entityType: 'DeliveryDepositRefundRequest',
          entityId: refundRequest.id,
          afterJson: verificationSnapshot as Prisma.InputJsonValue,
        },
      });

      return {
        rejectionRecord: { ...rejectionRecord, refundCreated: true },
        refundRequest,
        notificationEvent: DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_REQUESTED,
        accountStatusSynced: nextAccStatus,
      };
    });

    if (txOutcome.accountStatusSynced) {
      await this.notifyLogisticsDepositState(dto.partnerId, txOutcome.accountStatusSynced);
    }

    if (txOutcome.notificationEvent && txOutcome.refundRequest) {
      await this.publishOrFallbackEvent(txOutcome.notificationEvent, {
        partnerId: dto.partnerId,
        userId: dto.userId,
        refundRequestId: txOutcome.refundRequest.id,
        refundCode: txOutcome.refundRequest.refundCode,
        requestedAmount: Number(txOutcome.refundRequest.requestedAmount).toFixed(2),
        status: txOutcome.refundRequest.status,
      });
    }

    return {
      alreadyProcessed: false,
      rejectionRecord: txOutcome.rejectionRecord,
      refundRequest: txOutcome.refundRequest,
    };
  }

  async initiateDepositRefund(
    admin: RequestUserContext,
    refundId: string,
    dto: InitiateDepositRefundDto,
  ) {
    const preCheck = await this.prisma.runInTransaction(async (tx) => {
      const refund = await tx.deliveryDepositRefundRequest.findUnique({
        where: { id: refundId },
        include: { account: true },
      });
      if (!refund) throw new NotFoundException('Deposit refund request not found');

      if (TERMINAL_COMPLETED_REFUND_STATUSES.includes(refund.status)) {
        throw new ConflictException('This security deposit refund is already completed.');
      }
      if (refund.status === DeliveryDepositRefundStatus.REFUND_PROCESSING) {
        throw new ConflictException(
          'Refund initiation is already in progress. Use Verify Refund Status to check completion.',
        );
      }
      if (refund.status === DeliveryDepositRefundStatus.NOT_ELIGIBLE) {
        throw new BadRequestException({
          message:
            refund.adminNotes ||
            'Refund is blocked due to outstanding liabilities. Re-check eligibility or settle liabilities first.',
          errorCode: 'DEPOSIT_REFUND_INELIGIBLE',
        });
      }
      if (
        refund.status !== DeliveryDepositRefundStatus.REFUND_PENDING &&
        refund.status !== DeliveryDepositRefundStatus.MANUAL_REFUND_REQUIRED &&
        refund.status !== 'PENDING_REVIEW' &&
        refund.status !== 'APPROVED'
      ) {
        throw new BadRequestException(
          `Refund cannot be initiated from status ${refund.status}`,
        );
      }

      const verifiedSummary = await this.computeVerifiedDepositPaymentSummary(refund.partnerId, tx);
      const completedRows = await tx.deliveryDepositRefundRequest.findMany({
        where: {
          partnerId: refund.partnerId,
          id: { not: refund.id },
          status: { in: TERMINAL_COMPLETED_REFUND_STATUSES },
        },
        select: { approvedAmount: true, requestedAmount: true },
      });
      const completedPreviously = completedRows.reduce((sum, r) => {
        const amt = Number(r.approvedAmount) > 0 ? r.approvedAmount : r.requestedAmount;
        return sum.plus(amt.toString());
      }, new Decimal(0));
      const maxAllowable = Decimal.max(
        new Decimal(0),
        verifiedSummary.verifiedPaidAmount.minus(completedPreviously),
      );
      const reqAmt = new Decimal(refund.requestedAmount.toString());
      if (reqAmt.lte(0) || reqAmt.gt(maxAllowable)) {
        throw new BadRequestException({
          message: `Refund amount NPR ${reqAmt.toFixed(2)} exceeds verified refundable maximum NPR ${maxAllowable.toFixed(2)}.`,
          errorCode: 'REFUND_EXCEEDS_VERIFIED_DEPOSIT',
        });
      }

      const gateway = refund.originalPaymentGateway || verifiedSummary.originalGateway;
      const originalTxId = refund.originalPaymentTxId || verifiedSummary.originalPaymentTxId;
      const supportsAuto =
        Boolean(originalTxId) && this.paymentAdapters.supportsAutomaticRefund(gateway);

      if (!supportsAuto) {
        const updatedManual = await tx.deliveryDepositRefundRequest.update({
          where: { id: refund.id },
          data: {
            status: DeliveryDepositRefundStatus.MANUAL_REFUND_REQUIRED,
            refundChannel: 'MANUAL_BANK_TRANSFER',
            refundGateway: gateway,
            adminNotes:
              dto.adminNotes?.trim() ||
              refund.adminNotes ||
              `Automatic refund is not supported by ${gateway || 'the gateway'}. Transfer manually and upload evidence.`,
            reviewedBy: admin.userId,
            reviewedAt: new Date(),
          },
        });
        await tx.deliveryDepositRefundAuditLog.create({
          data: {
            refundRequestId: refund.id,
            partnerId: refund.partnerId,
            action: 'MARKED_MANUAL_REFUND_REQUIRED',
            fromStatus: refund.status,
            toStatus: DeliveryDepositRefundStatus.MANUAL_REFUND_REQUIRED,
            actorId: admin.userId,
            actorRole: admin.role,
            notes: `Gateway ${gateway || 'UNKNOWN'} requires verified manual bank/wallet refund.`,
          },
        });
        return {
          mode: 'MANUAL_REQUIRED' as const,
          refund: updatedManual,
          gateway,
          originalTxId,
          reqAmt,
        };
      }

      const processingRow = await tx.deliveryDepositRefundRequest.update({
        where: { id: refund.id },
        data: {
          status: DeliveryDepositRefundStatus.REFUND_PROCESSING,
          refundChannel: 'GATEWAY_API',
          refundGateway: gateway,
          initiatedBy: admin.userId,
          initiatedAt: refund.initiatedAt ?? new Date(),
          reviewedBy: admin.userId,
          reviewedAt: new Date(),
          adminNotes: dto.adminNotes?.trim() || refund.adminNotes,
          failureReason: null,
        },
      });
      await tx.deliverySecurityDepositLedger.create({
        data: {
          accountId: refund.accountId,
          partnerId: refund.partnerId,
          direction: LedgerDirection.DEBIT,
          txType: DeliveryDepositTxType.REFUND_PROCESSING,
          amount: new Prisma.Decimal(reqAmt.toFixed(2)),
          balanceAfter: new Prisma.Decimal(reqAmt.toFixed(2)),
          paymentMethod: gateway,
          gatewayName: gateway,
          gatewayTxRef: originalTxId,
          gatewayStatus: DeliveryDepositRefundStatus.REFUND_PROCESSING,
          reason: `Initiating gateway refund via ${gateway}`,
          actorId: admin.userId,
          idempotencyKey: `dep-ref-proc:${refund.id}:${refund.retryCount}:${Date.now()}`,
        },
      });
      await tx.deliveryDepositRefundAuditLog.create({
        data: {
          refundRequestId: refund.id,
          partnerId: refund.partnerId,
          action: 'GATEWAY_REFUND_INITIATION_STARTED',
          fromStatus: refund.status,
          toStatus: DeliveryDepositRefundStatus.REFUND_PROCESSING,
          actorId: admin.userId,
          actorRole: admin.role,
          notes: dto.adminNotes?.trim() || `Initiating ${gateway} refund for ${reqAmt.toFixed(2)}`,
        },
      });
      return {
        mode: 'GATEWAY' as const,
        refund: processingRow,
        gateway,
        originalTxId,
        reqAmt,
      };
    });

    if (preCheck.mode === 'MANUAL_REQUIRED') {
      return preCheck.refund;
    }

    await this.publishOrFallbackEvent(DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_PROCESSING, {
      partnerId: preCheck.refund.partnerId,
      refundRequestId: preCheck.refund.id,
      refundCode: preCheck.refund.refundCode,
      requestedAmount: preCheck.reqAmt.toFixed(2),
      gateway: preCheck.gateway,
    });

    try {
      const adapter = this.paymentAdapters.tryGetAdapter(preCheck.gateway);
      if (!adapter?.initiateRefund || !preCheck.originalTxId) {
        throw new BadRequestException('Gateway refund adapter or original transaction reference missing');
      }

      const gwRes = await adapter.initiateRefund({
        providerRef: preCheck.originalTxId,
        amount: preCheck.reqAmt.toFixed(2),
        refundId: dto.idempotencyKey?.trim() || preCheck.refund.refundCode || preCheck.refund.id,
        reason:
          preCheck.refund.partnerReason || 'Delivery partner application rejected security deposit refund',
      });

      if (!gwRes.initiated || gwRes.status === 'FAILED') {
        const failReason = gwRes.failureReason || 'Payment gateway declined refund initiation';
        const failed = await this.prisma.runInTransaction(async (tx) => {
          const updated = await tx.deliveryDepositRefundRequest.update({
            where: { id: preCheck.refund.id },
            data: {
              status: DeliveryDepositRefundStatus.REFUND_FAILED,
              gatewayRefundRef: gwRes.refundRef || preCheck.refund.gatewayRefundRef,
              gatewayResponseJson: gwRes.rawResponse as Prisma.InputJsonValue,
              failureReason: failReason,
            },
          });
          await tx.deliverySecurityDepositLedger.create({
            data: {
              accountId: preCheck.refund.accountId,
              partnerId: preCheck.refund.partnerId,
              direction: LedgerDirection.CREDIT,
              txType: DeliveryDepositTxType.REFUND_FAILED,
              amount: new Prisma.Decimal('0.00'),
              balanceAfter: new Prisma.Decimal(preCheck.reqAmt.toFixed(2)),
              paymentMethod: preCheck.gateway,
              gatewayName: preCheck.gateway,
              gatewayTxRef: gwRes.refundRef || null,
              gatewayStatus: 'FAILED',
              reason: failReason,
              actorId: admin.userId,
              idempotencyKey: `dep-ref-fail:${preCheck.refund.id}:${Date.now()}`,
            },
          });
          await tx.deliveryDepositRefundAuditLog.create({
            data: {
              refundRequestId: preCheck.refund.id,
              partnerId: preCheck.refund.partnerId,
              action: 'GATEWAY_REFUND_FAILED',
              fromStatus: DeliveryDepositRefundStatus.REFUND_PROCESSING,
              toStatus: DeliveryDepositRefundStatus.REFUND_FAILED,
              actorId: admin.userId,
              actorRole: admin.role,
              notes: failReason,
              metadataJson: gwRes.rawResponse as Prisma.InputJsonValue,
            },
          });
          return updated;
        });

        await this.publishOrFallbackEvent(DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_FAILED, {
          partnerId: failed.partnerId,
          refundRequestId: failed.id,
          refundCode: failed.refundCode,
          requestedAmount: preCheck.reqAmt.toFixed(2),
          failureReason: failReason,
        });
        return failed;
      }

      // CRITICAL: Keep REFUND_PROCESSING until explicitly verified via verifyDepositRefund
      const processingSaved = await this.prisma.runInTransaction(async (tx) => {
        const updated = await tx.deliveryDepositRefundRequest.update({
          where: { id: preCheck.refund.id },
          data: {
            status: DeliveryDepositRefundStatus.REFUND_PROCESSING,
            gatewayRefundRef: gwRes.refundRef,
            refundReference: gwRes.refundRef,
            gatewayResponseJson: gwRes.rawResponse as Prisma.InputJsonValue,
          },
        });
        await tx.deliveryDepositRefundAuditLog.create({
          data: {
            refundRequestId: preCheck.refund.id,
            partnerId: preCheck.refund.partnerId,
            action: 'GATEWAY_REFUND_ACCEPTED_PENDING_VERIFICATION',
            fromStatus: DeliveryDepositRefundStatus.REFUND_PROCESSING,
            toStatus: DeliveryDepositRefundStatus.REFUND_PROCESSING,
            actorId: admin.userId,
            actorRole: admin.role,
            notes: `Gateway accepted refund request (Ref: ${gwRes.refundRef}). Verify final settlement status before completion.`,
            metadataJson: gwRes.rawResponse as Prisma.InputJsonValue,
          },
        });
        return updated;
      });
      return processingSaved;
    } catch (err) {
      const failReason =
        err instanceof Error ? err.message : 'Unexpected gateway error during refund initiation';
      const failed = await this.prisma.runInTransaction(async (tx) => {
        const updated = await tx.deliveryDepositRefundRequest.update({
          where: { id: preCheck.refund.id },
          data: {
            status: DeliveryDepositRefundStatus.REFUND_FAILED,
            failureReason: failReason.slice(0, 490),
          },
        });
        await tx.deliverySecurityDepositLedger.create({
          data: {
            accountId: preCheck.refund.accountId,
            partnerId: preCheck.refund.partnerId,
            direction: LedgerDirection.CREDIT,
            txType: DeliveryDepositTxType.REFUND_FAILED,
            amount: new Prisma.Decimal('0.00'),
            balanceAfter: new Prisma.Decimal(preCheck.reqAmt.toFixed(2)),
            paymentMethod: preCheck.gateway,
            gatewayName: preCheck.gateway,
            gatewayStatus: 'FAILED',
            reason: failReason.slice(0, 490),
            actorId: admin.userId,
            idempotencyKey: `dep-ref-err:${preCheck.refund.id}:${Date.now()}`,
          },
        });
        await tx.deliveryDepositRefundAuditLog.create({
          data: {
            refundRequestId: preCheck.refund.id,
            partnerId: preCheck.refund.partnerId,
            action: 'GATEWAY_REFUND_ERROR',
            fromStatus: DeliveryDepositRefundStatus.REFUND_PROCESSING,
            toStatus: DeliveryDepositRefundStatus.REFUND_FAILED,
            actorId: admin.userId,
            actorRole: admin.role,
            notes: failReason.slice(0, 490),
          },
        });
        return updated;
      });

      await this.publishOrFallbackEvent(DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_FAILED, {
        partnerId: failed.partnerId,
        refundRequestId: failed.id,
        refundCode: failed.refundCode,
        requestedAmount: preCheck.reqAmt.toFixed(2),
        failureReason: failReason,
      });
      return failed;
    }
  }

  async verifyDepositRefund(
    admin: RequestUserContext,
    refundId: string,
    dto: VerifyDepositRefundDto,
  ) {
    const refund = await this.prisma.deliveryDepositRefundRequest.findUnique({
      where: { id: refundId },
      include: { account: true },
    });
    if (!refund) throw new NotFoundException('Deposit refund request not found');

    if (TERMINAL_COMPLETED_REFUND_STATUSES.includes(refund.status)) {
      return refund;
    }
    if (refund.status !== DeliveryDepositRefundStatus.REFUND_PROCESSING) {
      throw new BadRequestException(
        `Only processing gateway refunds can be verified (current status: ${refund.status})`,
      );
    }
    const refundRef = refund.gatewayRefundRef || refund.refundReference;
    if (!refundRef) {
      throw new BadRequestException('Gateway refund reference is missing for verification');
    }

    const gateway = refund.refundGateway || refund.originalPaymentGateway;
    const adapter = this.paymentAdapters.tryGetAdapter(gateway);
    if (!adapter?.verifyRefundStatus) {
      throw new BadRequestException(
        `Gateway ${gateway || 'UNKNOWN'} does not expose automated status lookup; verify manually if needed.`,
      );
    }

    const statusRes = await adapter.verifyRefundStatus({
      refundRef,
      originalProviderRef: refund.originalPaymentTxId ?? undefined,
    });

    if (statusRes.status === 'COMPLETED') {
      const completed = await this.finalizeRefundCompletedTx(admin, refund.id, {
        refundReference: statusRes.refundRef || refundRef,
        refundChannel: 'GATEWAY_API',
        refundGateway: gateway,
        gatewayRefundRef: statusRes.refundRef || refundRef,
        gatewayResponseJson: statusRes.rawResponse,
        adminNotes:
          dto.adminNotes?.trim() ||
          `Gateway verified refund settled (${statusRes.refundRef || refundRef})`,
        auditAction: 'GATEWAY_REFUND_VERIFIED_COMPLETED',
      });

      await this.notifyLogisticsDepositState(
        completed.partnerId,
        Number(completed.deductionAmount) > 0 ? 'PARTIALLY_REFUNDED' : 'REFUNDED',
      );
      await this.publishOrFallbackEvent(DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUNDED, {
        partnerId: completed.partnerId,
        refundRequestId: completed.id,
        refundCode: completed.refundCode,
        approvedAmount: Number(completed.approvedAmount).toFixed(2),
        refundReference: completed.refundReference,
      });
      return completed;
    }

    if (statusRes.status === 'FAILED') {
      const reason = statusRes.failureReason || 'Gateway verification reported refund failure';
      const failed = await this.prisma.runInTransaction(async (tx) => {
        const updated = await tx.deliveryDepositRefundRequest.update({
          where: { id: refund.id },
          data: {
            status: DeliveryDepositRefundStatus.REFUND_FAILED,
            gatewayResponseJson: statusRes.rawResponse as Prisma.InputJsonValue,
            failureReason: reason,
          },
        });
        await tx.deliveryDepositRefundAuditLog.create({
          data: {
            refundRequestId: refund.id,
            partnerId: refund.partnerId,
            action: 'GATEWAY_VERIFICATION_FAILED',
            fromStatus: refund.status,
            toStatus: DeliveryDepositRefundStatus.REFUND_FAILED,
            actorId: admin.userId,
            actorRole: admin.role,
            notes: reason,
            metadataJson: statusRes.rawResponse as Prisma.InputJsonValue,
          },
        });
        return updated;
      });
      await this.publishOrFallbackEvent(DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_FAILED, {
        partnerId: failed.partnerId,
        refundRequestId: failed.id,
        refundCode: failed.refundCode,
        requestedAmount: Number(failed.requestedAmount).toFixed(2),
        failureReason: reason,
      });
      return failed;
    }

    return this.prisma.runInTransaction(async (tx) => {
      const updated = await tx.deliveryDepositRefundRequest.update({
        where: { id: refund.id },
        data: {
          gatewayResponseJson: statusRes.rawResponse as Prisma.InputJsonValue,
        },
      });
      await tx.deliveryDepositRefundAuditLog.create({
        data: {
          refundRequestId: refund.id,
          partnerId: refund.partnerId,
          action: 'GATEWAY_VERIFICATION_STILL_PROCESSING',
          fromStatus: refund.status,
          toStatus: refund.status,
          actorId: admin.userId,
          actorRole: admin.role,
          notes: 'Gateway confirmed refund is still processing.',
          metadataJson: statusRes.rawResponse as Prisma.InputJsonValue,
        },
      });
      return updated;
    });
  }

  async retryFailedRefund(
    admin: RequestUserContext,
    refundId: string,
    dto: RetryDepositRefundDto,
  ) {
    const retryPrep = await this.prisma.runInTransaction(async (tx) => {
      const refund = await tx.deliveryDepositRefundRequest.findUnique({
        where: { id: refundId },
      });
      if (!refund) throw new NotFoundException('Deposit refund request not found');
      if (refund.status !== DeliveryDepositRefundStatus.REFUND_FAILED) {
        throw new BadRequestException(
          `Only FAILED refunds can be retried (current status: ${refund.status})`,
        );
      }
      const nextRetry = refund.retryCount + 1;
      const updated = await tx.deliveryDepositRefundRequest.update({
        where: { id: refund.id },
        data: {
          status: DeliveryDepositRefundStatus.REFUND_PENDING,
          retryCount: nextRetry,
          lastRetryAt: new Date(),
          failureReason: null,
          adminNotes: dto.adminNotes?.trim() || refund.adminNotes,
        },
      });
      await tx.deliveryDepositRefundAuditLog.create({
        data: {
          refundRequestId: refund.id,
          partnerId: refund.partnerId,
          action: 'FAILED_REFUND_RETRY_QUEUED',
          fromStatus: DeliveryDepositRefundStatus.REFUND_FAILED,
          toStatus: DeliveryDepositRefundStatus.REFUND_PENDING,
          actorId: admin.userId,
          actorRole: admin.role,
          notes: dto.adminNotes?.trim() || `Retry attempt #${nextRetry}`,
        },
      });
      return { updated, nextRetry };
    });

    return this.initiateDepositRefund(admin, refundId, {
      adminNotes: dto.adminNotes,
      idempotencyKey: `${retryPrep.updated.refundCode || refundId}-R${retryPrep.nextRetry}`,
    });
  }

  async recordManualRefundCompletion(
    admin: RequestUserContext,
    refundId: string,
    dto: RecordManualDepositRefundDto,
  ) {
    if (dto.paymentConfirmed !== true) {
      throw new BadRequestException('Manual payment transfer confirmation is mandatory');
    }

    const completed = await this.finalizeRefundCompletedTx(admin, refundId, {
      refundReference: dto.refundReference.trim(),
      refundChannel:
        dto.manualPaymentMethod === 'BANK_TRANSFER'
          ? 'MANUAL_BANK_TRANSFER'
          : 'MANUAL_WALLET',
      manualPaymentMethod: dto.manualPaymentMethod,
      manualAccountDetails: dto.manualAccountDetails.trim(),
      manualEvidenceUrl: dto.manualEvidenceUrl.trim(),
      deductionAmount: dto.deductionAmount,
      deductionReason: dto.deductionReason,
      deductionPolicyBasis: dto.deductionPolicyBasis,
      deductionEvidenceUrl: dto.deductionEvidenceUrl,
      adminNotes: dto.adminNotes?.trim() || `Manual ${dto.manualPaymentMethod} refund completed`,
      auditAction: 'MANUAL_REFUND_COMPLETED',
    });

    await this.notifyLogisticsDepositState(
      completed.partnerId,
      Number(completed.deductionAmount) > 0 ? 'PARTIALLY_REFUNDED' : 'REFUNDED',
    );
    await this.publishOrFallbackEvent(DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUNDED, {
      partnerId: completed.partnerId,
      refundRequestId: completed.id,
      refundCode: completed.refundCode,
      approvedAmount: Number(completed.approvedAmount).toFixed(2),
      deductionAmount: Number(completed.deductionAmount).toFixed(2),
      refundReference: completed.refundReference,
      manualPaymentMethod: dto.manualPaymentMethod,
    });

    return completed;
  }

  async recheckRefundEligibility(admin: RequestUserContext, refundId: string) {
    const out = await this.prisma.runInTransaction(async (tx) => {
      const refund = await tx.deliveryDepositRefundRequest.findUnique({
        where: { id: refundId },
        include: { account: true },
      });
      if (!refund) throw new NotFoundException('Deposit refund request not found');
      if (refund.status !== DeliveryDepositRefundStatus.NOT_ELIGIBLE) {
        return refund;
      }

      const eligibility = await this.computeRefundEligibility(refund.partnerId, refund.account, tx);
      if (!eligibility.eligible) {
        throw new BadRequestException({
          message: `Refund remains blocked by liability: ${eligibility.blockers.join('; ')}`,
          errorCode: 'DEPOSIT_REFUND_INELIGIBLE',
          blockers: eligibility.blockers,
        });
      }

      const verifiedSummary = await this.computeVerifiedDepositPaymentSummary(refund.partnerId, tx);
      const gateway = refund.originalPaymentGateway || verifiedSummary.originalGateway;
      const autoSupported = this.paymentAdapters.supportsAutomaticRefund(gateway);
      const nextStatus = autoSupported
        ? DeliveryDepositRefundStatus.REFUND_PENDING
        : DeliveryDepositRefundStatus.MANUAL_REFUND_REQUIRED;

      const updated = await tx.deliveryDepositRefundRequest.update({
        where: { id: refund.id },
        data: {
          status: nextStatus,
          outstandingLiabilityAmount: new Prisma.Decimal('0.00'),
          liabilityDetailsJson: eligibility as unknown as Prisma.InputJsonValue,
          refundChannel: autoSupported ? 'GATEWAY_API' : 'MANUAL_BANK_TRANSFER',
          adminNotes: 'Liabilities cleared on re-check; refund eligible for processing.',
        },
      });
      await tx.deliverySecurityDepositAccount.update({
        where: { id: refund.accountId },
        data: {
          status: SecurityDepositStatusType.REFUND_PENDING,
          refundEligible: true,
          version: { increment: 1 },
        },
      });
      await tx.deliveryDepositRefundAuditLog.create({
        data: {
          refundRequestId: refund.id,
          partnerId: refund.partnerId,
          action: 'LIABILITY_CLEARED_ELIGIBILITY_RESTORED',
          fromStatus: DeliveryDepositRefundStatus.NOT_ELIGIBLE,
          toStatus: nextStatus,
          actorId: admin.userId,
          actorRole: admin.role,
          notes: 'Outstanding liabilities cleared; promoted for refund processing.',
        },
      });
      return updated;
    });

    if (out.status !== DeliveryDepositRefundStatus.NOT_ELIGIBLE) {
      await this.notifyLogisticsDepositState(out.partnerId, SecurityDepositStatusType.REFUND_PENDING);
    }
    return out;
  }

  private async finalizeRefundCompletedTx(
    admin: RequestUserContext,
    refundId: string,
    params: {
      refundReference: string;
      refundChannel: string;
      refundGateway?: string | null;
      gatewayRefundRef?: string | null;
      gatewayResponseJson?: Record<string, unknown>;
      manualPaymentMethod?: string;
      manualAccountDetails?: string;
      manualEvidenceUrl?: string;
      deductionAmount?: number;
      deductionReason?: string;
      deductionPolicyBasis?: string;
      deductionEvidenceUrl?: string;
      adminNotes: string;
      auditAction: string;
    },
  ) {
    return this.prisma.runInTransaction(async (tx) => {
      const refund = await tx.deliveryDepositRefundRequest.findUnique({
        where: { id: refundId },
        include: { account: true },
      });
      if (!refund) throw new NotFoundException('Deposit refund request not found');
      if (TERMINAL_COMPLETED_REFUND_STATUSES.includes(refund.status)) {
        throw new ConflictException('Refund is already completed; duplicate refund blocked.');
      }
      if (refund.status === DeliveryDepositRefundStatus.NOT_ELIGIBLE) {
        throw new BadRequestException(
          'Cannot complete refund while rider has unresolved financial liabilities.',
        );
      }

      await tx.$queryRawUnsafe(
        'SELECT id FROM "DeliverySecurityDepositAccount" WHERE id = $1::uuid FOR UPDATE',
        refund.accountId,
      );

      const verifiedSummary = await this.computeVerifiedDepositPaymentSummary(refund.partnerId, tx);
      const priorCompleted = await tx.deliveryDepositRefundRequest.findMany({
        where: {
          partnerId: refund.partnerId,
          id: { not: refund.id },
          status: { in: TERMINAL_COMPLETED_REFUND_STATUSES },
        },
        select: { approvedAmount: true, requestedAmount: true },
      });
      const completedAlready = priorCompleted.reduce((sum, r) => {
        const amt = Number(r.approvedAmount) > 0 ? r.approvedAmount : r.requestedAmount;
        return sum.plus(amt.toString());
      }, new Decimal(0));

      const reqAmt = new Decimal(refund.requestedAmount.toString());
      const deductionAmt = new Decimal(Number(params.deductionAmount || 0));
      if (deductionAmt.gt(0)) {
        if (
          !params.deductionReason?.trim() ||
          !params.deductionPolicyBasis?.trim() ||
          !params.deductionEvidenceUrl?.trim()
        ) {
          throw new BadRequestException(
            'Documented deductionReason, policyBasis, and evidenceUrl are mandatory when deducting from deposit.',
          );
        }
        if (deductionAmt.gt(reqAmt)) {
          throw new BadRequestException('Deduction cannot exceed refundable deposit amount');
        }
      }

      const netRefund = Decimal.max(new Decimal(0), reqAmt.minus(deductionAmt));
      const maxAllowable = Decimal.max(
        new Decimal(0),
        verifiedSummary.verifiedPaidAmount.minus(completedAlready),
      );
      if (netRefund.gt(maxAllowable)) {
        throw new BadRequestException({
          message: `Refund NPR ${netRefund.toFixed(2)} exceeds maximum remaining captured deposit NPR ${maxAllowable.toFixed(2)}.`,
          errorCode: 'REFUND_EXCEEDS_PAID_AMOUNT',
        });
      }

      if (deductionAmt.gt(0)) {
        await tx.deliverySecurityDepositLedger.create({
          data: {
            accountId: refund.accountId,
            partnerId: refund.partnerId,
            direction: LedgerDirection.DEBIT,
            txType: DeliveryDepositTxType.DEDUCTION,
            amount: new Prisma.Decimal(deductionAmt.toFixed(2)),
            balanceAfter: new Prisma.Decimal(netRefund.toFixed(2)),
            policyBasis: params.deductionPolicyBasis!.trim(),
            evidenceUrl: params.deductionEvidenceUrl!.trim(),
            reason: params.deductionReason!.trim(),
            actorId: admin.userId,
            idempotencyKey: `dep-ded:${refund.id}`,
          },
        });
      }

      const nextDeducted = new Decimal(refund.account.deductedAmount.toString()).plus(deductionAmt);
      const nextRefunded = new Decimal(refund.account.refundedAmount.toString()).plus(netRefund);
      const nextAccStatus = deductionAmt.gt(0)
        ? SecurityDepositStatusType.PARTIALLY_REFUNDED
        : SecurityDepositStatusType.REFUNDED;

      await tx.deliverySecurityDepositAccount.update({
        where: { id: refund.accountId },
        data: {
          deductedAmount: new Prisma.Decimal(nextDeducted.toFixed(2)),
          refundedAmount: new Prisma.Decimal(nextRefunded.toFixed(2)),
          status: nextAccStatus,
          refundEligible: false,
          version: { increment: 1 },
        },
      });

      await tx.deliverySecurityDepositLedger.create({
        data: {
          accountId: refund.accountId,
          partnerId: refund.partnerId,
          direction: LedgerDirection.DEBIT,
          txType: DeliveryDepositTxType.REFUND_COMPLETED,
          amount: new Prisma.Decimal(netRefund.toFixed(2)),
          balanceAfter: new Prisma.Decimal('0.00'),
          paymentMethod: params.manualPaymentMethod || params.refundGateway || refund.originalPaymentGateway,
          gatewayName: params.refundGateway || refund.originalPaymentGateway,
          gatewayTxRef: params.refundReference,
          gatewayStatus: 'REFUND_COMPLETED',
          evidenceUrl: params.manualEvidenceUrl || null,
          reason: params.adminNotes,
          actorId: admin.userId,
          idempotencyKey: `dep-ref-completed:${refund.id}`,
        },
      });

      const now = new Date();
      const updatedRefund = await tx.deliveryDepositRefundRequest.update({
        where: { id: refund.id },
        data: {
          status: DeliveryDepositRefundStatus.REFUND_COMPLETED,
          approvedAmount: new Prisma.Decimal(netRefund.toFixed(2)),
          deductionAmount: new Prisma.Decimal(deductionAmt.toFixed(2)),
          deductionReason: params.deductionReason?.trim() || null,
          deductionPolicyBasis: params.deductionPolicyBasis?.trim() || null,
          deductionEvidenceUrl: params.deductionEvidenceUrl?.trim() || null,
          refundChannel: params.refundChannel,
          refundGateway: params.refundGateway ?? refund.refundGateway,
          gatewayRefundRef: params.gatewayRefundRef ?? refund.gatewayRefundRef,
          gatewayResponseJson: params.gatewayResponseJson
            ? (params.gatewayResponseJson as Prisma.InputJsonValue)
            : undefined,
          manualPaymentMethod: params.manualPaymentMethod ?? refund.manualPaymentMethod,
          manualAccountDetails: params.manualAccountDetails ?? refund.manualAccountDetails,
          manualEvidenceUrl: params.manualEvidenceUrl ?? refund.manualEvidenceUrl,
          refundReference: params.refundReference,
          adminNotes: params.adminNotes,
          reviewedBy: admin.userId,
          completedBy: admin.userId,
          reviewedAt: refund.reviewedAt ?? now,
          refundedAt: now,
          failureReason: null,
        },
      });

      await tx.deliveryDepositRefundAuditLog.create({
        data: {
          refundRequestId: refund.id,
          partnerId: refund.partnerId,
          action: params.auditAction,
          fromStatus: refund.status,
          toStatus: DeliveryDepositRefundStatus.REFUND_COMPLETED,
          actorId: admin.userId,
          actorRole: admin.role,
          notes: params.adminNotes,
          metadataJson: {
            refundReference: params.refundReference,
            netRefund: netRefund.toFixed(2),
            deductionAmount: deductionAmt.toFixed(2),
          } as Prisma.InputJsonValue,
        },
      });

      await tx.auditRecord.create({
        data: {
          service: 'finance-service',
          actorId: admin.userId,
          actorRole: admin.role,
          action: 'DELIVERY_DEPOSIT_REFUND_COMPLETED',
          entityType: 'DeliveryDepositRefundRequest',
          entityId: refund.id,
          afterJson: {
            partnerId: refund.partnerId,
            refundCode: refund.refundCode,
            refundReference: params.refundReference,
            approvedAmount: netRefund.toFixed(2),
          },
        },
      });

      return updatedRefund;
    });
  }

  private async computeVerifiedDepositPaymentSummary(
    partnerId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    const verifiedEntries = await db.deliverySecurityDepositLedger.findMany({
      where: {
        partnerId,
        txType: DeliveryDepositTxType.PAYMENT_VERIFIED,
        gatewayStatus: 'VERIFIED',
      },
      orderBy: { createdAt: 'desc' },
    });

    const verifiedPaidAmount = verifiedEntries.reduce(
      (sum, e) => sum.plus(e.amount.toString()),
      new Decimal(0),
    );
    const primary = verifiedEntries[0] ?? null;

    return {
      verifiedPaidAmount,
      verifiedCount: verifiedEntries.length,
      originalPaymentLedgerId: primary?.id ?? null,
      originalGateway: primary?.gatewayName || primary?.paymentMethod || null,
      originalPaymentTxId: primary?.gatewayTxRef ?? null,
      verificationStatus: verifiedEntries.length > 0 ? 'VERIFIED' : 'NOT_PAID',
    };
  }

  private async computeRefundEligibility(
    partnerId: string,
    account: { id: string; status: SecurityDepositStatusType; paidAmount: Prisma.Decimal },
    tx?: Prisma.TransactionClient,
    pendingDeliveriesOverride?: number,
  ) {
    const db = tx ?? this.prisma;
    const [unresolvedCods, pendingDeliveriesCount] = await Promise.all([
      db.codReconciliation.findMany({
        where: {
          partnerId,
          status: { in: ['PENDING', 'COLLECTED', 'DISPUTED'] },
        },
        select: { expectedAmount: true, settledAmount: true },
      }),
      pendingDeliveriesOverride !== undefined
        ? Promise.resolve(pendingDeliveriesOverride)
        : this.lookupPendingDeliveriesCount(partnerId),
    ]);

    const unresolvedCodCount = unresolvedCods.length;
    const unresolvedCodAmount = unresolvedCods.reduce((sum, row) => {
      const rem = Decimal.max(
        new Decimal(0),
        new Decimal(row.expectedAmount.toString()).minus(row.settledAmount.toString()),
      );
      return sum.plus(rem);
    }, new Decimal(0));

    const blockers: string[] = [];
    if (unresolvedCodCount > 0) {
      blockers.push(
        `${unresolvedCodCount} unresolved COD balance(s) totaling NPR ${unresolvedCodAmount.toFixed(2)} must be settled first`,
      );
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
      unresolvedCodAmount: unresolvedCodAmount.toFixed(2),
      pendingDeliveriesCount,
      blockers,
    };
  }

  private async publishOrFallbackEvent(
    eventName: DomainEventName,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const published = await this.rabbitmq
      .publish(eventName, payload, { producer: 'finance-service' })
      .catch(() => false);
    if (published) return;

    try {
      const engagementUrl = this.configService.get<string>(
        'ENGAGEMENT_SERVICE_URL',
        'http://localhost:3010',
      );
      await axios.post(
        `${engagementUrl}/notifications/internal/dispatch`,
        { eventName, payload },
        { headers: this.buildInternalHeaders(), timeout: 4000 },
      );
    } catch (err) {
      this.logger.warn(
        `Engagement HTTP fallback for ${eventName} deferred: ${(err as Error).message}`,
      );
    }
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

  private async lookupPartnerInfo(
    partnerId: string,
  ): Promise<{ partnerId?: string; vehicleType?: string } | null> {
    try {
      const headers = this.buildInternalHeaders();
      const logisticsUrl = this.configService.get<string>(
        'LOGISTICS_SERVICE_URL',
        'http://localhost:3009',
      );
      const res = await axios.get<{
        data?: { partnerId?: string; vehicleType?: string };
        partnerId?: string;
        vehicleType?: string;
      }>(`${logisticsUrl}/deliveries/internal/partner-check/${encodeURIComponent(partnerId)}`, {
        headers,
        timeout: 4000,
      });
      const inner = res.data?.data ?? res.data;
      if (!inner) return null;
      return {
        partnerId: inner.partnerId || undefined,
        vehicleType: inner.vehicleType || undefined,
      };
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
      'x-internal-service-caller': 'finance-service',
    };
  }

  async getPartnerDeletionEligibilityInternal(partnerIdOrUserId: string) {
    const partnerInfo = await this.lookupPartnerInfo(partnerIdOrUserId);
    const candidateIds = Array.from(
      new Set([partnerIdOrUserId, partnerInfo?.partnerId].filter((v): v is string => Boolean(v))),
    );

    const [unsettledCodRows, pendingWithdrawalsCount, wallets, depositAccounts] =
      await Promise.all([
        this.prisma.codReconciliation.findMany({
          where: {
            partnerId: { in: candidateIds },
            status: { in: ['PENDING', 'COLLECTED', 'DISPUTED'] },
          },
          select: { collectedAmount: true, status: true },
        }),
        this.prisma.deliveryWithdrawal.count({
          where: {
            partnerId: { in: candidateIds },
            status: { in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] },
          },
        }),
        this.prisma.deliveryWallet.findMany({
          where: { partnerId: { in: candidateIds } },
          select: { availableBalance: true, pendingEarnings: true },
        }),
        this.prisma.deliverySecurityDepositAccount.findMany({
          where: { partnerId: { in: candidateIds } },
          select: {
            id: true,
            paidAmount: true,
            deductedAmount: true,
            refundedAmount: true,
            status: true,
          },
        }),
      ]);

    const accountIds = depositAccounts.map((acc) => acc.id);
    const inFlightRefundsCount =
      accountIds.length > 0
        ? await this.prisma.deliveryDepositRefundRequest.count({
            where: {
              accountId: { in: accountIds },
              status: { in: ACTIVE_IN_FLIGHT_REFUND_STATUSES },
            },
          })
        : 0;

    const unsettledCodCount = unsettledCodRows.length;
    const unsettledCodAmount = unsettledCodRows.reduce(
      (sum, row) => sum.plus(new Decimal(row.collectedAmount.toString())),
      new Decimal(0),
    );
    const walletUnpaidAmount = wallets.reduce(
      (sum, wallet) =>
        sum
          .plus(new Decimal(wallet.availableBalance.toString()))
          .plus(new Decimal(wallet.pendingEarnings.toString())),
      new Decimal(0),
    );
    const heldDepositAmount = depositAccounts.reduce((sum, acc) => {
      const held = Decimal.max(
        new Decimal(0),
        new Decimal(acc.paidAmount.toString())
          .minus(new Decimal(acc.deductedAmount.toString()))
          .minus(new Decimal(acc.refundedAmount.toString())),
      );
      return sum.plus(held);
    }, new Decimal(0));

    const blockers: string[] = [];
    if (unsettledCodCount > 0) {
      blockers.push(
        `You have ${unsettledCodCount} unsettled Cash-on-Delivery (COD) record(s) totalling NPR ${unsettledCodAmount.toFixed(2)}. Please settle COD cash with Samik Finance first.`,
      );
    }
    if (pendingWithdrawalsCount > 0) {
      blockers.push(
        `You have ${pendingWithdrawalsCount} pending payout/withdrawal request(s) currently in progress.`,
      );
    }
    if (walletUnpaidAmount.gt(0)) {
      blockers.push(
        `Your delivery wallet has NPR ${walletUnpaidAmount.toFixed(2)} in available or pending earnings. Please withdraw or settle your balance first.`,
      );
    }
    if (inFlightRefundsCount > 0) {
      blockers.push(
        'Your security deposit refund is currently processing. Please wait for the refund to finish before deleting your account.',
      );
    } else if (heldDepositAmount.gt(0)) {
      blockers.push(
        `You still have an active security deposit balance of NPR ${heldDepositAmount.toFixed(2)}. Please request and complete your security deposit refund before deleting your account.`,
      );
    }

    return {
      partnerId: partnerInfo?.partnerId ?? partnerIdOrUserId,
      eligible: blockers.length === 0,
      unsettledCodCount,
      unsettledCodAmount: Number(unsettledCodAmount.toFixed(2)),
      pendingWithdrawalsCount,
      walletUnpaidAmount: Number(walletUnpaidAmount.toFixed(2)),
      heldDepositAmount: Number(heldDepositAmount.toFixed(2)),
      inFlightRefundsCount,
      blockers,
    };
  }
}
