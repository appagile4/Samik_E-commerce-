import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CompensationModelType, Prisma } from '@prisma/client';
import { RequestUserContext, UserRole } from '@app/common';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { CompensationAdsService } from './compensation-ads.service';
import { LedgerSettlementService } from './ledger-settlement.service';
import {
  CashfreePaymentAdapter,
  PaymentAdapterRegistry,
  PayuPaymentAdapter,
  RazorpayPaymentAdapter,
} from './payment-adapters.service';
import { PolicyGovernanceService } from './policy-governance.service';

describe('Marketplace Finance, Gateways, Compensation, Ads & Governance Engines', () => {
  const financeAdmin: RequestUserContext = {
    userId: 'admin-fin-1',
    email: 'finance@shopixo.com.np',
    role: UserRole.FINANCE_MANAGER,
    permissions: [],
  };

  it('rejects unbalanced double-entry journal postings (Debit must equal Credit)', async () => {
    const prisma = {
      ledgerTransaction: { findUnique: jest.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const svc = new LedgerSettlementService(
      prisma,
      { publish: jest.fn() } as unknown as RabbitmqService,
      {} as PaymentAdapterRegistry,
    );

    await expect(
      svc.recordDoubleEntry({
        eventType: 'ORDER_PAYMENT',
        referenceId: 'pay-1',
        idempotencyKey: 'unbalanced-1',
        description: 'Unbalanced journal test',
        lines: [
          {
            accountCode: 'ASSET_1',
            accountName: 'Cash',
            accountType: 'ASSET',
            debitAmount: '1000.00',
            creditAmount: '0.00',
            description: 'DR',
          },
          {
            accountCode: 'LIABILITY_1',
            accountName: 'Seller Payable',
            accountType: 'LIABILITY',
            debitAmount: '0.00',
            creditAmount: '900.00',
            description: 'CR mismatch',
          },
        ],
      }),
    ).rejects.toThrow('Unbalanced double-entry transaction');
  });

  it('fails closed when Razorpay / Cashfree / PayU merchant credentials are not configured', async () => {
    const cfg = {
      get: jest.fn().mockImplementation((_k: string, def = '') => def),
    } as unknown as ConfigService;

    const razorpay = new RazorpayPaymentAdapter(cfg);
    const cashfree = new CashfreePaymentAdapter(cfg);
    const payu = new PayuPaymentAdapter(cfg);

    await expect(
      razorpay.initiate({
        paymentId: 'p-1',
        orderNumber: 'SHP-1',
        amount: '500.00',
        currency: 'NPR',
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      cashfree.initiate({
        paymentId: 'p-2',
        orderNumber: 'SHP-2',
        amount: '500.00',
        currency: 'NPR',
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      payu.initiate({ paymentId: 'p-3', orderNumber: 'SHP-3', amount: '500.00', currency: 'NPR' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces refund role approval thresholds against high-value requests', async () => {
    const prisma = {
      refundApprovalRule: {
        findMany: jest.fn().mockResolvedValue([
          {
            name: 'SuperAdmin High Refund',
            minAmount: new Prisma.Decimal(0),
            maxAmount: new Prisma.Decimal(10000),
            requiredRole: UserRole.SUPER_ADMIN,
            autoApprove: false,
            isActive: true,
          },
        ]),
      },
    } as unknown as PrismaService;
    const svc = new LedgerSettlementService(
      prisma,
      { publish: jest.fn() } as unknown as RabbitmqService,
      {} as PaymentAdapterRegistry,
    );

    const lowStaff: RequestUserContext = {
      userId: 'staff-1',
      email: 'support@shopixo.com.np',
      role: UserRole.CUSTOMER_SUPPORT,
      permissions: [],
    };

    await expect(
      svc.executeRefundWithThreshold(lowStaff, {
        paymentId: 'p-9',
        amount: 5000,
        reason: 'Damaged product',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('calculates Delivery Compensation Models (A-G) including distance + peak + guarantee', async () => {
    const tx = {
      deliveryWallet: {
        upsert: jest.fn().mockResolvedValue({
          id: 'w-dp-1',
          availableBalance: new Prisma.Decimal(0),
          totalEarnings: new Prisma.Decimal(0),
          bonusEarnings: new Prisma.Decimal(0),
        }),
        update: jest.fn(),
      },
      deliveryEarning: {
        create: jest.fn().mockImplementation((arg: { data: Record<string, unknown> }) => arg.data),
      },
      deliveryLedgerEntry: { create: jest.fn() },
    };
    const prisma = {
      deliveryEarning: { findUnique: jest.fn().mockResolvedValue(null) },
      deliveryCompensationRule: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'comp-1',
          modelType: CompensationModelType.HYBRID,
          baseAmount: new Prisma.Decimal(40),
          perDeliveryAmount: new Prisma.Decimal(20),
          perKmRate: new Prisma.Decimal(10),
          waitingPerMinRate: new Prisma.Decimal(2),
          peakHourAllowance: new Prisma.Decimal(25),
          minGuaranteedAmount: new Prisma.Decimal(50),
          maxEarningCap: null,
        }),
      },
      deliveryIncentiveCampaign: { findMany: jest.fn().mockResolvedValue([]) },
      runInTransaction: jest.fn((fn: (c: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const svc = new CompensationAdsService(prisma, {
      publish: jest.fn(),
    } as unknown as RabbitmqService);

    const res = (await svc.recordPartnerCompensationForDelivery({
      partnerId: 'dp-1',
      deliveryId: 'del-101',
      suborderId: 'sub-101',
      distanceKm: 5,
      waitingMinutes: 5,
      isPeakHour: true,
    })) as {
      baseAmount: Prisma.Decimal;
      distanceAmount: Prisma.Decimal;
      bonusAmount: Prisma.Decimal;
      totalEarning: Prisma.Decimal;
    };

    // Base(40+20)=60 + Dist(5*10)=50 + Bonus(5*2 + 25)=35 => Total 145.00
    expect(Number(res.baseAmount)).toBe(60);
    expect(Number(res.distanceAmount)).toBe(50);
    expect(Number(res.bonusAmount)).toBe(35);
    expect(Number(res.totalEarning)).toBe(145);
  });

  it('blocks duplicate rapid clicks in Ad Engine and exhausts budget accurately', async () => {
    const campaign = {
      id: 'camp-1',
      adAccountId: 'adacc-1',
      vendorId: 'v-1',
      status: 'ACTIVE',
      billingModel: 'CPC',
      billingMode: 'PREPAID',
      bidAmount: new Prisma.Decimal(10),
      spentAmount: new Prisma.Decimal(95),
      todaySpend: new Prisma.Decimal(95),
      totalBudget: new Prisma.Decimal(100),
      dailyBudget: new Prisma.Decimal(100),
    };

    const tx = {
      adBillingEvent: { create: jest.fn() },
      adCampaign: { update: jest.fn() },
      adAccount: { update: jest.fn() },
    };
    const prisma = {
      adCampaign: { findUnique: jest.fn().mockResolvedValue(campaign), update: jest.fn() },
      adBillingEvent: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({ id: 'dup-click' })
          .mockResolvedValueOnce(null),
      },
      runInTransaction: jest.fn((fn: (c: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const svc = new CompensationAdsService(prisma, {
      publish: jest.fn(),
    } as unknown as RabbitmqService);

    const dup = await svc.recordAdEvent({
      campaignId: 'camp-1',
      eventType: 'CLICK',
      ip: '1.1.1.1',
    });
    expect(dup).toEqual({ recorded: false, fraudulent: true, reason: 'DUPLICATE_CLICK_WINDOW' });

    const valid = await svc.recordAdEvent({
      campaignId: 'camp-1',
      eventType: 'CLICK',
      ip: '2.2.2.2',
    });
    expect(valid).toEqual({ recorded: true, budgetExhausted: true });
  });

  it('enforces Four-Eyes Principle in Maker-Checker Governance (checker !== maker)', async () => {
    const prisma = {
      makerCheckerRequest: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'mc-1',
          makerId: financeAdmin.userId,
          status: 'PENDING',
        }),
      },
    } as unknown as PrismaService;
    const svc = new PolicyGovernanceService(prisma, {
      publish: jest.fn(),
    } as unknown as RabbitmqService);

    await expect(svc.reviewMakerCheckerRequest(financeAdmin, 'mc-1', 'APPROVED')).rejects.toThrow(
      ForbiddenException,
    );
  });
});
