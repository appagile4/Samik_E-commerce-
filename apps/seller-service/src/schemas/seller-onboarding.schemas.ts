import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  SellerBusinessType,
  SellerDocumentStatus,
  SellerDocumentType,
  SellerOnboardingStatus,
} from '@app/common';

export type SellerAccountDocument = HydratedDocument<SellerAccount>;

@Schema({ timestamps: true, collection: 'seller_accounts' })
export class SellerAccount {
  @Prop({ required: true, unique: true, index: true })
  ownerUserId!: string;

  @Prop({ required: true, unique: true })
  sellerCode!: string;

  @Prop({ required: true, lowercase: true, trim: true, unique: true, index: true })
  email!: string;

  @Prop({ required: true, trim: true, unique: true, index: true })
  mobile!: string;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({
    type: String,
    enum: Object.values(SellerOnboardingStatus),
    default: SellerOnboardingStatus.PENDING_VERIFICATION,
    index: true,
  })
  status!: SellerOnboardingStatus;

  @Prop({ default: 1 })
  currentStep!: number;

  @Prop({ default: 0 })
  completionPercentage!: number;

  @Prop({ type: String, default: null, index: true })
  approvedVendorId!: string | null;

  @Prop({ type: String, default: null })
  approvedStoreId!: string | null;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  @Prop({ type: String, default: null })
  adminRequestMessage!: string | null;

  @Prop({ type: String, default: null })
  reviewedBy!: string | null;

  @Prop({ type: Date, default: null })
  submittedAt!: Date | null;

  @Prop({ type: Date, default: null })
  approvedAt!: Date | null;

  @Prop({ type: [Object], default: [] })
  registrationHistory!: Array<{
    status: string;
    note: string;
    actorId: string;
    timestamp: string;
  }>;
}
export const SellerAccountSchema = SchemaFactory.createForClass(SellerAccount);

export type SellerProfileRecordDocument = HydratedDocument<SellerProfileRecord>;

@Schema({ timestamps: true, collection: 'seller_profiles' })
export class SellerProfileRecord {
  @Prop({ required: true, unique: true, index: true })
  sellerId!: string;

  @Prop({ required: true, index: true })
  ownerUserId!: string;

  @Prop({ required: true })
  fullName!: string;

  @Prop({ required: true })
  email!: string;

  @Prop({ required: true })
  mobile!: string;

  @Prop({ default: false })
  emailVerified!: boolean;

  @Prop({ default: false })
  mobileVerified!: boolean;
}
export const SellerProfileRecordSchema = SchemaFactory.createForClass(SellerProfileRecord);

export type BusinessDetailsRecordDocument = HydratedDocument<BusinessDetailsRecord>;

@Schema({ timestamps: true, collection: 'seller_business_details' })
export class BusinessDetailsRecord {
  @Prop({ required: true, unique: true, index: true })
  sellerId!: string;

  @Prop({ type: String, enum: Object.values(SellerBusinessType), required: true })
  businessType!: SellerBusinessType;

  @Prop({ required: true, trim: true })
  legalBusinessName!: string;

  @Prop({ required: true, trim: true })
  displayName!: string;

  @Prop({ required: true, trim: true })
  ownerFullName!: string;

  @Prop({ required: true, uppercase: true, trim: true, unique: true, index: true })
  panNumber!: string;

  @Prop({ type: String, uppercase: true, trim: true, default: null, index: true, sparse: true })
  gstin!: string | null;

  @Prop({ required: true, trim: true })
  businessRegistrationNumber!: string;

  @Prop({ required: true, lowercase: true, trim: true })
  businessEmail!: string;

  @Prop({ required: true, trim: true })
  businessPhone!: string;

  @Prop({ required: true })
  establishmentDate!: string;

  @Prop({ type: String, default: null })
  businessWebsite!: string | null;
}
export const BusinessDetailsRecordSchema = SchemaFactory.createForClass(BusinessDetailsRecord);

export type SellerDocumentRecordDocument = HydratedDocument<SellerDocumentRecord>;

@Schema({ timestamps: true, collection: 'seller_documents' })
export class SellerDocumentRecord {
  @Prop({ required: true, index: true })
  sellerId!: string;

  @Prop({ type: String, enum: Object.values(SellerDocumentType), required: true })
  docType!: SellerDocumentType;

  @Prop({ required: true })
  cloudinaryPublicId!: string;

  @Prop({ required: true })
  originalFileName!: string;

  @Prop({ required: true })
  mimeType!: string;

