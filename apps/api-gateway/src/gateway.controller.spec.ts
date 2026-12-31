import axios from 'axios';
import { GatewayController } from './gateway.controller';

jest.mock('axios');

function build(claims: Record<string, unknown>) {
  const forwardRequest = jest.fn();
  const controller = new GatewayController(
    { resolveTarget: () => ({}), isPublicEndpoint: () => false, forwardRequest } as never,
    { verifyAsync: () => Promise.resolve(claims) } as never,
    { get: (_k: string, d: unknown) => d, getOrThrow: () => 'secret' } as never,
  );
  const call = (path = '/api/v1/orders/my') =>
    controller.proxy(
      { path, method: 'GET', headers: { authorization: 'Bearer t' } } as never,
      {} as never,
    );
  return { call, forwardRequest };
}

describe('GatewayController', () => {
  beforeEach(() => {
    (axios.post as jest.Mock).mockRejectedValue(new Error('identity down'));
  });

  it('refuses the request when the session cannot be checked', async () => {
    const { call, forwardRequest } = build({ userId: 'u', role: 'CUSTOMER' });
    await expect(call()).rejects.toMatchObject({ status: 503 });
    expect(forwardRequest).not.toHaveBeenCalled();
  });

  it('does not accept a password reset token as a login', async () => {
    const { call } = build({ userId: 'u', role: 'CUSTOMER', purpose: 'PASSWORD_RESET' });
    await expect(call()).rejects.toMatchObject({ status: 401 });
  });

  it('blocks every internal path', async () => {
    const { call } = build({});
    await expect(call('/api/v1/products/internal/pricing')).rejects.toMatchObject({ status: 403 });
  });
});
