import { Injectable, ServiceUnavailableException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosRequestConfig, Method } from 'axios';
import { RequestUserContext } from '@app/common';
import { CryptoSecurityUtil } from '@app/authentication';

export interface RouteTarget {
  prefix: string;
  serviceName: string;
  envUrlKey: string;
  defaultUrl: string;
  requiresAuth: boolean;
  publicPrefixes?: string[];
}

/** Anyone may read these, but changing them needs a verified login. */
const READ_ONLY_PUBLIC_PREFIXES = new Set([
  '/api/v1/return-policies',
  '/api/v1/delivery/policies',
  '/api/v1/policies/published',
  '/api/v1/payments/gateways/active',
  '/api/v1/ads/pricing',
]);

export const GATEWAY_ROUTE_TABLE: RouteTarget[] = [
  {
    prefix: '/api/v1/auth',
    serviceName: 'identity-service',
    envUrlKey: 'IDENTITY_SERVICE_URL',
    defaultUrl: 'http://localhost:3001',
    requiresAuth: false,
  },
  {
    prefix: '/api/v1/rbac',
    serviceName: 'identity-service',
    envUrlKey: 'IDENTITY_SERVICE_URL',
    defaultUrl: 'http://localhost:3001',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/users',
    serviceName: 'user-service',
    envUrlKey: 'USER_SERVICE_URL',
    defaultUrl: 'http://localhost:3002',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/addresses',
    serviceName: 'user-service',
    envUrlKey: 'USER_SERVICE_URL',
    defaultUrl: 'http://localhost:3002',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/seller/register',
    serviceName: 'identity-service',
    envUrlKey: 'IDENTITY_SERVICE_URL',
    defaultUrl: 'http://localhost:3001',
    requiresAuth: false,
  },
  {
    prefix: '/api/v1/seller/verify-email',
    serviceName: 'identity-service',
    envUrlKey: 'IDENTITY_SERVICE_URL',
    defaultUrl: 'http://localhost:3001',
    requiresAuth: false,
  },
  {
    prefix: '/api/v1/seller/verify-mobile',
    serviceName: 'identity-service',
    envUrlKey: 'IDENTITY_SERVICE_URL',
    defaultUrl: 'http://localhost:3001',
    requiresAuth: false,
  },
  {
    prefix: '/api/v1/seller/verification-state',
    serviceName: 'identity-service',
    envUrlKey: 'IDENTITY_SERVICE_URL',
    defaultUrl: 'http://localhost:3001',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/seller',
    serviceName: 'seller-service',
    envUrlKey: 'SELLER_SERVICE_URL',
    defaultUrl: 'http://localhost:3003',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/vendors',
    serviceName: 'seller-service',
    envUrlKey: 'SELLER_SERVICE_URL',
    defaultUrl: 'http://localhost:3003',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/sellers',
    serviceName: 'seller-service',
    envUrlKey: 'SELLER_SERVICE_URL',
    defaultUrl: 'http://localhost:3003',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/products',
    serviceName: 'catalog-service',
    envUrlKey: 'CATALOG_SERVICE_URL',
    defaultUrl: 'http://localhost:3004',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/orders',
    serviceName: 'order-service',
    envUrlKey: 'ORDER_SERVICE_URL',
    defaultUrl: 'http://localhost:3006',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/returns',
    serviceName: 'order-service',
    envUrlKey: 'ORDER_SERVICE_URL',
    defaultUrl: 'http://localhost:3006',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/deliveries',
    serviceName: 'logistics-service',
    envUrlKey: 'LOGISTICS_SERVICE_URL',
    defaultUrl: 'http://localhost:3009',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/logistics',
    serviceName: 'logistics-service',
    envUrlKey: 'LOGISTICS_SERVICE_URL',
    defaultUrl: 'http://localhost:3009',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/delivery-partners',
    serviceName: 'logistics-service',
    envUrlKey: 'LOGISTICS_SERVICE_URL',
    defaultUrl: 'http://localhost:3009',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/warehouses',
    serviceName: 'logistics-service',
    envUrlKey: 'LOGISTICS_SERVICE_URL',
    defaultUrl: 'http://localhost:3009',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/finance',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/ads',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/policies',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/maker-checker',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/return-policies',
    serviceName: 'order-service',
    envUrlKey: 'ORDER_SERVICE_URL',
    defaultUrl: 'http://localhost:3006',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/replacements',
    serviceName: 'order-service',
    envUrlKey: 'ORDER_SERVICE_URL',
    defaultUrl: 'http://localhost:3006',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/delivery-partner-applications',
    serviceName: 'logistics-service',
    envUrlKey: 'LOGISTICS_SERVICE_URL',
    defaultUrl: 'http://localhost:3009',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/notifications',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/notification-templates',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/admin/support',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/support-ops',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/support-ops/kb/public', '/api/v1/support-ops/departments/public'],
  },
  {
    prefix: '/api/v1/blog',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/blog/public'],
  },
  {
    prefix: '/api/v1/finance',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/logistics',
    serviceName: 'logistics-service',
    envUrlKey: 'LOGISTICS_SERVICE_URL',
    defaultUrl: 'http://localhost:3009',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/stores',
    serviceName: 'seller-service',
    envUrlKey: 'SELLER_SERVICE_URL',
    defaultUrl: 'http://localhost:3003',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/stores/public'],
  },
  {
    prefix: '/api/v1/catalog',
    serviceName: 'catalog-service',
    envUrlKey: 'CATALOG_SERVICE_URL',
    defaultUrl: 'http://localhost:3004',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/catalog/public'],
  },
  {
    prefix: '/api/v1/products',
    serviceName: 'catalog-service',
    envUrlKey: 'CATALOG_SERVICE_URL',
    defaultUrl: 'http://localhost:3004',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/products/public'],
  },
  {
    prefix: '/api/v1/categories',
    serviceName: 'catalog-service',
    envUrlKey: 'CATALOG_SERVICE_URL',
    defaultUrl: 'http://localhost:3004',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/categories/public'],
  },
  {
    prefix: '/api/v1/brands',
    serviceName: 'catalog-service',
    envUrlKey: 'CATALOG_SERVICE_URL',
    defaultUrl: 'http://localhost:3004',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/brands/public'],
  },
  {
    prefix: '/api/v1/cart',
    serviceName: 'commerce-service',
    envUrlKey: 'COMMERCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3005',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/wishlist',
    serviceName: 'commerce-service',
    envUrlKey: 'COMMERCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3005',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/checkout',
    serviceName: 'commerce-service',
    envUrlKey: 'COMMERCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3005',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/promotions',
    serviceName: 'commerce-service',
    envUrlKey: 'COMMERCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3005',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/promotions/public'],
  },
  {
    prefix: '/api/v1/settings',
    serviceName: 'commerce-service',
    envUrlKey: 'COMMERCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3005',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/settings/public'],
  },
  {
    prefix: '/api/v1/orders',
    serviceName: 'order-service',
    envUrlKey: 'ORDER_SERVICE_URL',
    defaultUrl: 'http://localhost:3006',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/returns',
    serviceName: 'order-service',
    envUrlKey: 'ORDER_SERVICE_URL',
    defaultUrl: 'http://localhost:3006',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/return-policies',
    serviceName: 'order-service',
    envUrlKey: 'ORDER_SERVICE_URL',
    defaultUrl: 'http://localhost:3006',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/return-policies'],
  },
  {
    prefix: '/api/v1/replacements',
    serviceName: 'order-service',
    envUrlKey: 'ORDER_SERVICE_URL',
    defaultUrl: 'http://localhost:3006',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/inventory',
    serviceName: 'inventory-service',
    envUrlKey: 'INVENTORY_SERVICE_URL',
    defaultUrl: 'http://localhost:3007',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/payments',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/payments/webhooks', '/api/v1/payments/gateways/active'],
  },
  {
    prefix: '/api/v1/ads',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/ads/pricing', '/api/v1/ads/events/track'],
  },
  {
    prefix: '/api/v1/policies',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/policies/published'],
  },
  {
    prefix: '/api/v1/wallets',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/payouts',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/commissions',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/fare-rules',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery/auth',
    serviceName: 'identity-service',
    envUrlKey: 'IDENTITY_SERVICE_URL',
    defaultUrl: 'http://localhost:3001',
    requiresAuth: true,
    publicPrefixes: [
      '/api/v1/delivery/auth/register',
      '/api/v1/delivery/auth/send-otp',
      '/api/v1/delivery/auth/verify-otp',
      '/api/v1/delivery/auth/login',
      '/api/v1/delivery/auth/refresh',
      '/api/v1/delivery/auth/forgot-password',
      '/api/v1/delivery/auth/reset-password',
    ],
  },
  {
    prefix: '/api/v1/delivery/security-deposit',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery/wallets',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery/wallet',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery/earnings',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery/payouts',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery/cod',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery/incentives',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery/compensation-rules',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery/policies',
    serviceName: 'finance-service',
    envUrlKey: 'FINANCE_SERVICE_URL',
    defaultUrl: 'http://localhost:3008',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/delivery/policies'],
  },
  {
    prefix: '/api/v1/delivery/notifications',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery/devices',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery/support',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/delivery/support/kb'],
  },
  {
    prefix: '/api/v1/delivery-partners',
    serviceName: 'logistics-service',
    envUrlKey: 'LOGISTICS_SERVICE_URL',
    defaultUrl: 'http://localhost:3009',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/delivery',
    serviceName: 'logistics-service',
    envUrlKey: 'LOGISTICS_SERVICE_URL',
    defaultUrl: 'http://localhost:3009',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/zones',
    serviceName: 'logistics-service',
    envUrlKey: 'LOGISTICS_SERVICE_URL',
    defaultUrl: 'http://localhost:3009',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/zones/public'],
  },
  {
    prefix: '/api/v1/deliveries',
    serviceName: 'logistics-service',
    envUrlKey: 'LOGISTICS_SERVICE_URL',
    defaultUrl: 'http://localhost:3009',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/dispatch',
    serviceName: 'logistics-service',
    envUrlKey: 'LOGISTICS_SERVICE_URL',
    defaultUrl: 'http://localhost:3009',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/notifications',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/notifications/push/capabilities'],
  },
  {
    prefix: '/api/v1/reviews',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/reviews/public'],
  },
  {
    prefix: '/api/v1/questions',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
    publicPrefixes: ['/api/v1/questions/public'],
  },
  {
    prefix: '/api/v1/support',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/analytics',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/media',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/audit-logs',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: true,
  },
  {
    prefix: '/api/v1/newsletter',
    serviceName: 'engagement-service',
    envUrlKey: 'ENGAGEMENT_SERVICE_URL',
    defaultUrl: 'http://localhost:3010',
    requiresAuth: false,
  },
];

