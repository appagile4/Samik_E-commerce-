import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type BannerPlatform = 'WEBSITE' | 'APP';
export type BannerPlacement = 'HOME_TOP' | 'DEALS_BANNER';
export type BannerTargetType = 'PRODUCTS' | 'DEALS' | 'CATEGORY' | 'PRODUCT' | 'STORES';
export type BannerRequestStatus =
  | 'PENDING_PAYMENT_VERIFICATION'
  | 'APPROVED_LISTED'
  | 'REJECTED';

export interface SuperAdminBankAccount {
  id: string;
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  branchOrIfsc: string;
  swiftCode?: string | null;
  walletId?: string | null;
  qrImageUrl?: string | null;
  notes?: string | null;
  isPrimary: boolean;
  isActive: boolean;
}

export type BannerDocument = HydratedDocument<Banner>;

@Schema({ timestamps: true, collection: 'catalog_banners' })
export class Banner {
  @Prop({ required: true, enum: ['WEBSITE', 'APP'], index: true })
  platform!: BannerPlatform;

  @Prop({ required: true, enum: ['HOME_TOP', 'DEALS_BANNER'], index: true })
  placement!: BannerPlacement;

  @Prop({ required: true, trim: true })
  eyebrow!: string;

  @Prop({ required: true, trim: true })
  headline!: string;

  @Prop({ type: String, default: '' })
  subline!: string;

  @Prop({ type: String, default: 'Shop Now' })
  ctaLabel!: string;

  @Prop({ type: String, default: '/products?sort=popular' })
  ctaHref!: string;

  @Prop({
    type: String,
    enum: ['PRODUCTS', 'DEALS', 'CATEGORY', 'PRODUCT', 'STORES'],
    default: 'DEALS',
  })
  targetType!: BannerTargetType;

  @Prop({ type: String, default: null })
  targetId!: string | null;

  @Prop({ type: String, default: 'Featured' })
  badgeLeft!: string;

  @Prop({ type: String, default: 'Top Picks' })
  badgeRight!: string;

  @Prop({ type: String, default: null })
  bannerImageUrl!: string | null;

  @Prop({ type: String, default: '#0B4CD4' })
  gradientFrom!: string;

  @Prop({ type: String, default: '#1662F0' })
  gradientTo!: string;

  @Prop({ type: String, default: '#FFD400' })
  accentColor!: string;

  @Prop({ type: Date, default: null })
  countdownEndsAt!: Date | null;

  @Prop({ type: [String], default: [] })
  featuredProductIds!: string[];

  @Prop({ type: Number, default: 0, index: true })
  displayOrder!: number;

  @Prop({ type: Boolean, default: true, index: true })
  isActive!: boolean;

  @Prop({ type: String, default: null })
  createdBy!: string | null;
}

export const BannerSchema = SchemaFactory.createForClass(Banner);
BannerSchema.index({ platform: 1, placement: 1, isActive: 1, displayOrder: 1 });

export type BannerPaymentConfigDocument = HydratedDocument<BannerPaymentConfig>;

@Schema({ timestamps: true, collection: 'catalog_banner_payment_configs' })
export class BannerPaymentConfig {
  @Prop({ required: true, enum: ['WEBSITE', 'APP'], unique: true })
  platform!: BannerPlatform;

  @Prop({ type: Number, default: 1500, min: 0 })
  topBannerDailyFee!: number;

  @Prop({ type: Number, default: 1000, min: 0 })
  dealsBannerDailyFee!: number;

  @Prop({ type: Number, default: 500, min: 0 })
  listingSetupFee!: number;

  @Prop({ type: Number, default: 13, min: 0 })
  taxRatePct!: number;

  @Prop({ type: Number, default: 3, min: 1 })
  maxProductsPerBanner!: number;

  @Prop({
    type: String,
    default:
      'Transfer the total banner listing charge to any active SuperAdmin bank account below and submit your transaction reference or payment slip.',
  })
  paymentInstructions!: string;

  @Prop({ type: [Object], default: [] })
  bankAccounts!: SuperAdminBankAccount[];

  @Prop({ type: String, default: null })
  updatedBy!: string | null;
}

export const BannerPaymentConfigSchema = SchemaFactory.createForClass(BannerPaymentConfig);

export type BannerListingRequestDocument = HydratedDocument<BannerListingRequest>;

@Schema({ timestamps: true, collection: 'catalog_banner_listing_requests' })
export class BannerListingRequest {
  @Prop({ required: true, enum: ['WEBSITE', 'APP'], index: true })
  platform!: BannerPlatform;

  @Prop({ required: true, enum: ['HOME_TOP', 'DEALS_BANNER'], index: true })
  placement!: BannerPlacement;

  @Prop({ type: String, default: null })
  targetBannerId!: string | null;

  @Prop({ required: true, index: true })
  vendorId!: string;

  @Prop({ type: String, default: '' })
  storeId!: string;

  @Prop({ type: String, default: '' })
  storeName!: string;

  @Prop({ required: true, index: true })
  productId!: string;

  @Prop({ type: String, default: '' })
  productName!: string;

  @Prop({ type: String, default: null })
  productImageUrl!: string | null;

  @Prop({ type: Number, default: 0 })
  productPrice!: number;

  @Prop({ required: true })
  startDate!: Date;

  @Prop({ required: true })
  endDate!: Date;

  @Prop({ required: true, min: 1 })
  durationDays!: number;

  @Prop({ required: true, min: 0 })
  dailyFeeSnapshot!: number;

  @Prop({ required: true, min: 0 })
  setupFeeSnapshot!: number;

  @Prop({ required: true, min: 0 })
  taxRatePctSnapshot!: number;

  @Prop({ required: true, min: 0 })
  taxAmount!: number;

  @Prop({ required: true, min: 0 })
  totalAmount!: number;

  @Prop({ type: String, enum: ['BANK_TRANSFER', 'QR_TRANSFER'], default: 'BANK_TRANSFER' })
  paymentMethod!: 'BANK_TRANSFER' | 'QR_TRANSFER';

  @Prop({ required: true })
  bankAccountId!: string;

  @Prop({ type: String, default: '' })
  bankAccountSummary!: string;

  @Prop({ required: true, trim: true })
  transactionRef!: string;

  @Prop({ type: String, default: '' })
  payerAccountName!: string;

  @Prop({ type: String, default: null })
  paymentProofUrl!: string | null;

  @Prop({ type: String, default: '' })
  sellerNotes!: string;

  @Prop({
    type: String,
    enum: ['PENDING_PAYMENT_VERIFICATION', 'APPROVED_LISTED', 'REJECTED'],
    default: 'PENDING_PAYMENT_VERIFICATION',
    index: true,
  })
  status!: BannerRequestStatus;

  @Prop({ type: Number, default: null })
  assignedSlotIndex!: number | null;

  @Prop({ type: String, default: null })
  adminReviewNote!: string | null;

  @Prop({ type: String, default: null })
  reviewedBy!: string | null;

  @Prop({ type: Date, default: null })
  reviewedAt!: Date | null;
}

export const BannerListingRequestSchema = SchemaFactory.createForClass(BannerListingRequest);
BannerListingRequestSchema.index({ platform: 1, status: 1, createdAt: -1 });
BannerListingRequestSchema.index({ vendorId: 1, createdAt: -1 });
