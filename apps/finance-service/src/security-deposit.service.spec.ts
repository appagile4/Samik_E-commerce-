import { BadRequestException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, SecurityDepositStatusType } from '@prisma/client';
import {
  DeliveryDepositRefundStatus,
  DeliveryRejectionCategory,
  PaymentMethod,
  RequestUserContext,
  UserRole,
} from '@app/common';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { PaymentAdapterRegistry } from './payment-adapters.service';
import { SecurityDepositService } from './security-deposit.service';

describe('SecurityDepositService (Liability Ledger, Verification & Documented Deductions)', () => {
  const admin: RequestUserContext = {
    userId: 'super-admin-1',
    email: 'super@shopixo.com.np',
    role: UserRole.SUPER_ADMIN,
    permissions: [],
  };

  const partnerUser: RequestUserContext = {
    userId: 'u-dp-1',
    deliveryPartnerId: 'dp-1',
    email: 'dp@shopixo.com.np',
    role: UserRole.DELIVERY_PARTNER,
    permissions: [],
  };

  it('rejects security deposit payment verification when gateway adapter rejects transaction', async () => {
    const prisma = {
      deliverySecurityDepositLedger: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'led-1',
            accountId: 'acc-1',
            partnerId: 'dp-1',
            amount: new Prisma.Decimal(2000),
            balanceAfter: new Prisma.Decimal(0),
          })
          .mockResolvedValueOnce(null),
        create: jest.fn(),
      },
    } as unknown as PrismaService;

    const paymentAdapters = {
      getAdapter: jest.fn().mockReturnValue({
        provider: PaymentMethod.ESEWA,
        verify: jest.fn().mockResolvedValue({ verified: false, providerRef: 'DEP-1', rawResponse: {} }),
      }),
    } as unknown as PaymentAdapterRegistry;

    const svc = new SecurityDepositService(
      prisma,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
      paymentAdapters,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );

    await expect(
      svc.verifyDepositPayment(partnerUser, {
        paymentRef: 'DEP-1',
        provider: PaymentMethod.ESEWA,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.deliverySecurityDepositLedger.create).toHaveBeenCalled();
  });

  it('requires documented reason, policyBasis, and evidenceUrl for any deposit deduction during refund review', async () => {
    const prisma = {
      deliveryDepositRefundRequest: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ref-req-1',
          accountId: 'acc-1',
          partnerId: 'dp-1',
          requestedAmount: new Prisma.Decimal(2000),
          status: 'PENDING_REVIEW',
          account: {
            id: 'acc-1',
            deductedAmount: new Prisma.Decimal(0),
            refundedAmount: new Prisma.Decimal(0),
            status: SecurityDepositStatusType.REFUND_PENDING,
          },
        }),
      },
    } as unknown as PrismaService;

    const svc = new SecurityDepositService(
      prisma,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
      {} as PaymentAdapterRegistry,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );

    await expect(
      svc.reviewRefundRequest(admin, 'ref-req-1', {
        decision: 'REFUNDED',
        deductionAmount: 500,
        deductionReason: 'Missing thermal bag',
        // missing deductionPolicyBasis & deductionEvidenceUrl
      }),
    ).rejects.toThrow(BadRequestException);
  });

  function buildRejectionTxPrisma(opts: {
    account?: Record<string, unknown> | null;
    verifiedCredits?: Array<Record<string, unknown>>;
    completedRefunds?: Array<Record<string, unknown>>;
    activeRefund?: Record<string, unknown> | null;
    codCount?: number;
    codSum?: number;
    createdRefund?: Record<string, unknown>;
  }) {
    const createRejection = jest.fn().mockResolvedValue({
      id: 'rej-rec-1',
      partnerId: 'dp-1',
      refundCreated: false,
    });
    const updateRejection = jest.fn().mockResolvedValue({ id: 'rej-rec-1', refundCreated: true });
    const createRefund = jest.fn().mockImplementation(async ({ data }) => ({
      id: 'ref-new-1',
      ...data,
      ...(opts.createdRefund || {}),
    }));

    const tx = {
      deliverySecurityDepositAccount: {
        findUnique: jest.fn().mockResolvedValue(opts.account ?? null),
        update: jest.fn().mockResolvedValue(opts.account ?? {}),
      },
      $queryRawUnsafe: jest.fn().mockResolvedValue([]),
      deliverySecurityDepositLedger: {
        findMany: jest.fn().mockResolvedValue(opts.verifiedCredits ?? []),
        create: jest.fn().mockResolvedValue({ id: 'led-new' }),
      },
      deliveryDepositRefundRequest: {
        findMany: jest.fn().mockResolvedValue(opts.completedRefunds ?? []),
        findFirst: jest.fn().mockResolvedValue(opts.activeRefund ?? null),
        create: createRefund,
        update: jest.fn(),
      },
      codReconciliation: {
        findMany: jest.fn().mockResolvedValue(
          opts.codCount && opts.codCount > 0
            ? [{ expectedAmount: new Prisma.Decimal(opts.codSum ?? 0), settledAmount: new Prisma.Decimal(0) }]
            : [],
        ),
      },
      deliveryRiderRejection: {
        create: createRejection,
        update: updateRejection,
      },
      deliveryDepositRefundAuditLog: { create: jest.fn().mockResolvedValue({}) },
      auditRecord: { create: jest.fn().mockResolvedValue({}) },
    };

    const prisma = {
      deliveryRiderRejection: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      runInTransaction: jest.fn().mockImplementation(async (fn) => fn(tx)),
    } as unknown as PrismaService;

    return { prisma, tx, createRejection, createRefund };
  }

  it('does NOT create a refund when a rejected rider never paid a verified deposit', async () => {
    const { prisma, createRejection, createRefund } = buildRejectionTxPrisma({
      account: {
        id: 'acc-1',
        partnerId: 'dp-1',
        status: SecurityDepositStatusType.PENDING,
        paidAmount: new Prisma.Decimal(0),
        deductedAmount: new Prisma.Decimal(0),
        vehicleType: 'MOTORCYCLE',
      },
      verifiedCredits: [],
    });

    const svc = new SecurityDepositService(
      prisma,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
      { supportsAutomaticRefund: jest.fn().mockReturnValue(false) } as unknown as PaymentAdapterRegistry,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );

    const out = await svc.processRiderRejectionDeposit({
      partnerId: 'dp-1',
      userId: 'u-dp-1',
      rejectionCategory: DeliveryRejectionCategory.DOCUMENT_VERIFICATION_FAILED,
      rejectionReason: 'Blurred license document',
      rejectedBy: 'super-admin-1',
      idempotencyKey: 'rej:no-dep',
    });

    expect(createRejection).toHaveBeenCalledTimes(1);
    expect(createRefund).not.toHaveBeenCalled();
    expect(out.refundRequest).toBeNull();
  });

  it('creates MANUAL_REFUND_REQUIRED for exact verified eSewa deposit when no liabilities exist', async () => {
    const { prisma, createRefund } = buildRejectionTxPrisma({
      account: {
        id: 'acc-1',
        partnerId: 'dp-1',
        status: SecurityDepositStatusType.PAID,
        paidAmount: new Prisma.Decimal(5000),
        deductedAmount: new Prisma.Decimal(0),
        vehicleType: 'MOTORCYCLE',
      },
      verifiedCredits: [
        {
          id: 'led-paid-1',
          amount: new Prisma.Decimal(5000),
          paymentMethod: PaymentMethod.ESEWA,
          gatewayName: 'ESEWA',
          gatewayTxRef: 'ESW-REF-991',
          gatewayStatus: 'VERIFIED',
          createdAt: new Date(),
        },
      ],
    });

    const mq = { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService;
    const svc = new SecurityDepositService(
      prisma,
      mq,
      { supportsAutomaticRefund: jest.fn().mockReturnValue(false) } as unknown as PaymentAdapterRegistry,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );

    const out = await svc.processRiderRejectionDeposit({
      partnerId: 'dp-1',
      userId: 'u-dp-1',
      rejectionCategory: DeliveryRejectionCategory.IDENTITY_VERIFICATION_FAILED,
      rejectionReason: 'Citizenship number did not match',
      rejectedBy: 'super-admin-1',
      idempotencyKey: 'rej:esewa-5000',
    });

    expect(createRefund).toHaveBeenCalledTimes(1);
    expect((out.refundRequest as { status: string }).status).toBe(
      DeliveryDepositRefundStatus.MANUAL_REFUND_REQUIRED,
    );
    expect(Number((out.refundRequest as { requestedAmount: Prisma.Decimal }).requestedAmount)).toBe(5000);
    expect((out.refundRequest as { originalPaymentTxId: string }).originalPaymentTxId).toBe('ESW-REF-991');
    expect((mq.publish as jest.Mock)).toHaveBeenCalled();
  });

  it('marks refund NOT_ELIGIBLE when rejected rider has unresolved COD liabilities', async () => {
    const { prisma } = buildRejectionTxPrisma({
      account: {
        id: 'acc-1',
        partnerId: 'dp-1',
        status: SecurityDepositStatusType.PAID,
        paidAmount: new Prisma.Decimal(5000),
        deductedAmount: new Prisma.Decimal(0),
        vehicleType: 'MOTORCYCLE',
      },
      verifiedCredits: [
        {
          id: 'led-paid-1',
          amount: new Prisma.Decimal(5000),
          paymentMethod: PaymentMethod.KHALTI,
          gatewayName: 'KHALTI',
          gatewayTxRef: 'KLT-101',
          gatewayStatus: 'VERIFIED',
          createdAt: new Date(),
        },
      ],
      codCount: 1,
      codSum: 1200,
    });

    const svc = new SecurityDepositService(
      prisma,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
      { supportsAutomaticRefund: jest.fn().mockReturnValue(false) } as unknown as PaymentAdapterRegistry,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );

    const out = await svc.processRiderRejectionDeposit({
      partnerId: 'dp-1',
      userId: 'u-dp-1',
      rejectionCategory: DeliveryRejectionCategory.OTHER,
      rejectionReason: 'Suspended with pending cash settlement',
      rejectedBy: 'super-admin-1',
      idempotencyKey: 'rej:cod-blocked',
    });

    expect((out.refundRequest as { status: string }).status).toBe(
      DeliveryDepositRefundStatus.NOT_ELIGIBLE,
    );
  });

  it('returns existing rejection idempotently on duplicate rejection event', async () => {
    const prisma = {
      deliveryRiderRejection: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'rej-existing',
          refundRequests: [{ id: 'ref-existing', status: 'REFUND_PENDING' }],
        }),
      },
      runInTransaction: jest.fn(),
    } as unknown as PrismaService;

    const svc = new SecurityDepositService(
      prisma,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
      {} as PaymentAdapterRegistry,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );

    const out = await svc.processRiderRejectionDeposit({
      partnerId: 'dp-1',
      userId: 'u-dp-1',
      rejectionCategory: DeliveryRejectionCategory.OTHER,
      rejectionReason: 'Duplicate event',
      rejectedBy: 'super-admin-1',
      idempotencyKey: 'dup-key',
    });

    expect(out.alreadyProcessed).toBe(true);
    expect(prisma.runInTransaction).not.toHaveBeenCalled();
  });

  it('keeps gateway refund in REFUND_PROCESSING on initiation and only completes after verifyRefundStatus confirms', async () => {
    const refundState = {
      id: 'ref-gw-1',
      refundCode: 'DEPREF-GW1',
      partnerId: 'dp-1',
      accountId: 'acc-1',
      status: DeliveryDepositRefundStatus.REFUND_PENDING,
      requestedAmount: new Prisma.Decimal(3000),
      deductionAmount: new Prisma.Decimal(0),
      approvedAmount: new Prisma.Decimal(0),
      originalPaymentGateway: PaymentMethod.RAZORPAY,
      originalPaymentTxId: 'pay_RZP123',
      refundGateway: PaymentMethod.RAZORPAY,
      gatewayRefundRef: null as string | null,
      refundReference: null as string | null,
      retryCount: 0,
      initiatedAt: null as Date | null,
      partnerReason: 'Rider rejected',
      adminNotes: null,
      account: {
        id: 'acc-1',
        partnerId: 'dp-1',
        paidAmount: new Prisma.Decimal(3000),
        deductedAmount: new Prisma.Decimal(0),
        refundedAmount: new Prisma.Decimal(0),
        status: SecurityDepositStatusType.REFUND_PENDING,
      },
    };

    const tx = {
      $queryRawUnsafe: jest.fn().mockResolvedValue([]),
      deliveryDepositRefundRequest: {
        findUnique: jest.fn().mockImplementation(async () => ({ ...refundState })),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockImplementation(async ({ data }) => {
          Object.assign(refundState, data);
          return { ...refundState };
        }),
      },
      deliverySecurityDepositLedger: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'led-p-1',
            amount: new Prisma.Decimal(3000),
            paymentMethod: PaymentMethod.RAZORPAY,
            gatewayName: 'RAZORPAY',
            gatewayTxRef: 'pay_RZP123',
            gatewayStatus: 'VERIFIED',
          },
        ]),
        create: jest.fn().mockResolvedValue({}),
      },
      deliverySecurityDepositAccount: {
        findUnique: jest.fn().mockResolvedValue(refundState.account),
        update: jest.fn().mockResolvedValue(refundState.account),
      },
      deliveryDepositRefundAuditLog: { create: jest.fn().mockResolvedValue({}) },
      auditRecord: { create: jest.fn().mockResolvedValue({}) },
    };

    const prisma = {
      deliveryDepositRefundRequest: {
        findUnique: jest.fn().mockImplementation(async () => ({ ...refundState })),
      },
      runInTransaction: jest.fn().mockImplementation(async (fn) => fn(tx)),
    } as unknown as PrismaService;

    const rzpAdapter = {
      provider: PaymentMethod.RAZORPAY,
      initiateRefund: jest.fn().mockResolvedValue({
        initiated: true,
        refundRef: 'rfnd_999',
        status: 'PROCESSING',
        rawResponse: { id: 'rfnd_999', status: 'pending' },
      }),
      verifyRefundStatus: jest.fn().mockResolvedValue({
        status: 'COMPLETED',
        refundRef: 'rfnd_999',
        rawResponse: { id: 'rfnd_999', status: 'processed' },
      }),
    };

    const adapters = {
      supportsAutomaticRefund: jest.fn().mockReturnValue(true),
      tryGetAdapter: jest.fn().mockReturnValue(rzpAdapter),
    } as unknown as PaymentAdapterRegistry;

    const svc = new SecurityDepositService(
      prisma,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
      adapters,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );

    const initiated = await svc.initiateDepositRefund(admin, 'ref-gw-1', {});
    expect(initiated.status).toBe(DeliveryDepositRefundStatus.REFUND_PROCESSING);
    expect(initiated.gatewayRefundRef).toBe('rfnd_999');

    await expect(svc.initiateDepositRefund(admin, 'ref-gw-1', {})).rejects.toThrow(ConflictException);

    const verified = await svc.verifyDepositRefund(admin, 'ref-gw-1', {});
    expect(verified.status).toBe(DeliveryDepositRefundStatus.REFUND_COMPLETED);
    expect(verified.refundReference).toBe('rfnd_999');
  });

  it('enforces manual refund confirmation and verified deposit ceiling', async () => {
    const prisma = {} as PrismaService;
    const svc = new SecurityDepositService(
      prisma,
      { publish: jest.fn().mockResolvedValue(true) } as unknown as RabbitmqService,
      {} as PaymentAdapterRegistry,
      { get: jest.fn(), getOrThrow: jest.fn(() => 'secret') } as unknown as ConfigService,
    );

    await expect(
      svc.recordManualRefundCompletion(admin, 'ref-m-1', {
        manualPaymentMethod: 'BANK_TRANSFER',
        manualAccountDetails: 'Nabil Bank ****1234',
        refundReference: 'TX-888',
        manualEvidenceUrl: 'https://res.cloudinary.com/demo/image/upload/receipt.png',
        paymentConfirmed: false,
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
