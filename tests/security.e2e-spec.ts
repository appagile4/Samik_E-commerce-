import { Body, Controller, Get, INestApplication, Module, Post } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { IsEmail, IsString } from 'class-validator';
import request from 'supertest';
import {
  AuthenticationModule,
  CryptoSecurityUtil,
  InternalOnly,
  JwtAuthGuard,
  Public,
} from '@app/authentication';
import { AuthorizationModule, Permissions, RbacGuard, Roles } from '@app/authorization';
import { Permission, UserRole } from '@app/common';
import { AllExceptionsFilter } from '@app/exception-handling';
import { createGlobalValidationPipe, sanitizeMongoQuery } from '@app/validation';

class SecurityPayloadDto {
  @IsEmail()
  email!: string;

  @IsString()
  note!: string;
}

@Controller('security-probe')
class SecurityProbeController {
  @Public()
  @Get('public')
  publicPing() {
    return { ok: true };
  }

  @Get('customer-only')
  @Roles(UserRole.CUSTOMER)
  customerOnly() {
    return { ok: true };
  }

  @Get('admin-refunds')
  @Permissions(Permission.REFUNDS_APPROVE)
  adminRefunds() {
    return { approved: true };
  }

  @Get('delivery-only')
  @Roles(UserRole.DELIVERY_PARTNER)
  deliveryOnly() {
    return { ok: true };
  }

  @InternalOnly()
  @Get('internal-only')
  internalOnly() {
    return { internal: true };
  }

