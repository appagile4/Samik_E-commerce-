import { NestFactory } from '@nestjs/core';
import { configureHttpService } from '@app/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  await configureHttpService(app, {
    serviceName: 'finance-service',
    description:
      'Nepal Payment Adapters (eSewa/Khalti/Fonepay/COD), Double-Entry Wallets, Commissions & Distance/Day-Night Delivery Earnings',
    portEnvKey: 'FINANCE_SERVICE_PORT',
    defaultPort: 3008,
  });
}

void bootstrap();
