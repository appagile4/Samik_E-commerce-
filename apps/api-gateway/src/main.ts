import { NestFactory } from '@nestjs/core';
import { configureHttpService } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  await configureHttpService(app, {
    serviceName: 'api-gateway',
    description:
      'Centralized Shopixo Nepal API Gateway (/api/v1) for Customer, Vendor, Delivery Partner, Support, and Superadmin portals',
    portEnvKey: 'API_GATEWAY_PORT',
    defaultPort: 3000,
  });
}

void bootstrap();
