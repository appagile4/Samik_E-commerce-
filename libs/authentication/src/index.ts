import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Global,
  Injectable,
  Module,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { RequestUserContext } from '@app/common';
import { CryptoSecurityUtil } from './crypto-security.util';

export * from './crypto-security.util';
export * from './internal-client';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** On a @Public() route: still fill @CurrentUser() when the caller happens to be signed in. */
export const OPTIONAL_AUTH_KEY = 'optionalAuth';
export const OptionalAuth = () => SetMetadata(OPTIONAL_AUTH_KEY, true);

export const IS_INTERNAL_CALL_KEY = 'isInternalServiceOnly';
export const InternalOnly = () => SetMetadata(IS_INTERNAL_CALL_KEY, true);

export const CurrentUser = createParamDecorator(
  (data: keyof RequestUserContext | undefined, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest<Request & { user?: RequestUserContext }>();
    const user = req.user;
    return data ? user?.[data] : user;
  },
);

/** True for a normal login token, false for single-purpose ones such as a password reset. */
export function isLoginToken(payload: { purpose?: unknown; role?: unknown }): boolean {
  return payload.purpose === undefined && typeof payload.role === 'string' && payload.role !== '';
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      const optionalAuth = this.reflector.getAllAndOverride<boolean>(OPTIONAL_AUTH_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      // No login is fine here. An expired one is still a 401, so the client refreshes it and retries
      // instead of being treated as signed out.
      const { headers } = context.switchToHttp().getRequest<Request>();
      if (optionalAuth && headers.authorization?.startsWith('Bearer ')) {
        return this.authenticate(context);
      }
      return true;
    }
    return this.authenticate(context);
  }

  private async authenticate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<
      Request & { user?: RequestUserContext; isInternalServiceCall?: boolean }
    >();
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      try {
        const payload = await this.jwtService.verifyAsync<
          RequestUserContext & { sub?: string; iat?: number }
        >(token, { secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET') });
        // Password reset and sign-up tokens share the secret but are not logins
        if (!isLoginToken(payload)) throw new Error('not an access token');
        req.user = {
          userId: payload.userId || payload.sub || '',
          email: payload.email,
          role: payload.role,
          permissions: Array.isArray(payload.permissions) ? payload.permissions : [],
          vendorId: payload.vendorId,
          deliveryPartnerId: payload.deliveryPartnerId,
          sessionId: payload.sessionId,
          iat: payload.iat,
          employeeId: payload.employeeId,
          supportDepartment: payload.supportDepartment,
          supportRole: payload.supportRole,
          ticketAccessScope: payload.ticketAccessScope,
          bloggerId: payload.bloggerId,
          bloggerRole: payload.bloggerRole,
          username: payload.username,
          assignedBlogCategories: Array.isArray(payload.assignedBlogCategories)
            ? payload.assignedBlogCategories
            : undefined,
        };
        return true;
      } catch {
        throw new UnauthorizedException({
          message: 'Your session has expired. Please sign in again.',
          errorCode: 'INVALID_ACCESS_TOKEN',
        });
      }
    }

    // Internal signed gateway-to-service / service-to-service trust header fallback (prevents spoofing)
    const contextHeader = req.headers['x-internal-user-context'];
    const sigHeader = req.headers['x-internal-signature'];
    const callerServiceHeader = req.headers['x-internal-service-caller'];
    if (typeof contextHeader === 'string' && typeof sigHeader === 'string') {
      const internalSecret = this.configService.getOrThrow<string>('INTERNAL_SERVICE_SECRET');
      if (CryptoSecurityUtil.verifyHmacHash(contextHeader, internalSecret, sigHeader)) {
        req.user = JSON.parse(
          Buffer.from(contextHeader, 'base64').toString('utf8'),
        ) as RequestUserContext;
        if (typeof callerServiceHeader === 'string' && callerServiceHeader.trim().length > 0) {
          req.isInternalServiceCall = true;
        }
        return true;
      }
    }

    throw new UnauthorizedException({
      message: 'Please sign in to continue.',
      errorCode: 'UNAUTHORIZED',
    });
  }
}

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: { expiresIn: config.get<string>('JWT_ACCESS_EXPIRY', '15m') as '15m' },
      }),
    }),
  ],
  providers: [JwtAuthGuard],
  exports: [JwtModule, JwtAuthGuard],
})
export class AuthenticationModule {}
