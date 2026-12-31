import { BadRequestException, ConflictException } from '@nestjs/common';
import { PaymentStatusType, Prisma } from '@prisma/client';
import { LedgerSettlementService } from './ledger-settlement.service';

const admin = { userId: 'admin-1', role: 'SUPER_ADMIN' } as never;
const money = (n: number) => new Prisma.Decimal(n);

function build(refundStatus: PaymentStatusType, refundedAmount = 0) {
  const tx = {
    paymentRefund: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'r-1',
        status: refundStatus,
        amount: money(300),
        suborderId: 'sub-1',
        payment: { id: 'p-1', amount: money(500), refundedAmount: money(refundedAmount) },
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    payment: { update: jest.fn() },
    vendorSuborder: { updateMany: jest.fn() },
    auditRecord: { create: jest.fn() },
  };
  const prisma = { runInTransaction: (fn: (t: typeof tx) => unknown) => fn(tx) };
  return { tx, service: new LedgerSettlementService(prisma as never, {} as never, {} as never) };
}

describe('pending customer refunds', () => {
  it.each([PaymentStatusType.REFUND_PENDING, PaymentStatusType.FAILED])(
    'records a %s refund that was paid by hand',
    async (status) => {
      const { tx, service } = build(status);
      await service.completePendingCustomerRefund(admin, 'r-1', 'BANK-77');

      const payment = tx.payment.update.mock.calls[0][0].data;
      expect(payment.refundedAmount.toString()).toBe('300');
      expect(payment.status).toBe(PaymentStatusType.PARTIALLY_REFUNDED);
      expect(tx.paymentRefund.update.mock.calls[0][0].data).toMatchObject({
        status: PaymentStatusType.REFUNDED,
        providerRef: 'BANK-77',
      });
    },
  );

  it('does not complete the same refund twice', async () => {
    const { tx, service } = build(PaymentStatusType.REFUNDED, 300);
    await expect(service.completePendingCustomerRefund(admin, 'r-1', 'BANK-77')).rejects.toThrow(
      ConflictException,
    );
    expect(tx.payment.update).not.toHaveBeenCalled();
  });

  it('never refunds more than was paid', async () => {
    const { service } = build(PaymentStatusType.FAILED, 400);
    await expect(service.completePendingCustomerRefund(admin, 'r-1', 'BANK-77')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('counts pending refunds when a new refund is requested', async () => {
    const prisma = {
      refundApprovalRule: { findMany: jest.fn().mockResolvedValue([]) },
      paymentRefund: {
        findUnique: jest.fn().mockResolvedValue(null),
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: money(500) } }),
      },
      payment: {
        findUnique: jest
          .fn()
          .mockResolvedValue({
            id: 'p-1',
            status: PaymentStatusType.PAID,
            amount: money(500),
            refundedAmount: money(0),
          }),
      },
    };
    const service = new LedgerSettlementService(prisma as never, {} as never, {} as never);
    await expect(
      service.executeRefundWithThreshold(admin, { paymentId: 'p-1', amount: 1, reason: 'x' }),
    ).rejects.toThrow('exceeds remaining');
  });

  it('refuses to refund a payment that was never made', async () => {
    const prisma = {
      refundApprovalRule: { findMany: jest.fn().mockResolvedValue([]) },
      paymentRefund: { findUnique: jest.fn().mockResolvedValue(null) },
      payment: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'p-1',
          provider: 'ESEWA',
          status: PaymentStatusType.PENDING,
          amount: money(500),
          refundedAmount: money(0),
        }),
      },
    };
    const service = new LedgerSettlementService(prisma as never, {} as never, {} as never);
    await expect(
      service.executeRefundWithThreshold(admin, { paymentId: 'p-1', amount: 1, reason: 'x' }),
    ).rejects.toThrow('Only paid');
  });
});
