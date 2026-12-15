import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, SecurityDepositStatusType } from '@prisma/client';
import { PaymentMethod, RequestUserContext, UserRole } from '@app/common';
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
});
