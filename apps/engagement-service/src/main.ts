import { NestFactory } from '@nestjs/core';
import { configureHttpService } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  await configureHttpService(app, {
    serviceName: 'engagement-service',
    description:
      'Real-Time WebSocket Notifications, Email/SMS, Support Tickets + SLA, Reviews, Cloudinary Media & Analytics',
    portEnvKey: 'ENGAGEMENT_SERVICE_PORT',
    defaultPort: 3010,
  });
}

void bootstrap();
