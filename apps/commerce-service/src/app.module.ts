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
import { CartPricingService } from './cart-pricing.service';
import { CodEligibilityService } from './cod-eligibility.service';
import { CommerceController } from './commerce.controller';
import { CommerceService } from './commerce.service';
import {
  Cart,
  CartSchema,
  Coupon,
  CouponSchema,
  PlatformSettings,
  PlatformSettingsSchema,
  Wishlist,
  WishlistSchema,
} from './schemas/commerce.schemas';

const CommerceHealthController = createServiceHealthController('commerce-service');

@Module({
  imports: [
    AppConfigModule,
    createStructuredLoggerModule('commerce-service'),
    MonitoringModule,
    MongodbModule,
    AuthenticationModule,
    AuthorizationModule,
    MongooseModule.forFeature([
      { name: Cart.name, schema: CartSchema },
      { name: Wishlist.name, schema: WishlistSchema },
      { name: Coupon.name, schema: CouponSchema },
      { name: PlatformSettings.name, schema: PlatformSettingsSchema },
    ]),
  ],
  controllers: [CommerceHealthController, CommerceController],
  providers: [
    CartPricingService,
    CodEligibilityService,
    CommerceService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