  @Prop({ required: true })
  sizeBytes!: number;

  @Prop({
    type: String,
    enum: Object.values(SellerDocumentStatus),
    default: SellerDocumentStatus.PENDING,
    index: true,
  })
  status!: SellerDocumentStatus;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  @Prop({ type: String, default: null })
  reviewedBy!: string | null;

  @Prop({ type: Date, default: null })
  reviewedAt!: Date | null;
}
export const SellerDocumentRecordSchema = SchemaFactory.createForClass(SellerDocumentRecord);
SellerDocumentRecordSchema.index({ sellerId: 1, docType: 1 });

export type BusinessAddressRecordDocument = HydratedDocument<BusinessAddressRecord>;

@Schema({ timestamps: true, collection: 'seller_business_addresses' })
export class BusinessAddressRecord {
  @Prop({ required: true, unique: true, index: true })
  sellerId!: string;

  @Prop({ required: true })
  addressLine1!: string;

  @Prop({ default: '' })
  addressLine2!: string;

  @Prop({ required: true })
  country!: string;

  @Prop({ required: true })
  state!: string;

  @Prop({ required: true })
  district!: string;

  @Prop({ required: true })
  city!: string;

  @Prop({ required: true })
  pinCode!: string;

  @Prop({ type: String, default: null })
  landmark!: string | null;
}
export const BusinessAddressRecordSchema = SchemaFactory.createForClass(BusinessAddressRecord);

export type WarehouseAddressRecordDocument = HydratedDocument<WarehouseAddressRecord>;

@Schema({ timestamps: true, collection: 'seller_warehouse_addresses' })
export class WarehouseAddressRecord {
  @Prop({ required: true, index: true })
  sellerId!: string;

  @Prop({ default: false })
  sameAsBusinessAddress!: boolean;

  @Prop({ required: true })
  warehouseName!: string;

  @Prop({ required: true })
  contactPerson!: string;

  @Prop({ required: true })
  mobileNumber!: string;

  @Prop({ required: true })
  address!: string;

  @Prop({ required: true })
  country!: string;

  @Prop({ required: true })
  state!: string;

  @Prop({ required: true })
  city!: string;

  @Prop({ required: true })
  pinCode!: string;

  @Prop({ type: String, default: null })
  landmark!: string | null;

  @Prop({ required: true, enum: ['OWNED', 'RENTED', 'THIRD_PARTY', 'RETAIL_STORE'] })
  warehouseType!: string;

  @Prop({ default: true })
  isPrimary!: boolean;
}
export const WarehouseAddressRecordSchema = SchemaFactory.createForClass(WarehouseAddressRecord);

export type SellerBankRecordDocument = HydratedDocument<SellerBankRecord>;

@Schema({ timestamps: true, collection: 'seller_bank_accounts' })
export class SellerBankRecord {
  @Prop({ required: true, unique: true, index: true })
  sellerId!: string;

  @Prop({ required: true })
  accountHolderName!: string;

  @Prop({ required: true })
  bankName!: string;

  @Prop({ required: true })
  maskedAccountNumber!: string;

  @Prop({ required: true })
  encryptedAccountNumber!: string;

  @Prop({ required: true, uppercase: true })
  ifscCode!: string;

  @Prop({ required: true })
  branchName!: string;

  @Prop({ required: true, enum: ['SAVINGS', 'CURRENT'] })
  accountType!: string;

  @Prop({ type: String, default: null })
  cancelledChequeDocId!: string | null;

  @Prop({ default: 'PENDING', enum: ['PENDING', 'VERIFIED', 'FAILED'] })
  verificationStatus!: 'PENDING' | 'VERIFIED' | 'FAILED';

  @Prop({ type: String, default: null })
  verificationReference!: string | null;

  @Prop({ type: Date, default: null })
  verifiedAt!: Date | null;
}
export const SellerBankRecordSchema = SchemaFactory.createForClass(SellerBankRecord);

export type SellerStoreProfileRecordDocument = HydratedDocument<SellerStoreProfileRecord>;

@Schema({ timestamps: true, collection: 'seller_store_profiles' })
export class SellerStoreProfileRecord {
  @Prop({ required: true, unique: true, index: true })
  sellerId!: string;

  @Prop({ required: true, trim: true })
  storeName!: string;

  @Prop({ type: String, default: null })
  storeLogoUrl!: string | null;

  @Prop({ type: String, default: null })
  storeBannerUrl!: string | null;

  @Prop({ required: true })
  storeDescription!: string;

