import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  ALL_DELIVERY_VEHICLE_CATEGORIES,
  DeliveryDutyStatus,
  DeliveryPartnerStatus,
  DeliveryStatus,
} from '@app/common';

export type DeliveryPartnerDocument = HydratedDocument<DeliveryPartner>;

@Schema({ timestamps: true, collection: 'logistics_delivery_partners' })
export class DeliveryPartner {
  @Prop({ required: true, unique: true, index: true })
  userId!: string;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ required: true })
  phone!: string;

  @Prop({ required: true })
  citizenshipNumber!: string;

  @Prop({ required: true })
  province!: string;

  @Prop({ required: true })
  district!: string;

  @Prop({ required: true })
  municipality!: string;

  @Prop({ required: true, enum: ALL_DELIVERY_VEHICLE_CATEGORIES })
  vehicleType!: string;

  @Prop({ type: String, default: null })
  vehicleBrand!: string | null;

  @Prop({ type: String, default: null })
  vehicleModel!: string | null;

  @Prop({ type: String, default: null })
  fuelType!: string | null;

  @Prop({ default: 20 })
  vehicleCapacityKg!: number;

  @Prop({ type: String, default: null })
  vehiclePhotoUrl!: string | null;

  @Prop({ type: String, default: null })
  vehicleRegistrationNumber!: string | null;

  @Prop({ type: String, default: null })
  drivingLicenseNumber!: string | null;

  @Prop({ type: Object, required: true })
  emergencyContact!: { name: string; phone: string; relation: string };

  @Prop({ type: [Object], default: [] })
  documents!: Array<{ docType: string; cloudinaryPublicId: string; uploadedAt: string }>;

  @Prop({
    type: String,
    enum: Object.values(DeliveryPartnerStatus),
    default: DeliveryPartnerStatus.SUBMITTED,
    index: true,
  })
  status!: DeliveryPartnerStatus;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  @Prop({ default: false, index: true })
  isOnline!: boolean;

  @Prop({ default: 0 })
  activeDeliveriesCount!: number;

  @Prop({ default: 3 })
  maxConcurrentDeliveries!: number;

  @Prop({ default: 100 })
  acceptanceRatePct!: number;

  @Prop({ type: Number, default: null })
  lastLat!: number | null;

  @Prop({ type: Number, default: null })
  lastLng!: number | null;

  @Prop({ type: Date, default: null })
  lastLocationAt!: Date | null;

  @Prop({ type: String, default: null })
  dateOfBirth!: string | null;

  @Prop({ type: String, default: null })
  currentAddress!: string | null;

  @Prop({ type: String, default: null })
  permanentAddress!: string | null;

  @Prop({ type: String, default: null })
  profilePhotoUrl!: string | null;

  @Prop({ type: String, default: null })
  govIdType!: string | null;

  @Prop({ type: String, default: null })
  maskedGovId!: string | null;

  @Prop({ type: String, default: 'FULL_TIME', enum: ['FULL_TIME', 'PART_TIME'] })
  workType!: string;

  @Prop({ type: [String], default: [] })
  preferredZones!: string[];

  @Prop({ default: 15 })
  maxDistanceKm!: number;

  @Prop({ default: false })
  trainingCompleted!: boolean;

  @Prop({ default: 'BASE_PLUS_DISTANCE' })
  compensationModelType!: string;

  @Prop({ type: Object, default: null })
  maskedBankSummary!: {
    accountHolderName: string;
    bankName: string;
    maskedAccountNumber: string;
    ifscCode: string;
    verificationStatus: string;
  } | null;

  @Prop({ type: String, default: null })
  encryptedBankRef!: string | null;

  @Prop({ type: String, default: null, index: true })
  partnerCode!: string | null;

  @Prop({
    type: String,
    enum: Object.values(DeliveryDutyStatus),
    default: DeliveryDutyStatus.OFFLINE,
    index: true,
  })
  dutyStatus!: DeliveryDutyStatus;

  @Prop({ type: Date, default: null })
  lastHeartbeatAt!: Date | null;

  @Prop({ type: String, default: null, index: true })
  assignedZoneId!: string | null;

  @Prop({ type: String, default: null })
  assignedZoneName!: string | null;

  @Prop({ default: 'PENDING' })
  securityDepositStatus!: string;

  @Prop({ default: 'PENDING' })
  bankVerificationStatus!: string;

  @Prop({ default: 5.0 })
  customerRating!: number;

  @Prop({ default: 0 })
  totalRatingsCount!: number;

  @Prop({ default: 0 })
  completedDeliveriesCount!: number;

  @Prop({ default: 0 })
  failedDeliveriesCount!: number;

  @Prop({ default: 0 })
  onTimeDeliveriesCount!: number;

  @Prop({ default: 0 })
  cancelledDeliveriesCount!: number;

  @Prop({ default: 0 })
  avgDeliveryMinutes!: number;

  @Prop({ type: String, default: null })
  internalAdminRemarks!: string | null;

  @Prop({ type: [Object], default: [] })
  kycAuditTrail!: Array<{
    actorId: string;
    action: string;
    status: string;
    notes?: string;
    at: string;
  }>;
}
export const DeliveryPartnerSchema = SchemaFactory.createForClass(DeliveryPartner);

