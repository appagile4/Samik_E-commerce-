import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { NEPAL_DEFAULTS } from '@app/common';

export type CartDocument = HydratedDocument<Cart>;

@Schema({ timestamps: true, collection: 'commerce_carts' })
export class Cart {
  @Prop({ required: true, unique: true, index: true })
  customerId!: string;

  @Prop({ type: [Object], default: [] })
  items!: Array<{
    productId: string;
    variantId: string;
    vendorId: string;
    storeId: string;
    categoryId: string;
    productTitle: string;
    variantLabel: string;
    sku: string;
    quantity: number;
    unitMrp: number;
    unitSellingPrice: number;
    taxRatePct: number;
    storeLat: number;
    storeLng: number;
  }>;

  @Prop({ type: String, default: null })
  appliedCouponCode!: string | null;
}
export const CartSchema = SchemaFactory.createForClass(Cart);

export type WishlistDocument = HydratedDocument<Wishlist>;

@Schema({ timestamps: true, collection: 'commerce_wishlists' })
export class Wishlist {
  @Prop({ required: true, unique: true, index: true })
  customerId!: string;

  @Prop({ type: [Object], default: [] })
  items!: Array<{ productId: string; variantId?: string; addedAt: string }>;
}
export const WishlistSchema = SchemaFactory.createForClass(Wishlist);

export type CouponDocument = HydratedDocument<Coupon>;

@Schema({ timestamps: true, collection: 'commerce_coupons' })
export class Coupon {
  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  code!: string;

  @Prop({ required: true, enum: ['PERCENTAGE', 'FIXED'] })
  discountType!: 'PERCENTAGE' | 'FIXED';

  @Prop({ required: true, min: 0 })
  value!: number;

  @Prop({ type: Number, default: null })
  maxDiscountAmount!: number | null;

  @Prop({ default: 0 })
  minCartAmount!: number;

  @Prop({ default: 'PLATFORM', enum: ['PLATFORM', 'VENDOR', 'SHARED'] })
  fundingType!: 'PLATFORM' | 'VENDOR' | 'SHARED';

  @Prop({ type: String, default: null })
  vendorId!: string | null;

  @Prop({ type: String, default: null })
  categoryId!: string | null;

  @Prop({ default: false })
  firstOrderOnly!: boolean;

  /** How many orders may use the coupon in total; null means no limit. */
  @Prop({ type: Number, default: null })
  usageLimit!: number | null;

  @Prop({ type: Number, default: null })
  perCustomerLimit!: number | null;

  @Prop({ required: true })
  startsAt!: Date;

  @Prop({ required: true })
  expiresAt!: Date;

  @Prop({ default: true })
  isActive!: boolean;
}
export const CouponSchema = SchemaFactory.createForClass(Coupon);

export type PlatformSettingsDocument = HydratedDocument<PlatformSettings>;

@Schema({ timestamps: true, collection: 'commerce_platform_settings' })
export class PlatformSettings {
  @Prop({ required: true, unique: true, default: 'GLOBAL_SETTINGS' })
  key!: string;

  @Prop({
    type: Object,
    default: {
      platformName: 'Shopixo Nepal',
      currency: NEPAL_DEFAULTS.CURRENCY,
      timezone: NEPAL_DEFAULTS.TIMEZONE,
      maintenanceMode: false,
    },
  })
  general!: Record<string, unknown>;

  @Prop({
    type: Object,
    default: {
      baseDeliveryFee: 60,
      perKmDeliveryFee: 12,
      maxDeliveryFee: 200,
      packagingFee: 10,
      platformServiceFee: 15,
      defaultVatPercent: 13,
      codFee: 20,
    },
  })
  checkout!: Record<string, number>;

  @Prop({
    type: Object,
    default: {
      globalEnabled: true,
      temporarySuspended: false,
      maxDistanceKm: NEPAL_DEFAULTS.DEFAULT_COD_MAX_DISTANCE_KM,
      maxOrderAmount: NEPAL_DEFAULTS.DEFAULT_COD_MAX_ORDER_AMOUNT,
      maxItemPrice: NEPAL_DEFAULTS.DEFAULT_COD_MAX_ITEM_AMOUNT,
      restrictedVendorIds: [],
      restrictedCategoryIds: [],
      restrictedCustomerIds: [],
      allowedZones: [],
    },
  })
  cod!: {
    globalEnabled: boolean;
    temporarySuspended: boolean;
    maxDistanceKm: number;
    maxOrderAmount: number;
    maxItemPrice: number;
    restrictedVendorIds: string[];
    restrictedCategoryIds: string[];
    restrictedCustomerIds: string[];
    allowedZones: string[];
  };

  @Prop({ type: String, default: 'SYSTEM' })
  updatedBy!: string;
}
export const PlatformSettingsSchema = SchemaFactory.createForClass(PlatformSettings);
