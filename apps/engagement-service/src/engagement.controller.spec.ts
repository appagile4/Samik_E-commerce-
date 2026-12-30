import { EngagementController } from './engagement.controller';

describe('EngagementController support tickets', () => {
  const user = { userId: 'c-1' } as never;
  const build = (assertOrderNumberExists: jest.Mock) => {
    const createTicket = jest.fn().mockResolvedValue({ id: 't-1' });
    const controller = new EngagementController(
      { createTicket } as never,
      { assertOrderNumberExists } as never,
    );
    return { controller, createTicket };
  };

  it('does not create a ticket for an order that does not exist', async () => {
    const check = jest.fn().mockRejectedValue(new Error('not found'));
    const { controller, createTicket } = build(check);
    await expect(
      controller.createTicket(user, { orderId: ' INVALID-000 ' } as never),
    ).rejects.toThrow('not found');
    expect(check).toHaveBeenCalledWith(user, 'INVALID-000');
    expect(createTicket).not.toHaveBeenCalled();
  });

  it('skips the check when no order is given', async () => {
    const check = jest.fn();
    const { controller, createTicket } = build(check);
    await controller.createTicket(user, {} as never);
    expect(check).not.toHaveBeenCalled();
    expect(createTicket).toHaveBeenCalled();
  });
});