  @Public()
  @Post('validate')
  validateDto(@Body() dto: SecurityPayloadDto) {
    return dto;
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
      load: [
        () => ({
          JWT_ACCESS_SECRET: 'test-jwt-access-secret-min-32-characters',
          JWT_ACCESS_EXPIRY: '15m',
          INTERNAL_SERVICE_SECRET: 'test-internal-hmac-secret-123456',
        }),
      ],
    }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 30 }]),
    AuthenticationModule,
    AuthorizationModule,
  ],
  controllers: [SecurityProbeController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
class SecurityTestModule {}

describe('Security Controls & Standardized Error Contract (E2E)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  beforeAll(async () => {
    const modRef = await Test.createTestingModule({
      imports: [SecurityTestModule],
    }).compile();

    app = modRef.createNestApplication();
    app.useGlobalPipes(createGlobalValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    jwtService = modRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated access with standardized error payload', async () => {
    const res = await request(app.getHttpServer()).get('/security-probe/customer-only').expect(401);
    expect(res.body).toMatchObject({
      success: false,
      statusCode: 401,
      errorCode: 'UNAUTHORIZED',
    });
    expect(res.body.timestamp).toBeDefined();
  });

  it('rejects invalid or tampered JWT tokens', async () => {
    const res = await request(app.getHttpServer())
      .get('/security-probe/customer-only')
      .set('Authorization', 'Bearer tampered.jwt.token')
      .expect(401);
    expect(res.body.errorCode).toBe('INVALID_ACCESS_TOKEN');
  });

  it('blocks spoofed x-internal-user-context headers without valid HMAC signature', async () => {
    const spoofed = Buffer.from(
      JSON.stringify({ userId: 'hacker', role: UserRole.SUPER_ADMIN, permissions: [] }),
    ).toString('base64');

    await request(app.getHttpServer())
      .get('/security-probe/admin-refunds')
      .set('x-internal-user-context', spoofed)
      .set('x-internal-signature', 'invalid-sig')
      .expect(401);
  });

  it('accepts properly HMAC-signed gateway internal user context headers', async () => {
    const ctx = Buffer.from(
      JSON.stringify({
        userId: 'fin-1',
        email: 'fin@shopixo.com.np',
        role: UserRole.FINANCE_ADMIN,
        permissions: [],
      }),
    ).toString('base64');
    const sig = CryptoSecurityUtil.hmacHash(ctx, 'test-internal-hmac-secret-123456');

    await request(app.getHttpServer())
      .get('/security-probe/admin-refunds')
      .set('x-internal-user-context', ctx)
      .set('x-internal-signature', sig)
      .expect(200);
  });

  it('prevents vertical privilege escalation (Customer -> Admin Refunds)', async () => {
    const customerToken = await jwtService.signAsync(
      { userId: 'cust-1', email: 'c@example.np', role: UserRole.CUSTOMER, permissions: [] },
      { secret: 'test-jwt-access-secret-min-32-characters' },
    );

    const res = await request(app.getHttpServer())
      .get('/security-probe/admin-refunds')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
    expect(res.body.errorCode).toBe('FORBIDDEN_ROLE');
  });

  it('rejects unknown/malicious DTO fields with standardized VALIDATION_ERROR', async () => {
    const res = await request(app.getHttpServer())
      .post('/security-probe/validate')
      .send({ email: 'valid@example.com', note: 'hello', role: 'SUPER_ADMIN' })
      .expect(400);
    expect(res.body).toMatchObject({
      success: false,
      statusCode: 400,
      errorCode: 'VALIDATION_ERROR',
    });
  });

  it('sanitizes MongoDB operator injection payloads', () => {
    const dirty = { email: 'a@b.com', $where: '1==1', nested: { $ne: null, ok: 'yes' } };
    const clean = sanitizeMongoQuery(dirty);
    expect(clean).toEqual({ email: 'a@b.com', nested: { ok: 'yes' } });
  });

  it('rejects expired JWT tokens with 401', async () => {
    const expiredToken = await jwtService.signAsync(
      { userId: 'cust-1', email: 'c@example.np', role: UserRole.CUSTOMER, permissions: [] },
      { secret: 'test-jwt-access-secret-min-32-characters', expiresIn: '-10s' },
    );

    await request(app.getHttpServer())
      .get('/security-probe/customer-only')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);
  });

  it('enforces strict @Roles isolation including blocking SUPER_ADMIN on customer/delivery endpoints', async () => {
    const superAdminToken = await jwtService.signAsync(
      { userId: 'sa-1', email: 'sa@shopixo.np', role: UserRole.SUPER_ADMIN, permissions: [] },
      { secret: 'test-jwt-access-secret-min-32-characters' },
    );
    const staffAdminWithoutPermToken = await jwtService.signAsync(
      {
        userId: 'st-1',
        email: 'staff@shopixo.np',
        role: UserRole.STAFF_ADMIN,
        permissions: [Permission.ORDERS_MANAGE],
      },
      { secret: 'test-jwt-access-secret-min-32-characters' },
    );
    const staffAdminWithPermToken = await jwtService.signAsync(
      {
        userId: 'st-2',
        email: 'staff.refunds@shopixo.np',
        role: UserRole.STAFF_ADMIN,
        permissions: [Permission.REFUNDS_APPROVE],
      },
      { secret: 'test-jwt-access-secret-min-32-characters' },
    );

    await request(app.getHttpServer())
      .get('/security-probe/customer-only')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/security-probe/delivery-only')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(403);

    const staffRes = await request(app.getHttpServer())
      .get('/security-probe/admin-refunds')
      .set('Authorization', `Bearer ${staffAdminWithoutPermToken}`)
      .expect(403);
    expect(staffRes.body.errorCode).toBe('FORBIDDEN_PERMISSION');

    await request(app.getHttpServer())
      .get('/security-probe/admin-refunds')
      .set('Authorization', `Bearer ${staffAdminWithPermToken}`)
      .expect(200);
  });

  it('blocks gateway user requests to @InternalOnly() routes while permitting signed internal callers', async () => {
    const ctx = Buffer.from(
      JSON.stringify({
        userId: 'system-order-service',
        email: 'system@shopixo.internal',
        role: UserRole.SUPER_ADMIN,
        permissions: Object.values(Permission),
      }),
    ).toString('base64');
    const sig = CryptoSecurityUtil.hmacHash(ctx, 'test-internal-hmac-secret-123456');

    await request(app.getHttpServer())
      .get('/security-probe/internal-only')
      .set('x-internal-user-context', ctx)
      .set('x-internal-signature', sig)
      .expect(403);

    await request(app.getHttpServer())
      .get('/security-probe/internal-only')
      .set('x-internal-user-context', ctx)
      .set('x-internal-signature', sig)
      .set('x-internal-service-caller', 'order-service')
      .expect(200);
  });
});
