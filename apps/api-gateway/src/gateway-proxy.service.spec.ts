import { ConfigService } from '@nestjs/config';
import { GatewayProxyService } from './gateway-proxy.service';

describe('GatewayProxyService', () => {
  const config = {
    get: jest.fn((_k: string, d: string) => d),
  } as unknown as ConfigService;

  const service = new GatewayProxyService(config);

  it('routes /api/v1 prefixes to the right microservice and identifies public endpoints', () => {
    const authTarget = service.resolveTarget('/api/v1/auth/email/otp/request');
    expect(authTarget?.serviceName).toBe('identity-service');
    expect(service.isPublicEndpoint(authTarget!, '/api/v1/auth/email/otp/request')).toBe(true);

    const customerLoginTarget = service.resolveTarget('/api/v1/auth/customer/login');
    expect(customerLoginTarget?.serviceName).toBe('identity-service');
    expect(service.isPublicEndpoint(customerLoginTarget!, '/api/v1/auth/customer/login')).toBe(
      true,
    );

    const authMeTarget = service.resolveTarget('/api/v1/auth/me');
    expect(service.isPublicEndpoint(authMeTarget!, '/api/v1/auth/me')).toBe(false);

    const authLogoutTarget = service.resolveTarget('/api/v1/auth/logout');
    expect(service.isPublicEndpoint(authLogoutTarget!, '/api/v1/auth/logout')).toBe(false);

    const authInternalTarget = service.resolveTarget('/api/v1/auth/internal/verify-session');
    expect(service.isPublicEndpoint(authInternalTarget!, '/api/v1/auth/internal/verify-session')).toBe(
      false,
    );

    const orderTarget = service.resolveTarget('/api/v1/orders');
    expect(orderTarget?.serviceName).toBe('order-service');
    expect(service.isPublicEndpoint(orderTarget!, '/api/v1/orders')).toBe(false);

    const webhookTarget = service.resolveTarget('/api/v1/payments/webhooks/ESEWA');
    expect(webhookTarget?.serviceName).toBe('finance-service');
    expect(service.isPublicEndpoint(webhookTarget!, '/api/v1/payments/webhooks/ESEWA')).toBe(true);
  });

  it('lets visitors read return policies but not write them', () => {
    const path = '/api/v1/return-policies';
    const target = service.resolveTarget(path)!;
    expect(service.isPublicEndpoint(target, path, 'GET')).toBe(true);
    expect(service.isPublicEndpoint(target, path, 'POST')).toBe(false);
  });
});