  @Prop({ required: true })
  contactEmail!: string;

  @Prop({ required: true })
  contactPhone!: string;

  @Prop({ required: true })
  customerSupportNumber!: string;

  @Prop({ required: true })
  returnAddress!: string;

  @Prop({ required: true })
  returnPolicy!: string;
}
export const SellerStoreProfileRecordSchema =
  SchemaFactory.createForClass(SellerStoreProfileRecord);

export type SellerProductInfoRecordDocument = HydratedDocument<SellerProductInfoRecord>;

@Schema({ timestamps: true, collection: 'seller_product_information' })
export class SellerProductInfoRecord {
  @Prop({ required: true, unique: true, index: true })
  sellerId!: string;

  @Prop({ required: true })
  primaryCategory!: string;

  @Prop({ default: '' })
  subcategory!: string;

  @Prop({ required: true })
  brandName!: string;

  @Prop({ required: true })
  manufacturer!: string;

  @Prop({
    required: true,
    enum: ['OWN_BRAND', 'AUTHORIZED_RESELLER', 'DISTRIBUTOR', 'UNBRANDED'],
  })
  brandOwnership!: string;

  @Prop({ required: true, min: 1 })
  expectedProductCount!: number;

  @Prop({ required: true })
  productOrigin!: string;

  @Prop({ type: [String], default: [] })
  requiredCategoryLicences!: string[];
}
export const SellerProductInfoRecordSchema = SchemaFactory.createForClass(SellerProductInfoRecord);

export type SellerAgreementRecordDocument = HydratedDocument<SellerAgreementRecord>;

@Schema({ timestamps: true, collection: 'seller_agreements' })
export class SellerAgreementRecord {
  @Prop({ required: true, index: true })
  sellerId!: string;

  @Prop({ required: true })
  version!: string;

  @Prop({ required: true })
  sellerTermsAndConditions!: boolean;

  @Prop({ required: true })
  privacyPolicy!: boolean;

  @Prop({ required: true })
  commissionAndMarketplaceFees!: boolean;

  @Prop({ required: true })
  returnAndRefundPolicy!: boolean;

  @Prop({ required: true })
  productAuthenticityDeclaration!: boolean;

  @Prop({ required: true })
  taxComplianceDeclaration!: boolean;

  @Prop({ required: true })
  prohibitedProductsPolicy!: boolean;

  @Prop({ type: String, default: null })
  ipAddress!: string | null;

  @Prop({ required: true })
  acceptedAt!: Date;
}
export const SellerAgreementRecordSchema = SchemaFactory.createForClass(SellerAgreementRecord);

export type SellerVerificationRecordDocument = HydratedDocument<SellerVerificationRecord>;

@Schema({ timestamps: true, collection: 'seller_verifications' })
export class SellerVerificationRecord {
  @Prop({ required: true, unique: true, index: true })
  sellerId!: string;

  @Prop({ default: false })
  emailVerified!: boolean;

  @Prop({ default: false })
  mobileVerified!: boolean;

  @Prop({ default: false })
  panVerified!: boolean;

  @Prop({ default: false })
  gstVerified!: boolean;

  @Prop({ default: false })
  bankVerified!: boolean;

  @Prop({ default: false })
  documentsVerified!: boolean;

  @Prop({ type: String, default: null })
  reviewedBy!: string | null;

  @Prop({ type: String, default: null })
  reviewNotes!: string | null;

  @Prop({ type: Date, default: null })
  lastReviewedAt!: Date | null;
}
export const SellerVerificationRecordSchema =
  SchemaFactory.createForClass(SellerVerificationRecord);

export type SellerAuditLogRecordDocument = HydratedDocument<SellerAuditLogRecord>;

@Schema({ timestamps: true, collection: 'seller_audit_logs' })
export class SellerAuditLogRecord {
  @Prop({ required: true, index: true })
  sellerId!: string;

  @Prop({ required: true })
  actorId!: string;

  @Prop({ required: true })
  actorRole!: string;

  @Prop({ required: true })
  action!: string;

  @Prop({ type: String, default: null })
  previousStatus!: string | null;

  @Prop({ type: String, default: null })
  newStatus!: string | null;

  @Prop({ type: String, default: null })
  notes!: string | null;

  @Prop({ type: Object, default: {} })
  metadata!: Record<string, unknown>;
}
export const SellerAuditLogRecordSchema = SchemaFactory.createForClass(SellerAuditLogRecord);
SellerAuditLogRecordSchema.index({ sellerId: 1, createdAt: -1 });
