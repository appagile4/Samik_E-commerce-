import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { VendorApplicationStatus } from '@app/common';

export type VendorApplicationDocument = HydratedDocument<VendorApplication>;

@Schema({ timestamps: true, collection: 'vendor_applications' })
export class VendorApplication {
  @Prop({ required: true, unique: true, index: true })
  ownerUserId!: string;

  @Prop({ required: true, unique: true })
  applicationId!: string;

  @Prop({
    type: String,
    enum: Object.values(VendorApplicationStatus),
    default: VendorApplicationStatus.DRAFT,
    index: true,
  })
  status!: VendorApplicationStatus;

  @Prop({ default: 1 })
  currentStep!: number;

  @Prop({ type: Object, default: {} })
  ownerInfo!: Record<string, unknown>;

  @Prop({ type: Object, default: {} })
  businessInfo!: Record<string, unknown>;

  @Prop({ type: Object, default: {} })
  shopLocationInfo!: Record<string, unknown>;

  @Prop({ type: [String], default: [] })
  selectedCategories!: string[];

  @Prop({ type: Object, default: {} })
  bankingInfoEncrypted!: Record<string, unknown>;

  @Prop({ type: [Object], default: [] })
  documents!: Array<{
    docType: string;
    cloudinaryPublicId: string;
    originalFileName: string;
    verified: boolean;
    uploadedAt: string;
  }>;

  @Prop({ type: [Object], default: [] })
  verificationMessages!: Array<{
    senderId: string;
    senderRole: string;
    message: string;
    createdAt: string;
  }>;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  @Prop({ type: String, default: null })
  reviewedBy!: string | null;

  @Prop({ type: Date, default: null })
  submittedAt!: Date | null;

  @Prop({ type: Date, default: null })
  approvedAt!: Date | null;
}
export const VendorApplicationSchema = SchemaFactory.createForClass(VendorApplication);

export type VendorDocument = HydratedDocument<Vendor>;

@Schema({ timestamps: true, collection: 'vendors' })
export class Vendor {
  @Prop({ required: true, unique: true, index: true })
  ownerUserId!: string;

  @Prop({ required: true, trim: true })
  businessName!: string;

  @Prop({ required: true, trim: true })
  legalBusinessName!: string;

  @Prop({ required: true })
  panNumber!: string;

  @Prop({ type: String, default: null })
  vatNumber!: string | null;

  @Prop({ type: [String], default: [] })
  approvedCategories!: string[];

  @Prop({ default: false, index: true })
  isApproved!: boolean;

  @Prop({ default: true, index: true })
  isActive!: boolean;

  @Prop({ default: false })
  isSuspended!: boolean;

  @Prop({ type: String, default: null })
  suspensionReason!: string | null;

  @Prop({ default: true })
  codAllowed!: boolean;

  @Prop({ default: 0 })
  ratingAvg!: number;

  @Prop({ default: 0 })
  ratingCount!: number;
}
export const VendorSchema = SchemaFactory.createForClass(Vendor);

export type StoreDocument = HydratedDocument<Store>;

@Schema({ timestamps: true, collection: 'vendor_stores' })
export class Store {
  @Prop({ required: true, index: true })
  vendorId!: string;

  @Prop({ required: true, trim: true })
  shopName!: string;

  @Prop({ required: true, unique: true, lowercase: true })
  slug!: string;

  @Prop({ required: true })
  province!: string;

  @Prop({ required: true })
  district!: string;

  @Prop({ required: true })
  municipality!: string;

  @Prop({ required: true })
  wardNumber!: number;

  @Prop({ required: true })
  street!: string;

  @Prop({ type: String, default: null })
  landmark!: string | null;

  @Prop({ required: true })
  latitude!: number;

  @Prop({ required: true })
  longitude!: number;

  @Prop({ default: '08:00' })
  openingTime!: string;

  @Prop({ default: '21:00' })
  closingTime!: string;

  @Prop({ type: [String], default: [] })
  weeklyClosingDays!: string[];

  @Prop({ type: [String], default: [] })
  storeImages!: string[];

  @Prop({ default: true, index: true })
  isActive!: boolean;

  @Prop({ default: true })
  isPrimaryBranch!: boolean;
}
export const StoreSchema = SchemaFactory.createForClass(Store);
StoreSchema.index({ vendorId: 1, isActive: 1 });
