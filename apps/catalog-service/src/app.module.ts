import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthenticationModule, JwtAuthGuard } from '@app/authentication';
import { AuthorizationModule, RbacGuard } from '@app/authorization';
import { createServiceHealthController } from '@app/common';
import { AppConfigModule } from '@app/config';
import { createStructuredLoggerModule } from '@app/logging';
import { MongodbModule } from '@app/mongodb';
import { MonitoringModule } from '@app/monitoring';
import { RabbitmqModule } from '@app/rabbitmq';
import { RedisModule } from '@app/redis';
import { BannerController } from './banner.controller';
import { BannerService } from './banner.service';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import {
  Banner,
  BannerListingRequest,
  BannerListingRequestSchema,
  BannerPaymentConfig,
  BannerPaymentConfigSchema,
  BannerSchema,
} from './schemas/banner.schemas';
import {
  Brand,
  BrandSchema,
  Category,
  CategorySchema,
  Product,
  ProductSchema,
  ProductVariant,
  ProductVariantSchema,
} from './schemas/catalog.schemas';

const CatalogHealthController = createServiceHealthController('catalog-service');

@Module({
  imports: [
    AppConfigModule,
    createStructuredLoggerModule('catalog-service'),
    MonitoringModule,
    MongodbModule,
    RedisModule,
    RabbitmqModule,
    AuthenticationModule,
    AuthorizationModule,
    MongooseModule.forFeature([
      { name: Category.name, schema: CategorySchema },
      { name: Brand.name, schema: BrandSchema },
      { name: Product.name, schema: ProductSchema },
      { name: ProductVariant.name, schema: ProductVariantSchema },
      { name: Banner.name, schema: BannerSchema },
      { name: BannerPaymentConfig.name, schema: BannerPaymentConfigSchema },
      { name: BannerListingRequest.name, schema: BannerListingRequestSchema },
    ]),
  ],
  controllers: [CatalogHealthController, CatalogController, BannerController],
  providers: [
    CatalogService,
    BannerService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
