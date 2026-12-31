import { DomainEventName } from '@app/event-contracts';
import { FinanceEventsConsumer } from './finance.events';

function build(alreadyHandled = false) {
  const prisma = {
    auditRecord: {
      findFirst: jest.fn().mockResolvedValue(alreadyHandled ? { id: 'a' } : null),
      create: jest.fn().mockResolvedValue({}),
    },
    vendorSuborder: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUnique: jest.fn().mockResolvedValue(null),
    },
  };
  const ledger = { scheduleSettlementForSuborder: jest.fn().mockResolvedValue({}) };
  const comp = { recordPartnerCompensationForDelivery: jest.fn().mockResolvedValue({}) };
  const consumer = new FinanceEventsConsumer(
    prisma as never,
    {} as never,
    ledger as never,
    comp as never,
  );
  return { prisma, ledger, comp, consumer };
}
const event = {
  eventId: 'e-1',
  eventName: DomainEventName.DELIVERY_COMPLETED,
  payload: { deliveryId: 'd-1', suborderId: 's-1', deliveryPartnerId: 'r-1' },
};

describe('FinanceEventsConsumer', () => {
  it('asks for a retry when settlement fails, but still pays the rider', async () => {
    const { prisma, ledger, comp, consumer } = build();
    ledger.scheduleSettlementForSuborder.mockRejectedValue(new Error('db down'));
    await expect(consumer.handleDeliveryEventDirect(event)).rejects.toThrow('db down');
    expect(comp.recordPartnerCompensationForDelivery).toHaveBeenCalled();
    expect(prisma.auditRecord.create).not.toHaveBeenCalled();
  });

  it('handles the same event only once', async () => {
    const { ledger, consumer } = build(true);
    expect(await consumer.handleDeliveryEventDirect(event)).toEqual({ duplicate: true });
    expect(ledger.scheduleSettlementForSuborder).not.toHaveBeenCalled();
  });
});