@Injectable()
export class GatewayProxyService {
  private readonly logger = new Logger(GatewayProxyService.name);
  private readonly failureCounters = new Map<string, { failures: number; openUntil: number }>();

  constructor(private readonly configService: ConfigService) {}

  resolveTarget(path: string): RouteTarget | undefined {
    return GATEWAY_ROUTE_TABLE.find(
      (entry) => path === entry.prefix || path.startsWith(`${entry.prefix}/`),
    );
  }

  isPublicEndpoint(target: RouteTarget, path: string, method = 'GET'): boolean {
    const protectedAuthPaths = [
      '/api/v1/auth/me',
      '/api/v1/auth/sessions',
      '/api/v1/auth/logout',
      '/api/v1/auth/logout-all',
      '/api/v1/auth/password/change',
      '/api/v1/auth/password/setup',
      '/api/v1/auth/internal',
    ];
    if (protectedAuthPaths.some((p) => path === p || path.startsWith(`${p}/`))) {
      return false;
    }
    if (!target.requiresAuth) return true;
    const isRead = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
    return (target.publicPrefixes ?? []).some(
      (pub) =>
        (path === pub || path.startsWith(`${pub}/`)) &&
        (isRead || !READ_ONLY_PUBLIC_PREFIXES.has(pub)),
    );
  }

