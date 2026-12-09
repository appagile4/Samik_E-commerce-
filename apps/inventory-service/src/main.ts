import { NestFactory } from '@nestjs/core';
import { configureHttpService } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  await configureHttpService(app, {
    serviceName: 'inventory-service',
    description:
      'PostgreSQL Authoritative Variant Inventory, Atomic Reservations & Stock Movements',
    portEnvKey: 'INVENTORY_SERVICE_PORT',
    defaultPort: 3007,
  });
}

void bootstrap();
