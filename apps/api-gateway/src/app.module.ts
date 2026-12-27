import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { AuthenticationModule, JwtAuthGuard } from '@app/authentication';
import { AuthorizationModule, RbacGuard } from '@app/authorization';
import { createServiceHealthController } from '@app/common';
import { AppConfigModule } from '@app/config';
import { createStructuredLoggerModule } from '@app/logging';
import { MonitoringModule } from '@app/monitoring';
import { RedisModule } from '@app/redis';
import { GatewayController } from './gateway.controller';
import { GatewayProxyService } from './gateway-proxy.service';

const GatewayHealthController = createServiceHealthController('api-gateway');

@Module({
  imports: [
    AppConfigModule,
    createStructuredLoggerModule('api-gateway'),
    MonitoringModule,
    RedisModule,
    AuthenticationModule,
    AuthorizationModule,
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        errorMessage: 'Too many requests right now. Please wait a moment and try again.',
        throttlers: [
          {
            ttl: config.get<number>('RATE_LIMIT_TTL_SECONDS', 60) * 1000,
            limit: config.get<number>('RATE_LIMIT_MAX_REQUESTS', 120),
          },
        ],
      }),
    }),
  ],
  controllers: [GatewayHealthController, GatewayController],
  providers: [
    GatewayProxyService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
