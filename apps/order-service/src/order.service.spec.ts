import { SuborderStatusType } from '@prisma/client';
import { ALLOWED_SUBORDER_TRANSITIONS } from './order.service';

describe('Order Suborder State Machine', () => {
  it('enforces valid fulfillment progression and prevents invalid skips', () => {
    expect(ALLOWED_SUBORDER_TRANSITIONS[SuborderStatusType.PLACED]).toContain(
      SuborderStatusType.ACCEPTED,
    );
    expect(ALLOWED_SUBORDER_TRANSITIONS[SuborderStatusType.PLACED]).not.toContain(
      SuborderStatusType.DELIVERED,
    );
    expect(ALLOWED_SUBORDER_TRANSITIONS[SuborderStatusType.PROCESSING]).toContain(
      SuborderStatusType.READY_FOR_PICKUP,
    );
    expect(ALLOWED_SUBORDER_TRANSITIONS[SuborderStatusType.REFUNDED]).toHaveLength(0);
  });
});
