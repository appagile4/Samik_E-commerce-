import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthenticationModule, JwtAuthGuard } from '@app/authentication';
import { AuthorizationModule, RbacGuard } from '@app/authorization';
import { createServiceHealthController } from '@app/common';
import { AppConfigModule } from '@app/config';
import { createStructuredLoggerModule } from '@app/logging';
import { MonitoringModule } from '@app/monitoring';
import { PostgresqlModule } from '@app/postgresql';
import { RabbitmqModule } from '@app/rabbitmq';
import { OrderController } from './order.controller';
import { OrderMaintenanceService } from './order-maintenance.service';
import { OrderEventsConsumer } from './order.events';
import { OrderService } from './order.service';
import { ReturnsReplacementsService } from './returns-replacements.service';

const OrderHealthController = createServiceHealthController('order-service');

@Module({
  imports: [
    AppConfigModule,
    createStructuredLoggerModule('order-service'),
    MonitoringModule,
    PostgresqlModule,
    RabbitmqModule,
    AuthenticationModule,
    AuthorizationModule,
  ],
  controllers: [OrderHealthController, OrderController],
  providers: [
    OrderService,
    ReturnsReplacementsService,
    OrderEventsConsumer,
    OrderMaintenanceService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