export type DeliveryPartnerApplicationDocument = HydratedDocument<DeliveryPartnerApplication>;

@Schema({ timestamps: true, collection: 'logistics_partner_applications' })
export class DeliveryPartnerApplication {
  @Prop({ required: true, unique: true, index: true })
  userId!: string;

  @Prop({ required: true, unique: true })
  applicationId!: string;

  @Prop({
    type: String,
    enum: Object.values(DeliveryPartnerStatus),
    default: DeliveryPartnerStatus.DRAFT,
    index: true,
  })
  status!: DeliveryPartnerStatus;

  @Prop({ default: 1 })
  currentStep!: number;

  @Prop({ type: Object, default: {} })
  personalInfo!: Record<string, unknown>;

  @Prop({ type: Object, default: {} })
  locationInfo!: Record<string, unknown>;

  @Prop({ type: Object, default: {} })
  vehicleInfo!: Record<string, unknown>;

  @Prop({ type: Object, default: {} })
  identityInfoEncrypted!: Record<string, unknown>;

  @Prop({ type: Object, default: {} })
  bankInfoEncrypted!: Record<string, unknown>;

  @Prop({ type: Object, default: {} })
  workPreferences!: Record<string, unknown>;

  @Prop({ type: [Object], default: [] })
  documents!: Array<{
    docType: string;
    cloudinaryPublicId: string;
    originalFileName: string;
    verified: boolean;
    uploadedAt: string;
  }>;

  @Prop({ type: [Object], default: [] })
  acceptedPolicies!: Array<{
    policyType: string;
    version: string;
    acceptedAt: string;
  }>;

  @Prop({ type: String, default: null })
  rejectionReason!: string | null;

  @Prop({ type: String, default: null })
  reviewedBy!: string | null;

  @Prop({ type: Date, default: null })
  submittedAt!: Date | null;
}
export const DeliveryPartnerApplicationSchema = SchemaFactory.createForClass(
  DeliveryPartnerApplication,
);

export type DeliveryJobDocument = HydratedDocument<DeliveryJob>;

@Schema({ timestamps: true, collection: 'logistics_deliveries' })
export class DeliveryJob {
  @Prop({ required: true, index: true })
  suborderId!: string;

  @Prop({ required: true, index: true })
  orderId!: string;

  @Prop({ required: true })
  vendorId!: string;

  @Prop({ required: true })
  storeId!: string;

  @Prop({ required: true })
  pickupLat!: number;

  @Prop({ required: true })
  pickupLng!: number;

  @Prop({ required: true })
  dropLat!: number;

  @Prop({ required: true })
  dropLng!: number;

  @Prop({ required: true })
  distanceKm!: number;

  @Prop({ default: '0.00' })
  codAmountToCollect!: string;

  @Prop({
    type: String,
    enum: Object.values(DeliveryStatus),
    default: DeliveryStatus.CREATED,
    index: true,
  })
  status!: DeliveryStatus;

  @Prop({ type: String, default: null, index: true })
  offeredPartnerId!: string | null;

  @Prop({ type: Date, default: null })
  offerExpiresAt!: Date | null;

