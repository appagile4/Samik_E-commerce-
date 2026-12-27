import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { NEPAL_DEFAULTS } from '@app/common';

export type CustomerProfileDocument = HydratedDocument<CustomerProfile>;

@Schema({ timestamps: true, collection: 'customer_profiles' })
export class CustomerProfile {
  @Prop({ required: true, unique: true, index: true })
  userId!: string;

  @Prop({ required: true, lowercase: true })
  email!: string;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ type: String, default: null })
  phone!: string | null;

  @Prop({
    type: String,
    enum: ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'],
    default: 'PREFER_NOT_TO_SAY',
  })
  gender!: string;

  @Prop({ type: String, default: null })
  avatarUrl!: string | null;

  @Prop({ default: 'en' })
  preferredLanguage!: string;

  @Prop({ default: NEPAL_DEFAULTS.CURRENCY })
  preferredCurrency!: string;

  @Prop({ default: false })
  deletionRequested!: boolean;

  @Prop({ type: Date, default: null })
  deletionRequestedAt!: Date | null;

  @Prop({ type: Date, default: null })
  deletedAt!: Date | null;
}
export const CustomerProfileSchema = SchemaFactory.createForClass(CustomerProfile);

export type CustomerAddressDocument = HydratedDocument<CustomerAddress>;

@Schema({ timestamps: true, collection: 'customer_addresses' })
export class CustomerAddress {
  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ required: true, trim: true })
  phone!: string;

  @Prop({ required: true, enum: NEPAL_DEFAULTS.PROVINCES })
  province!: string;

  @Prop({ required: true, trim: true })
  district!: string;

  @Prop({ required: true, trim: true })
  municipality!: string;

  @Prop({ required: true, min: 1, max: 35 })
  wardNumber!: number;

  @Prop({ required: true, trim: true })
  street!: string;

  @Prop({ type: String, default: null, trim: true })
  pinCode!: string | null;

  @Prop({ type: String, default: null })
  houseNumber!: string | null;

  @Prop({ type: String, default: null })
  landmark!: string | null;

  @Prop({ required: true })
  latitude!: number;

  @Prop({ required: true })
  longitude!: number;

  @Prop({ type: String, default: null })
  deliveryInstructions!: string | null;

  @Prop({ default: 'HOME', enum: ['HOME', 'WORK', 'OFFICE', 'OTHER'] })
  label!: string;

  @Prop({ default: false })
  isDefault!: boolean;
}
export const CustomerAddressSchema = SchemaFactory.createForClass(CustomerAddress);
CustomerAddressSchema.index({ userId: 1, isDefault: -1 });