  async forwardRequest(params: {
    target: RouteTarget;
    method: Method;
    originalUrl: string;
    body: unknown;
    headers: Record<string, string | string[] | undefined>;
    user?: RequestUserContext;
    requestId: string;
    clientIp?: string;
  }): Promise<{ status: number; data: unknown; headers: Record<string, string> }> {
    const { target, method, originalUrl, body, headers, user, requestId, clientIp } = params;
    const circuit = this.failureCounters.get(target.serviceName);
    if (circuit && circuit.openUntil > Date.now()) {
      throw new ServiceUnavailableException({
        message: 'This service is temporarily unavailable. Please try again in a moment.',
        errorCode: 'UPSTREAM_CIRCUIT_OPEN',
      });
    }

    const baseUrl = this.configService.get<string>(target.envUrlKey, target.defaultUrl);
    const upstreamPath = originalUrl.replace(/^\/api\/v1/, '');
    const url = `${baseUrl}${upstreamPath}`;

    const outgoingHeaders: Record<string, string> = {
      'x-request-id': requestId,
    };
    if (clientIp) {
      outgoingHeaders['x-forwarded-for'] = clientIp;
    }

    if (headers['content-type']) {
      outgoingHeaders['content-type'] = String(headers['content-type']);
    }
    if (headers['x-idempotency-key']) {
      outgoingHeaders['x-idempotency-key'] = String(headers['x-idempotency-key']);
    }
    if (headers['authorization']) {
      outgoingHeaders['authorization'] = String(headers['authorization']);
    }
    if (headers['origin']) {
      outgoingHeaders['origin'] = String(headers['origin']);
    }
    if (headers['referer']) {
      outgoingHeaders['referer'] = String(headers['referer']);
    }
    if (user) {
      const encoded = Buffer.from(JSON.stringify(user), 'utf8').toString('base64');
      const secret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
      outgoingHeaders['x-internal-user-context'] = encoded;
      outgoingHeaders['x-internal-signature'] = CryptoSecurityUtil.hmacHash(encoded, secret);
    }

    const config: AxiosRequestConfig = {
      url,
      method,
      headers: outgoingHeaders,
      data: method === 'GET' || method === 'HEAD' ? undefined : body,
      timeout: 15000,
      maxRedirects: 0,
      validateStatus: () => true,
    };

    try {
      const response = await axios.request(config);
      // Our own services label every error they raise; a bare 502-504 means the service is unwell
      const answeredByApp = Boolean(
        (response.data as { errorCode?: unknown } | null | undefined)?.errorCode,
      );
      if ([502, 503, 504].includes(response.status) && !answeredByApp) {
        this.recordFailure(target.serviceName);
      } else {
        this.failureCounters.delete(target.serviceName);
      }
      const responseHeaders: Record<string, string> = {};
      if (response.headers['content-type']) {
        responseHeaders['content-type'] = String(response.headers['content-type']);
      }
      if (response.headers['location']) {
        responseHeaders['location'] = String(response.headers['location']);
      }
      return {
        status: response.status,
        data: response.data,
        headers: responseHeaders,
      };
    } catch (err) {
      this.recordFailure(target.serviceName);
      this.logger.error(`Proxy error to ${target.serviceName}: ${(err as Error).message}`);
      throw new ServiceUnavailableException({
        message: 'Unable to reach this service right now. Please try again shortly.',
        errorCode: 'BAD_GATEWAY',
      });
    }
  }

  private recordFailure(serviceName: string): void {
    const failures = (this.failureCounters.get(serviceName)?.failures ?? 0) + 1;
    const openUntil = failures >= 5 ? Date.now() + 15000 : 0;
    this.failureCounters.set(serviceName, { failures, openUntil });
  }

  async checkAllUpstreams() {
    const uniqueServices = new Map<string, string>();
    for (const entry of GATEWAY_ROUTE_TABLE) {
      if (!uniqueServices.has(entry.serviceName)) {
        uniqueServices.set(
          entry.serviceName,
          this.configService.get<string>(entry.envUrlKey, entry.defaultUrl),
        );
      }
    }

    const checks = await Promise.all(
      Array.from(uniqueServices.entries()).map(async ([service, baseUrl]) => {
        const checkedAt = new Date().toISOString();
        try {
          const res = await axios.get(`${baseUrl}/health`, {
            timeout: 2500,
            headers: {
              'Cache-Control': 'no-cache, no-store',
              Pragma: 'no-cache',
            },
          });
          return {
            service,
            status: res.status === 200 ? 'UP' : 'DEGRADED',
            checkedAt,
          };
        } catch {
          return { service, status: 'DOWN', checkedAt };
        }
      }),
    );

    return checks;
  }
}