  @Prop({ type: String, default: null, index: true })
  assignedPartnerId!: string | null;

  @Prop({ type: [String], default: [] })
  rejectedPartnerIds!: string[];

  @Prop({ required: true })
  deliveryOtpHash!: string;

  @Prop({ type: [Object], default: [] })
  statusHistory!: Array<{
    from: DeliveryStatus | null;
    to: DeliveryStatus;
    actorId: string;
    note?: string;
    at: string;
  }>;

  @Prop({ default: 'FORWARD', enum: ['FORWARD', 'REVERSE'], index: true })
  jobType!: 'FORWARD' | 'REVERSE';

  @Prop({ type: String, default: null, index: true })
  returnRequestId!: string | null;

  @Prop({ default: 1 })
  packageCount!: number;

  @Prop({ type: String, default: null })
  barcodeScanned!: string | null;

  @Prop({ type: String, default: null })
  pickupProofUrl!: string | null;

  @Prop({ type: String, default: null })
  deliveryProofUrl!: string | null;

  @Prop({ type: String, default: null })
  failureReason!: string | null;

  @Prop({ type: Date, default: null })
  failedAt!: Date | null;

  @Prop({ type: Object, default: null })
  gpsAtDelivery!: { lat: number; lng: number } | null;

  @Prop({ type: Date, default: null })
  completedAt!: Date | null;

  @Prop({
    type: String,
    default: 'FORWARD',
    enum: [
      'FORWARD',
      'RETURN_PICKUP',
      'REPLACEMENT_COLLECT_AND_DELIVER',
      'REPLACEMENT_DELIVERY',
    ],
    index: true,
  })
  taskKind!:
    | 'FORWARD'
    | 'RETURN_PICKUP'
    | 'REPLACEMENT_COLLECT_AND_DELIVER'
    | 'REPLACEMENT_DELIVERY';

  @Prop({ type: String, default: null, index: true })
  replacementRequestId!: string | null;

  @Prop({ type: String, default: null, index: true })
  batchId!: string | null;

  @Prop({ default: 1 })
  routeStopOrder!: number;

  @Prop({ type: String, default: null })
  pickupAddress!: string | null;

  @Prop({ type: String, default: null })
  dropAddress!: string | null;

  @Prop({ type: String, default: null })
  customerName!: string | null;

  @Prop({ type: String, default: null })
  customerPhone!: string | null;

  @Prop({ type: String, default: null })
  sellerName!: string | null;

  @Prop({ type: String, default: null })
  sellerPhone!: string | null;

  @Prop({ type: String, default: null, index: true })
  zoneId!: string | null;

  @Prop({ type: String, default: null })
  zoneName!: string | null;

  @Prop({ default: 1 })
  packageWeightKg!: number;

  @Prop({ default: false })
  isHeavyOrBulk!: boolean;

  @Prop({ default: false })
  isPriority!: boolean;

  @Prop({ default: 18 })
  estimatedDurationMin!: number;

  @Prop({ type: String, default: null })
  routePolyline!: string | null;

  @Prop({ type: String, default: null })
  routeProvider!: string | null;

  @Prop({ default: 0 })
  pickupWaitMinutes!: number;

  @Prop({ type: Date, default: null })
  arrivedAtPickupAt!: Date | null;

  @Prop({ type: Date, default: null })
  pickedUpAt!: Date | null;

  @Prop({ type: Date, default: null })
  arrivedAtCustomerAt!: Date | null;

  @Prop({ default: false })
  oldItemCollected!: boolean;

  @Prop({ type: String, default: null })
  oldItemProofUrl!: string | null;

  @Prop({ default: '0.00' })
  codCollectedAmount!: string;

  @Prop({ type: String, default: null })
  codCollectionMethod!: string | null;

  @Prop({ default: false })
  isNightDelivery!: boolean;

  @Prop({ type: String, default: null })
  dispatchUniqueKey!: string | null;
}
export const DeliveryJobSchema = SchemaFactory.createForClass(DeliveryJob);
DeliveryJobSchema.index({ dispatchUniqueKey: 1 }, { unique: true, sparse: true });

export type WarehouseDocument = HydratedDocument<Warehouse>;

