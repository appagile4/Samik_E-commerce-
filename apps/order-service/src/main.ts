import { NestFactory } from '@nestjs/core';
import { configureHttpService } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  await configureHttpService(app, {
    serviceName: 'order-service',
    description:
      'PostgreSQL Authoritative Multi-Vendor Parent Orders, Vendor Suborders, Checkout Saga & Returns',
    portEnvKey: 'ORDER_SERVICE_PORT',
    defaultPort: 3006,
  });
}

void bootstrap();
