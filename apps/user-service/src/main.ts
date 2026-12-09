import { NestFactory } from '@nestjs/core';
import { configureHttpService } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  await configureHttpService(app, {
    serviceName: 'user-service',
    description: 'Customer Profiles, Nepal Addresses & Customer Administration',
    portEnvKey: 'USER_SERVICE_PORT',
    defaultPort: 3002,
  });
}

void bootstrap();