@Schema({ timestamps: true, collection: 'logistics_warehouses' })
export class Warehouse {
  @Prop({ required: true, index: true })
  sellerId!: string;

  @Prop({ required: true, index: true })
  ownerUserId!: string;

  @Prop({ type: String, default: null, index: true })
  vendorId!: string | null;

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

  @Prop({ required: true })
  warehouseType!: string;

  @Prop({ type: Number, default: null })
  lat!: number | null;

  @Prop({ type: Number, default: null })
  lng!: number | null;

  @Prop({ default: true })
  isPrimary!: boolean;
}
export const WarehouseSchema = SchemaFactory.createForClass(Warehouse);

export type DeliveryZoneDocument = HydratedDocument<DeliveryZone>;

@Schema({ timestamps: true, collection: 'logistics_zones' })
export class DeliveryZone {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, unique: true, uppercase: true, trim: true, index: true })
  code!: string;

  @Prop({ required: true })
  city!: string;

  @Prop({ required: true })
  province!: string;

  @Prop({ required: true })
  centerLat!: number;

  @Prop({ required: true })
  centerLng!: number;

  @Prop({ default: 10 })
  radiusKm!: number;

  @Prop({ type: [Object], default: [] })
  polygonCoords!: Array<{ lat: number; lng: number }>;

  @Prop({ default: true, index: true })
  isActive!: boolean;

  @Prop({ default: 1.0 })
  surgeMultiplier!: number;

  @Prop({ type: [String], default: [] })
  allowedVehicleTypes!: string[];

  @Prop({ type: String, default: null })
  createdBy!: string | null;
}
export const DeliveryZoneSchema = SchemaFactory.createForClass(DeliveryZone);

export type DeliveryBatchDocument = HydratedDocument<DeliveryBatch>;

@Schema({ timestamps: true, collection: 'logistics_delivery_batches' })
export class DeliveryBatch {
  @Prop({ required: true, unique: true, index: true })
  batchCode!: string;

  @Prop({ type: String, default: null, index: true })
  partnerId!: string | null;

  @Prop({ type: [String], default: [] })
  deliveryIds!: string[];

  @Prop({ type: String, default: null })
  zoneId!: string | null;

  @Prop({ type: String, default: null })
  vehicleType!: string | null;

  @Prop({ type: [Object], default: [] })
  stopsJson!: Array<{
    stopOrder: number;
    stopType: 'PICKUP' | 'DROP' | 'RETURN_PICKUP' | 'RETURN_DROP';
    deliveryId: string;
    orderId: string;
    label: string;
    address?: string | null;
    lat: number;
    lng: number;
    status: string;
  }>;

  @Prop({ default: 0 })
  totalDistanceKm!: number;

  @Prop({ default: 0 })
  estimatedDurationMin!: number;

  @Prop({ type: String, default: null })
  routePolyline!: string | null;

  @Prop({
    default: 'OPEN',
    enum: ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
    index: true,
  })
  status!: string;

  @Prop({ type: String, default: null })
  createdBy!: string | null;
}
export const DeliveryBatchSchema = SchemaFactory.createForClass(DeliveryBatch);

export type DeliveryAttendanceLogDocument = HydratedDocument<DeliveryAttendanceLog>;

@Schema({ timestamps: true, collection: 'logistics_attendance_logs' })
export class DeliveryAttendanceLog {
  @Prop({ required: true, index: true })
  partnerId!: string;

  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ required: true })
  dutyStatus!: string;

  @Prop({ required: true })
  shiftStartedAt!: Date;

  @Prop({ type: Date, default: null })
  shiftEndedAt!: Date | null;

  @Prop({ type: Date, default: null })
  breakStartedAt!: Date | null;

  @Prop({ default: 0 })
  breakMinutesTotal!: number;

  @Prop({ default: 0 })
  totalOnlineMinutes!: number;

  @Prop({ default: 0 })
  deliveriesCompletedDuringShift!: number;

  @Prop({ type: String, default: null })
  disconnectReason!: string | null;

  @Prop({ default: true, index: true })
  isActive!: boolean;
}
export const DeliveryAttendanceLogSchema = SchemaFactory.createForClass(DeliveryAttendanceLog);
