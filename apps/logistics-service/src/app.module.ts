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
import { LogisticsController } from './logistics.controller';
import { LogisticsEventsConsumer } from './logistics.events';
import { LogisticsService } from './logistics.service';
import { PartnerPortalService } from './partner-portal.service';
import {
  DeliveryJob,
  DeliveryJobSchema,
  DeliveryPartner,
  DeliveryPartnerApplication,
  DeliveryPartnerApplicationSchema,
  DeliveryPartnerSchema,
  Warehouse,
  WarehouseSchema,
} from './schemas/logistics.schemas';

const LogisticsHealthController = createServiceHealthController('logistics-service');

@Module({
  imports: [
    AppConfigModule,
    createStructuredLoggerModule('logistics-service'),
    MonitoringModule,
    MongodbModule,
    RedisModule,
    RabbitmqModule,
    AuthenticationModule,
    AuthorizationModule,
    MongooseModule.forFeature([
      { name: DeliveryPartner.name, schema: DeliveryPartnerSchema },
      { name: DeliveryPartnerApplication.name, schema: DeliveryPartnerApplicationSchema },
      { name: DeliveryJob.name, schema: DeliveryJobSchema },
      { name: Warehouse.name, schema: WarehouseSchema },
    ]),
  ],
  controllers: [LogisticsHealthController, LogisticsController],
  providers: [
    LogisticsService,
    PartnerPortalService,
    LogisticsEventsConsumer,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
