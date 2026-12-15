import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthenticationModule, JwtAuthGuard } from '@app/authentication';
import { AuthorizationModule, RbacGuard } from '@app/authorization';
import { createServiceHealthController } from '@app/common';
import { AppConfigModule } from '@app/config';
import { createStructuredLoggerModule } from '@app/logging';
import { MonitoringModule } from '@app/monitoring';
import { PostgresqlModule } from '@app/postgresql';
import { RabbitmqModule } from '@app/rabbitmq';
import { CompensationAdsService } from './compensation-ads.service';
import { DeliveryFareEngine } from './delivery-fare.engine';
import { FinanceController } from './finance.controller';
import { FinanceEventsConsumer } from './finance.events';
import { FinanceService } from './finance.service';
import { LedgerSettlementService } from './ledger-settlement.service';
import {
  CashfreePaymentAdapter,
  EsewaPaymentAdapter,
  FonepayPaymentAdapter,
  KhaltiPaymentAdapter,
  PaymentAdapterRegistry,
  PayuPaymentAdapter,
  RazorpayPaymentAdapter,
} from './payment-adapters.service';
import { PolicyGovernanceService } from './policy-governance.service';
import { SecurityDepositService } from './security-deposit.service';

const FinanceHealthController = createServiceHealthController('finance-service');

@Module({
  imports: [
    AppConfigModule,
    createStructuredLoggerModule('finance-service'),
    MonitoringModule,
    PostgresqlModule,
    RabbitmqModule,
    AuthenticationModule,
    AuthorizationModule,
  ],
  controllers: [FinanceHealthController, FinanceController],
  providers: [
    EsewaPaymentAdapter,
    KhaltiPaymentAdapter,
    FonepayPaymentAdapter,
    RazorpayPaymentAdapter,
    CashfreePaymentAdapter,
    PayuPaymentAdapter,
    PaymentAdapterRegistry,
    DeliveryFareEngine,
    FinanceService,
    LedgerSettlementService,
    CompensationAdsService,
    PolicyGovernanceService,
    SecurityDepositService,
    FinanceEventsConsumer,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
