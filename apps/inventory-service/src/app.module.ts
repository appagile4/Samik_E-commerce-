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
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';

const InventoryHealthController = createServiceHealthController('inventory-service');

@Module({
  imports: [
    AppConfigModule,
    createStructuredLoggerModule('inventory-service'),
    MonitoringModule,
    PostgresqlModule,
    RabbitmqModule,
    AuthenticationModule,
    AuthorizationModule,
  ],
  controllers: [InventoryHealthController, InventoryController],
  providers: [
    InventoryService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
