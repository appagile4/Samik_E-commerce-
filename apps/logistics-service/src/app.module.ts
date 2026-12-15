import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthenticationModule, JwtAuthGuard } from '@app/authentication';
import { AuthorizationModule, RbacGuard } from '@app/authorization';
import { CloudinaryModule } from '@app/cloudinary';
import { createServiceHealthController } from '@app/common';
import { AppConfigModule } from '@app/config';
import { createStructuredLoggerModule } from '@app/logging';
import { MongodbModule } from '@app/mongodb';
import { MonitoringModule } from '@app/monitoring';
import { RabbitmqModule } from '@app/rabbitmq';
import { RedisModule } from '@app/redis';
import { LogisticsController } from './logistics.controller';
import { LogisticsEventsConsumer } from './logistics.events';
import { LogisticsOperationsService } from './logistics-operations.service';
import { LogisticsService } from './logistics.service';
import { PartnerPortalService } from './partner-portal.service';
import { RouteOptimizerService } from './route-optimizer.service';
import {
  DeliveryAttendanceLog,
  DeliveryAttendanceLogSchema,
  DeliveryBatch,
  DeliveryBatchSchema,
  DeliveryJob,
  DeliveryJobSchema,
  DeliveryPartner,
  DeliveryPartnerApplication,
  DeliveryPartnerApplicationSchema,
  DeliveryPartnerSchema,
  DeliveryZone,
  DeliveryZoneSchema,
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
    CloudinaryModule,
    AuthenticationModule,
    AuthorizationModule,
    MongooseModule.forFeature([
      { name: DeliveryPartner.name, schema: DeliveryPartnerSchema },
      { name: DeliveryPartnerApplication.name, schema: DeliveryPartnerApplicationSchema },
      { name: DeliveryJob.name, schema: DeliveryJobSchema },
      { name: Warehouse.name, schema: WarehouseSchema },
      { name: DeliveryZone.name, schema: DeliveryZoneSchema },
      { name: DeliveryBatch.name, schema: DeliveryBatchSchema },
      { name: DeliveryAttendanceLog.name, schema: DeliveryAttendanceLogSchema },
    ]),
  ],
  controllers: [LogisticsHealthController, LogisticsController],
  providers: [
    RouteOptimizerService,
    LogisticsService,
    PartnerPortalService,
    LogisticsOperationsService,
    LogisticsEventsConsumer,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
