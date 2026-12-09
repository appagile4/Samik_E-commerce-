import { NestFactory } from '@nestjs/core';
import { configureHttpService } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  await configureHttpService(app, {
    serviceName: 'commerce-service',
    description:
      'Multi-Vendor Cart, Wishlist, Coupons, Superadmin Settings & Nepal COD Eligibility Engine',
    portEnvKey: 'COMMERCE_SERVICE_PORT',
    defaultPort: 3005,
  });
}

void bootstrap();
