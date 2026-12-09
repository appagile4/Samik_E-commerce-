import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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
  Min,
} from 'class-validator';
import { DeliveryPartnerStatus, NEPAL_DEFAULTS } from '@app/common';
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

  @ApiProperty({ enum: ['BICYCLE', 'MOTORCYCLE', 'SCOOTER', 'VAN'] })
  @IsEnum(['BICYCLE', 'MOTORCYCLE', 'SCOOTER', 'VAN'])
  vehicleType!: 'BICYCLE' | 'MOTORCYCLE' | 'SCOOTER' | 'VAN';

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  compensationModelType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  trainingCompleted?: boolean;
}

export class UpdatePartnerLocationDto {
  @ApiProperty({ example: 27.7025 })
  @IsLatitude()
  lat!: number;

  @ApiProperty({ example: 85.3189 })
  @IsLongitude()
  lng!: number;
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
}
