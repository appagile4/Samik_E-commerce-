import { NestFactory } from '@nestjs/core';
import { configureHttpService } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  await configureHttpService(app, {
    serviceName: 'seller-service',
    description: 'Vendor 7-Step KYC Onboarding, Nepal PAN/VAT Verification & Store Branches',
    portEnvKey: 'SELLER_SERVICE_PORT',
    defaultPort: 3003,
  });
}

void bootstrap();
