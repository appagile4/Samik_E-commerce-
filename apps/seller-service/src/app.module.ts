import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthenticationModule, JwtAuthGuard } from '@app/authentication';
import { AuthorizationModule, RbacGuard } from '@app/authorization';
import { CloudinaryModule } from '@app/cloudinary';
import { createServiceHealthController } from '@app/common';
import { AppConfigModule } from '@app/config';
import { createStructuredLoggerModule } from '@app/logging';
import { MongodbModule } from '@app/mongodb';
import { MonitoringModule } from '@app/monitoring';
import { RabbitmqModule } from '@app/rabbitmq';
import { SellerController } from './seller.controller';
import { SellerOnboardingController } from './seller-onboarding.controller';
import { SellerOnboardingService } from './seller-onboarding.service';
import { SellerService } from './seller.service';
import {
  BusinessAddressRecord,
  BusinessAddressRecordSchema,
  BusinessDetailsRecord,
  BusinessDetailsRecordSchema,
  SellerAccount,
  SellerAccountSchema,
  SellerAgreementRecord,
  SellerAgreementRecordSchema,
  SellerAuditLogRecord,
  SellerAuditLogRecordSchema,
  SellerBankRecord,
  SellerBankRecordSchema,
  SellerDocumentRecord,
  SellerDocumentRecordSchema,
  SellerProductInfoRecord,
  SellerProductInfoRecordSchema,
  SellerProfileRecord,
  SellerProfileRecordSchema,
  SellerStoreProfileRecord,
  SellerStoreProfileRecordSchema,
  SellerVerificationRecord,
  SellerVerificationRecordSchema,
  WarehouseAddressRecord,
  WarehouseAddressRecordSchema,
} from './schemas/seller-onboarding.schemas';
import {
  Store,
  StoreSchema,
  Vendor,
  VendorApplication,
  VendorApplicationSchema,
  VendorSchema,
} from './schemas/seller.schemas';

const SellerHealthController = createServiceHealthController('seller-service');

@Module({
  imports: [
    AppConfigModule,
    createStructuredLoggerModule('seller-service'),
    MonitoringModule,
    MongodbModule,
    RabbitmqModule,
    CloudinaryModule,
    AuthenticationModule,
    AuthorizationModule,
    MongooseModule.forFeature([
      { name: VendorApplication.name, schema: VendorApplicationSchema },
      { name: Vendor.name, schema: VendorSchema },
      { name: Store.name, schema: StoreSchema },
      { name: SellerAccount.name, schema: SellerAccountSchema },
      { name: SellerProfileRecord.name, schema: SellerProfileRecordSchema },
      { name: BusinessDetailsRecord.name, schema: BusinessDetailsRecordSchema },
      { name: SellerDocumentRecord.name, schema: SellerDocumentRecordSchema },
      { name: BusinessAddressRecord.name, schema: BusinessAddressRecordSchema },
      { name: WarehouseAddressRecord.name, schema: WarehouseAddressRecordSchema },
      { name: SellerBankRecord.name, schema: SellerBankRecordSchema },
      { name: SellerStoreProfileRecord.name, schema: SellerStoreProfileRecordSchema },
      { name: SellerProductInfoRecord.name, schema: SellerProductInfoRecordSchema },
      { name: SellerAgreementRecord.name, schema: SellerAgreementRecordSchema },
      { name: SellerVerificationRecord.name, schema: SellerVerificationRecordSchema },
      { name: SellerAuditLogRecord.name, schema: SellerAuditLogRecordSchema },
    ]),
  ],
  controllers: [SellerHealthController, SellerController, SellerOnboardingController],
  providers: [
    SellerService,
    SellerOnboardingService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
