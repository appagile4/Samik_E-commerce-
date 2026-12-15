import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthenticationModule, JwtAuthGuard } from '@app/authentication';
import { AuthorizationModule, RbacGuard } from '@app/authorization';
import { createServiceHealthController } from '@app/common';
import { AppConfigModule } from '@app/config';
import { createStructuredLoggerModule } from '@app/logging';
import { MongodbModule } from '@app/mongodb';
import { MonitoringModule } from '@app/monitoring';
import { RabbitmqModule } from '@app/rabbitmq';
import { RedisModule } from '@app/redis';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { DeliveryAuthController } from './delivery-auth.controller';
import { DeliveryAuthService } from './delivery-auth.service';
import { RbacController } from './rbac.controller';
import { SellerAuthController } from './seller-auth.controller';
import { SellerAuthService } from './seller-auth.service';
import {
  AccountActivationToken,
  AccountActivationTokenSchema,
  OAuthAccount,
  OAuthAccountSchema,
  OtpVerification,
  OtpVerificationSchema,
  RolePermissionConfig,
  RolePermissionConfigSchema,
  User,
  UserSchema,
  UserSession,
  UserSessionSchema,
} from './schemas/identity.schemas';

const IdentityHealthController = createServiceHealthController('identity-service');

@Module({
  imports: [
    AppConfigModule,
    createStructuredLoggerModule('identity-service'),
    MonitoringModule,
    MongodbModule,
    RedisModule,
    RabbitmqModule,
    AuthenticationModule,
    AuthorizationModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: OAuthAccount.name, schema: OAuthAccountSchema },
      { name: OtpVerification.name, schema: OtpVerificationSchema },
      { name: UserSession.name, schema: UserSessionSchema },
      { name: RolePermissionConfig.name, schema: RolePermissionConfigSchema },
      { name: AccountActivationToken.name, schema: AccountActivationTokenSchema },
    ]),
  ],
  controllers: [
    IdentityHealthController,
    AuthController,
    DeliveryAuthController,
    SellerAuthController,
    RbacController,
  ],
  providers: [
    AuthService,
    DeliveryAuthService,
    SellerAuthService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
