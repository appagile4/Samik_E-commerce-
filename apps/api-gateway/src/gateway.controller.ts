import {
  All,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Optional,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import axios, { type Method } from 'axios';
import type { Request, Response } from 'express';
import { CryptoSecurityUtil, isLoginToken, Public } from '@app/authentication';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { RedisService } from '@app/redis';
import { GATEWAY_ROUTE_TABLE, GatewayProxyService } from './gateway-proxy.service';

interface CachedSecurityState {
  role: string;
  permissions: string[];
  isActive: boolean;
  isSuspended: boolean;
  minIatSec: number;
  vendorId?: string;
  deliveryPartnerId?: string;
  employeeId?: string;
  supportDepartment?: string;
  supportRole?: string;
  ticketAccessScope?: string;
  bloggerId?: string;
  bloggerRole?: string;
  username?: string;
  assignedBlogCategories?: string[];
}

@ApiTags('API Gateway')
@Controller()
export class GatewayController {
  constructor(
    private readonly proxyService: GatewayProxyService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  @Public()
  @Get('api/v1/gateway/routes')
  @ApiOperation({ summary: 'List API Gateway v1 route directory' })
  getRoutes() {
    return {
      gatewayVersion: 'v1',
      region: 'NP',
      currency: 'NPR',
      timezone: 'Asia/Kathmandu',
      routes: GATEWAY_ROUTE_TABLE.map((r) => ({
        prefix: r.prefix,
        service: r.serviceName,
        requiresAuth: r.requiresAuth,
        publicPrefixes: r.publicPrefixes ?? [],
      })),
    };
  }

  @Public()
  @Get('api/v1/gateway/services-health')
  @ApiOperation({ summary: 'Aggregate upstream microservice health' })
  async servicesHealth(@Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const services = await this.proxyService.checkAllUpstreams();
    return { services, checkedAt: new Date().toISOString() };
  }

  private async verifyLiveUserSecurity(user: RequestUserContext): Promise<RequestUserContext> {
    if (!user.userId) {
      throw new UnauthorizedException({
        message: 'Your session could not be verified. Please sign in again.',
        errorCode: 'INVALID_ACCESS_TOKEN',
      });
    }

    if (this.redis) {
      try {
        if (user.sessionId) {
          const isRevoked = await this.redis.client.get(
            `auth:session:revoked:${user.sessionId}`,
          );
          if (isRevoked === '1') {
            throw new UnauthorizedException({
              message: 'Your session has expired. Please sign in again.',
              errorCode: 'SESSION_REVOKED',
            });
          }
        }

        const cached = await this.redis.getJson<CachedSecurityState>(
          `auth:user:security:${user.userId}`,
        );
        if (cached) {
          if (!cached.isActive || cached.isSuspended) {
            throw new ForbiddenException({
              message: 'Your account has been suspended or disabled. Please contact support.',
              errorCode: 'ACCOUNT_SUSPENDED',
            });
          }
          if (cached.role !== user.role) {
            throw new UnauthorizedException({
              message: 'Your account role changed. Please sign in again.',
              errorCode: 'SESSION_ROLE_CHANGED',
            });
          }
          if (user.iat && cached.minIatSec && user.iat < cached.minIatSec) {
            throw new UnauthorizedException({
              message: 'Your session has ended for security reasons. Please sign in again.',
              errorCode: 'SESSION_INVALIDATED',
            });
          }
          return {
            ...user,
            permissions: Array.isArray(cached.permissions) ? cached.permissions : user.permissions,
            vendorId: cached.vendorId ?? user.vendorId,
            deliveryPartnerId: cached.deliveryPartnerId ?? user.deliveryPartnerId,
            employeeId: cached.employeeId ?? user.employeeId,
            supportDepartment: cached.supportDepartment ?? user.supportDepartment,
            supportRole: cached.supportRole ?? user.supportRole,
            ticketAccessScope: cached.ticketAccessScope ?? user.ticketAccessScope,
            bloggerId: cached.bloggerId ?? user.bloggerId,
            bloggerRole: cached.bloggerRole ?? user.bloggerRole,
            username: cached.username ?? user.username,
            assignedBlogCategories: Array.isArray(cached.assignedBlogCategories)
              ? cached.assignedBlogCategories
              : user.assignedBlogCategories,
          };
        }
      } catch (err) {
        if (err instanceof UnauthorizedException || err instanceof ForbiddenException) {
          throw err;
        }
      }
    }

    // Fallback to live Identity DB session verification if Redis cache misses or is unavailable
    try {
      const identityUrl = this.configService.get<string>(
        'IDENTITY_SERVICE_URL',
        'http://localhost:3001',
      );
      const internalSecret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
      const systemCtx: RequestUserContext = {
        userId: 'api-gateway-verifier',
        email: 'gateway@shopixo.internal',
        role: UserRole.SUPER_ADMIN,
        permissions: Object.values(Permission),
      };
      const encoded = Buffer.from(JSON.stringify(systemCtx), 'utf8').toString('base64');
      const sig = CryptoSecurityUtil.hmacHash(encoded, internalSecret);
      const verifyRes = await axios.post<{
        data?: {
          valid: boolean;
          statusCode?: number;
          errorCode?: string;
          reason?: string;
          permissions?: string[];
          vendorId?: string;
          deliveryPartnerId?: string;
          employeeId?: string;
          supportDepartment?: string;
          supportRole?: string;
          ticketAccessScope?: string;
          bloggerId?: string;
          bloggerRole?: string;
          username?: string;
          assignedBlogCategories?: string[];
        };
      }>(
        `${identityUrl}/auth/internal/verify-session`,
        {
          userId: user.userId,
          sessionId: user.sessionId,
          role: user.role,
          iat: user.iat,
        },
        {
          headers: {
            'x-internal-user-context': encoded,
            'x-internal-signature': sig,
            'x-internal-service-caller': 'api-gateway',
          },
          timeout: 3500,
        },
      );
      const check = verifyRes.data?.data;
      if (check && !check.valid) {
        if (check.statusCode === 403) {
          throw new ForbiddenException({
            message: check.reason || 'Account is suspended or disabled',
            errorCode: check.errorCode || 'ACCOUNT_SUSPENDED',
          });
        }
        throw new UnauthorizedException({
          message: check.reason || 'Session is no longer valid. Please sign in again.',
          errorCode: check.errorCode || 'SESSION_INVALIDATED',
        });
      }
      if (check?.valid) {
        return {
          ...user,
          permissions: Array.isArray(check.permissions) ? check.permissions : user.permissions,
          vendorId: check.vendorId ?? user.vendorId,
          deliveryPartnerId: check.deliveryPartnerId ?? user.deliveryPartnerId,
          employeeId: check.employeeId ?? user.employeeId,
          supportDepartment: check.supportDepartment ?? user.supportDepartment,
          supportRole: check.supportRole ?? user.supportRole,
          ticketAccessScope: check.ticketAccessScope ?? user.ticketAccessScope,
          bloggerId: check.bloggerId ?? user.bloggerId,
          bloggerRole: check.bloggerRole ?? user.bloggerRole,
          username: check.username ?? user.username,
          assignedBlogCategories: Array.isArray(check.assignedBlogCategories)
            ? check.assignedBlogCategories
            : user.assignedBlogCategories,
        };
      }
    } catch (err) {
      if (err instanceof UnauthorizedException || err instanceof ForbiddenException) {
        throw err;
      }
    }

    // Neither Redis nor identity could confirm the session; a blocked user must not slip through
    throw new ServiceUnavailableException({
      message: 'We could not verify your session right now. Please try again in a moment.',
      errorCode: 'SESSION_CHECK_UNAVAILABLE',
    });
  }

  @Public()
  @ApiBearerAuth()
  @All('api/v1/*path')
  async proxy(@Req() req: Request & { id?: string }, @Res() res: Response) {
    const path = req.path;

    // Never allow external clients to hit internal microservice endpoints through gateway
    if (
      /^\/api\/v1\/[^/]+\/internal(\/|$)/i.test(path)
    ) {
      throw new ForbiddenException({
        message: 'This action cannot be accessed directly.',
        errorCode: 'INTERNAL_ENDPOINT_BLOCKED',
      });
    }

    const target = this.proxyService.resolveTarget(path);
    if (!target) {
      throw new NotFoundException({
        message: 'The requested service could not be found.',
        errorCode: 'GATEWAY_ROUTE_NOT_FOUND',
      });
    }

    let user: RequestUserContext | undefined;
    const authHeader = req.headers.authorization;
    const isPublic = this.proxyService.isPublicEndpoint(target, path, req.method);

    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      try {
        const decoded = await this.jwtService.verifyAsync<
          RequestUserContext & { sub?: string; iat?: number }
        >(token, { secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET') });
        if (!isLoginToken(decoded)) throw new Error('not an access token');
        user = {
          userId: decoded.userId || decoded.sub || '',
          email: decoded.email,
          role: decoded.role,
          permissions: Array.isArray(decoded.permissions) ? decoded.permissions : [],
          vendorId: decoded.vendorId,
          deliveryPartnerId: decoded.deliveryPartnerId,
          sessionId: decoded.sessionId,
          iat: decoded.iat,
          employeeId: decoded.employeeId,
          supportDepartment: decoded.supportDepartment,
          supportRole: decoded.supportRole,
          ticketAccessScope: decoded.ticketAccessScope,
          bloggerId: decoded.bloggerId,
          bloggerRole: decoded.bloggerRole,
          username: decoded.username,
          assignedBlogCategories: Array.isArray(decoded.assignedBlogCategories)
            ? decoded.assignedBlogCategories
            : undefined,
        };
      } catch {
        if (!isPublic) {
          throw new UnauthorizedException({
            message: 'Your session has expired. Please sign in again.',
            errorCode: 'INVALID_ACCESS_TOKEN',
          });
        }
      }

      if (user && !isPublic) {
        user = await this.verifyLiveUserSecurity(user);
      }
    } else if (!isPublic) {
      throw new UnauthorizedException({
        message: 'Please sign in to continue.',
        errorCode: 'UNAUTHORIZED',
      });
    }

    const requestId =
      req.id ||
      (Array.isArray(req.headers['x-request-id'])
        ? req.headers['x-request-id'][0]
        : req.headers['x-request-id']) ||
      '';

    const upstream = await this.proxyService.forwardRequest({
      target,
      method: req.method as Method,
      originalUrl: req.originalUrl,
      body: req.body,
      headers: req.headers as Record<string, string | string[] | undefined>,
      user,
      requestId,
      clientIp: req.ip,
    });

    for (const [k, v] of Object.entries(upstream.headers)) {
      res.setHeader(k, v);
    }
    if (upstream.status >= 300 && upstream.status < 400 && upstream.headers['location']) {
      return res.redirect(upstream.status, upstream.headers['location']);
    }
    res.status(upstream.status).send(upstream.data);
  }
}
