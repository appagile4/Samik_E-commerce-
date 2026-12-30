import { ConfigService } from '@nestjs/config';
import { UserRole } from '@app/common';
import { SellerOnboardingService } from './seller-onboarding.service';

describe('SellerOnboardingService identity lookup', () => {
  const user = { userId: 'u-2', email: 's2@test.np', role: UserRole.VENDOR, permissions: [] };
  const gatewayHeaders = {
    authorization: 'Bearer user-token',
    'x-internal-user-context': 'ctx',
    'x-internal-signature': 'sig',
  };
  const build = () => {
    const create = jest.fn().mockRejectedValue(new Error('stop here'));
    const none = {} as never;
    const service = new SellerOnboardingService(
      { findOne: jest.fn().mockResolvedValue(null), create } as never,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      { get: (_key: string, fallback?: string) => fallback } as unknown as ConfigService,
      none,
      none,
    );
    return { service, create };
  };
  afterEach(() => jest.restoreAllMocks());

  it('calls identity-service as a service, not with the token of the seller', async () => {
    const identity = { email: user.email, mobile: '+9779801112202', fullName: 'Seller Two' };
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue({ ok: true, json: async () => ({ data: identity }) } as never);
    const { service, create } = build();
    await expect(service.getOnboardingStatus(user, gatewayHeaders)).rejects.toThrow('stop here');
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers).not.toHaveProperty('authorization');
    expect(headers['x-internal-service-caller']).toBe('seller-service');
    expect(create.mock.calls[0][0].mobile).toBe('+9779801112202');
  });

  it('never saves a made-up mobile number when the lookup fails', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 403 } as never);
    const { service, create } = build();
    await expect(service.getOnboardingStatus(user, gatewayHeaders)).rejects.toMatchObject({
      response: { errorCode: 'SELLER_IDENTITY_UNAVAILABLE' },
    });
    expect(create).not.toHaveBeenCalled();
  });
});
