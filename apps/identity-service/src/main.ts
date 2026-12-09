import { NestFactory } from '@nestjs/core';
import { configureHttpService } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  await configureHttpService(app, {
    serviceName: 'identity-service',
    description:
      'Identity, Google OAuth, Email OTP/Password Authentication, Refresh Token Rotation & Granular RBAC',
    portEnvKey: 'IDENTITY_SERVICE_PORT',
    defaultPort: 3001,
  });
}

void bootstrap();
