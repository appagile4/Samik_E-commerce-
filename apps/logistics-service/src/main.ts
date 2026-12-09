import { NestFactory } from '@nestjs/core';
import { configureHttpService } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  await configureHttpService(app, {
    serviceName: 'logistics-service',
    description:
      'Delivery Partner Onboarding, Redis Geo Live Tracking, Dispatch Engine & Delivery OTP Completion',
    portEnvKey: 'LOGISTICS_SERVICE_PORT',
    defaultPort: 3009,
  });
}

void bootstrap();
