import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  ALL_DELIVERY_VEHICLE_CATEGORIES,
  DeliveryPartnerStatus,
  DeliveryRejectionCategory,
  NEPAL_DEFAULTS,
} from '@app/common';
import { IsNepalPhone } from '@app/validation';

export class SubmitPartnerOnboardingDto {
  @ApiProperty({ example: 'Bikash Tamang' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiProperty({ example: '+9779841000001' })
  @IsNepalPhone()
  phone!: string;

  @ApiProperty()
  @IsString()
  citizenshipNumber!: string;

  @ApiProperty({ enum: NEPAL_DEFAULTS.PROVINCES })
  @IsEnum(NEPAL_DEFAULTS.PROVINCES)
  province!: string;

  @ApiProperty()
  @IsString()
  district!: string;

  @ApiProperty()
  @IsString()
  municipality!: string;

  @ApiProperty({ enum: ALL_DELIVERY_VEHICLE_CATEGORIES })
  @IsEnum(ALL_DELIVERY_VEHICLE_CATEGORIES)
  vehicleType!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vehicleRegistrationNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  drivingLicenseNumber?: string;

  @ApiProperty({ example: { name: 'Maya Tamang', phone: '+9779841000002', relation: 'Spouse' } })
  @IsObject()
  emergencyContact!: { name: string; phone: string; relation: string };
}

export class ReviewPartnerDto {
  @ApiProperty({ enum: DeliveryPartnerStatus })
  @IsEnum(DeliveryPartnerStatus)
  status!: DeliveryPartnerStatus;

  @ApiPropertyOptional({ enum: DeliveryRejectionCategory })
  @ValidateIf((o: ReviewPartnerDto) => o.status === DeliveryPartnerStatus.REJECTED)
  @IsEnum(DeliveryRejectionCategory, {
    message: 'Please select a valid rejection category.',
  })
  rejectionCategory?: DeliveryRejectionCategory;

  @ApiPropertyOptional()
  @ValidateIf((o: ReviewPartnerDto) => o.status === DeliveryPartnerStatus.REJECTED)
  @IsString({ message: 'Rejection reason must be valid text.' })
  @IsNotEmpty({ message: 'Rejection reason is required when rejecting a delivery rider.' })
  @MinLength(5, { message: 'Rejection reason must be at least 5 characters long.' })
  @MaxLength(1000, { message: 'Rejection reason cannot exceed 1000 characters.' })
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  compensationModelType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  trainingCompleted?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignedZoneId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignedZoneName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vehicleType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  internalRemarks?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  documentDecisions?: Array<{ docType: string; verified: boolean; note?: string }>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class RejectDeliveryPartnerDto {
  @ApiProperty({ enum: DeliveryRejectionCategory })
  @IsEnum(DeliveryRejectionCategory, {
    message: 'Please select a valid rejection category.',
  })
  rejectionCategory!: DeliveryRejectionCategory;

  @ApiProperty({ example: 'Submitted citizenship document photo is blurred and unreadable.' })
  @IsString({ message: 'Rejection reason must be valid text.' })
  @IsNotEmpty({ message: 'Rejection reason is required.' })
  @MinLength(5, { message: 'Rejection reason must be at least 5 characters long.' })
  @MaxLength(1000, { message: 'Rejection reason cannot exceed 1000 characters.' })
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  internalRemarks?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  documentDecisions?: Array<{ docType: string; verified: boolean; note?: string }>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  idempotencyKey?: string;
}

export class UpdatePartnerLocationDto {
  @ApiProperty({ example: 27.7025 })
  @IsLatitude()
  lat!: number;

  @ApiProperty({ example: 85.3189 })
  @IsLongitude()
  lng!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  heading?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  speedKmh?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  batteryPct?: number;
}

export class RequestDispatchDto {
  @ApiProperty()
  @IsString()
  orderId!: string;

  @ApiProperty()
  @IsString()
  suborderId!: string;

  @ApiProperty()
  @IsString()
  vendorId!: string;

  @ApiProperty()
  @IsString()
  storeId!: string;

  @ApiProperty()
  @IsLatitude()
  pickupLat!: number;

  @ApiProperty()
  @IsLongitude()
  pickupLng!: number;

  @ApiProperty()
  @IsLatitude()
  dropLat!: number;

  @ApiProperty()
  @IsLongitude()
  dropLng!: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  distanceKm!: number;

  @ApiPropertyOptional({ default: '0.00' })
  @IsOptional()
  @IsString()
  codAmountToCollect?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pickupAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  dropAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sellerName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sellerPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  zoneId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  packageWeightKg?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isHeavyOrBulk?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPriority?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  packingDurationMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  packingReadyAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  preparationStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categorySlug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  productIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  maxAssignmentDeadlineAt?: string;
}

export class CompleteDeliveryOtpDto {
  @ApiProperty({ example: '749201' })
  @IsString()
  @Length(6, 6)
  otp!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  adminExceptionOverride?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  exceptionReason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deliveryProofUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLatitude()
  gpsLat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLongitude()
  gpsLng?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  codCollectedAmount?: string;

  @ApiPropertyOptional({ enum: ['CASH', 'UPI', 'NONE'] })
  @IsOptional()
  @IsString()
  codCollectionMethod?: string;
}

export class SavePartnerApplicationStepDto {
  @ApiProperty({ minimum: 1, maximum: 7 })
  @IsNumber()
  @Min(1)
  step!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  personalInfo?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  locationInfo?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  vehicleInfo?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  identityInfo?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  bankInfo?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  workPreferences?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  documents?: Array<{
    docType: string;
    cloudinaryPublicId: string;
    originalFileName: string;
  }>;

  @ApiPropertyOptional()
  @IsOptional()
  acceptedPolicies?: Array<{ policyType: string; version: string }>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  submit?: boolean;
}

export class MarkDeliveryPickupDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  barcodeScanned?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pickupProofUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(1)
  packageCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  saveProofOnly?: boolean;
}

export class VerifySellerPickupOtpDto {
  @ApiProperty({ example: '482910' })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Pickup OTP must be a valid 6-digit numeric code' })
  otp!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}

export class ReportFailedDeliveryDto {
  @ApiProperty({ example: 'CUSTOMER_UNAVAILABLE' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  proofUrl?: string;
}

export class CreateReversePickupDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  returnRequestId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  orderId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  suborderId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  vendorId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  storeId!: string;

  @ApiProperty()
  @IsLatitude()
  pickupLat!: number;

  @ApiProperty()
  @IsLongitude()
  pickupLng!: number;

  @ApiPropertyOptional({ default: 3 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  distanceKm?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  dropLat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  dropLng?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pickupAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  dropAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerPhone?: string;
}

export class PartnerDutyToggleDto {
  @ApiProperty({ enum: ['GO_ONLINE', 'GO_OFFLINE', 'START_BREAK', 'END_BREAK'] })
  @IsEnum(['GO_ONLINE', 'GO_OFFLINE', 'START_BREAK', 'END_BREAK'])
  action!: 'GO_ONLINE' | 'GO_OFFLINE' | 'START_BREAK' | 'END_BREAK';

  @ApiPropertyOptional()
  @IsOptional()
  @IsLatitude()
  lat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsLongitude()
  lng?: number;
}

export class SignedPartnerDocUploadDto {
  @ApiProperty({ example: 'DRIVING_LICENSE' })
  @IsString()
  @IsNotEmpty()
  docType!: string;

  @ApiPropertyOptional({ example: 'image/jpeg' })
  @IsOptional()
  @IsString()
  mimeType?: string;

  @ApiPropertyOptional({ example: 512000 })
  @IsOptional()
  @IsNumber()
  sizeBytes?: number;
}

export class UpsertDeliveryZoneDto {
  @ApiProperty({ example: 'Kathmandu Ring Road Core' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'KTM-CORE' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Kathmandu' })
  @IsString()
  @IsNotEmpty()
  city!: string;

  @ApiProperty({ example: 'Bagmati' })
  @IsString()
  @IsNotEmpty()
  province!: string;

  @ApiProperty()
  @IsLatitude()
  centerLat!: number;

  @ApiProperty()
  @IsLongitude()
  centerLng!: number;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @IsNumber()
  @Min(0.5)
  radiusKm?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  polygonCoords?: Array<{ lat: number; lng: number }>;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 1.0 })
  @IsOptional()
  @IsNumber()
  @Min(0.5)
  surgeMultiplier?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  allowedVehicleTypes?: string[];
}

export class AdminManualAssignDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  partnerId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

export class AdminCreateBatchDto {
  @ApiProperty()
  @IsArray()
  deliveryIds!: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  partnerId?: string;
}

export class CreateReplacementDeliveryDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  replacementRequestId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  orderId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  suborderId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  vendorId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  storeId!: string;

  @ApiProperty()
  @IsLatitude()
  pickupLat!: number;

  @ApiProperty()
  @IsLongitude()
  pickupLng!: number;

  @ApiProperty()
  @IsLatitude()
  dropLat!: number;

  @ApiProperty()
  @IsLongitude()
  dropLng!: number;

  @ApiPropertyOptional({ default: 3 })
  @IsOptional()
  @IsNumber()
  distanceKm?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  collectOldItemFirst?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  pickupAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  dropAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerPhone?: string;
}

export class UpdateDispatchOpsConfigDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(1)
  defaultPackingMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  categoryPackingMinutes?: Record<string, number>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(10)
  offerCountdownSeconds?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(1)
  maxAssignmentMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  arrivalMatchToleranceMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(15)
  gpsFreshnessMaxSeconds?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(1)
  assignmentRadiusKm?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(1)
  maxConcurrentDeliveriesPerPartner?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(1)
  maxActiveOffersPerPartner?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  pickupWaitGraceMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(1)
  customerHandoverWindowMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(5)
  locationUpdateIntervalSeconds?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  recalculateOnPackingDelay?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  scoringWeights?: {
    arrivalMatchWeight?: number;
    travelTimeWeight?: number;
    freshnessWeight?: number;
    reliabilityWeight?: number;
    workloadWeight?: number;
  };
}

export class UpdateSellerPackingProfileDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(1)
  defaultPackingMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  busyDayMode?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  busyDayExtraMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  categoryPackingMinutes?: Record<string, number>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  productPackingMinutes?: Record<string, number>;
}

export class UpdateOrderPackingEstimateDto {
  @ApiProperty()
  @IsNumber()
  @Min(0)
  packingDurationMin!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  preparationStatus?: 'CONFIRMED' | 'PACKING' | 'DELAYED' | 'READY_FOR_PICKUP';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CustomerConfirmHandoverDto {
  @ApiPropertyOptional({ enum: ['IN_APP_BUTTON', 'PUSH_NOTIFICATION', 'QR_CONFIRM'] })
  @IsOptional()
  @IsString()
  confirmationMethod?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}

export class CustomerReportHandoverIssueDto {
  @ApiProperty({ example: 'PACKAGE_DAMAGED' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  description!: string;
}

export class AdminHandoverFallbackDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;
}
