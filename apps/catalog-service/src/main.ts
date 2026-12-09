import { NestFactory } from '@nestjs/core';
import { configureHttpService } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  await configureHttpService(app, {
    serviceName: 'catalog-service',
    description: 'Categories, Brands, Multi-Vendor Products, Dynamic Variants & Search',
    portEnvKey: 'CATALOG_SERVICE_PORT',
    defaultPort: 3004,
  });
}

void bootstrap();
