import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { PaymentStatusType, Prisma, WithdrawalStatusType } from '@prisma/client';
import { PaymentMethod, RequestUserContext, UserRole } from '@app/common';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { DeliveryFareEngine } from './delivery-fare.engine';
import { FinanceService } from './finance.service';
import { PaymentAdapterRegistry } from './payment-adapters.service';

describe('FinanceService (Idempotency, Refunds & Duplicate Payout Prevention)', () => {
  const admin: RequestUserContext = {
    userId: 'admin-1',
    email: 'fin@shopixo.com.np',
    role: UserRole.FINANCE_ADMIN,
    permissions: [],
  };

  it('rejects invalid webhook signatures and short-circuits duplicate processed webhooks', async () => {
    const prisma = {
      paymentWebhook: { findUnique: jest.fn().mockResolvedValue({ processed: true }) },
    } as unknown as PrismaService;

    const adapters = {
      getAdapter: jest.fn().mockReturnValue({
        verifyWebhookSignature: jest.fn().mockReturnValueOnce(false).mockReturnValueOnce(true),
      }),
    } as unknown as PaymentAdapterRegistry;

    const service = new FinanceService(
      prisma,
      { publish: jest.fn() } as unknown as RabbitmqService,
      adapters,
      new DeliveryFareEngine(),
    );

    await expect(
      service.handleWebhook(PaymentMethod.ESEWA, { transaction_uuid: 'tx-1' }),
    ).rejects.toThrow(ForbiddenException);

    const dup = await service.handleWebhook(PaymentMethod.ESEWA, { transaction_uuid: 'tx-1' });
    expect(dup).toEqual({ duplicate: true, eventKey: 'ESEWA:tx-1' });
  });

  it('prevents excessive refund amount beyond remaining paid balance', async () => {
    const tx = {
      paymentRefund: { findUnique: jest.fn().mockResolvedValue(null) },
      payment: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'pay-1',
          status: PaymentStatusType.PAID,
          amount: new Prisma.Decimal('1000.00'),
          refundedAmount: new Prisma.Decimal('400.00'),
        }),
      },
    };
    const prisma = {
      paymentRefund: { findUnique: jest.fn().mockResolvedValue(null) },
      runInTransaction: jest.fn((fn: (c: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const service = new FinanceService(
      prisma,
      { publish: jest.fn() } as unknown as RabbitmqService,
      {} as PaymentAdapterRegistry,
      new DeliveryFareEngine(),
    );

    await expect(
      service.approveRefund(admin, { paymentId: 'pay-1', amount: 700, reason: 'Damaged item' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents duplicate payout execution on already PAID vendor withdrawal', async () => {
    const tx = {
      vendorWithdrawal: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'w-1',
          status: WithdrawalStatusType.PAID,
        }),
      },
    };
    const prisma = {
      runInTransaction: jest.fn((fn: (c: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const service = new FinanceService(
      prisma,
      { publish: jest.fn() } as unknown as RabbitmqService,
      {} as PaymentAdapterRegistry,
      new DeliveryFareEngine(),
    );

    await expect(service.approveVendorWithdrawalPayout(admin, 'w-1')).rejects.toThrow(
      ConflictException,
    );
  });
});
