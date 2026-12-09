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
import {
  CustomerAddress,
  CustomerAddressSchema,
  CustomerProfile,
  CustomerProfileSchema,
} from './schemas/user.schemas';
import { UserController } from './user.controller';
import { UserService } from './user.service';

const UserHealthController = createServiceHealthController('user-service');

@Module({
  imports: [
    AppConfigModule,
    createStructuredLoggerModule('user-service'),
    MonitoringModule,
    MongodbModule,
    AuthenticationModule,
    AuthorizationModule,
    MongooseModule.forFeature([
      { name: CustomerProfile.name, schema: CustomerProfileSchema },
      { name: CustomerAddress.name, schema: CustomerAddressSchema },
    ]),
  ],
  controllers: [UserHealthController, UserController],
  providers: [
    UserService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
