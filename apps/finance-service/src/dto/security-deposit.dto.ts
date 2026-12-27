import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { DeliveryRejectionCategory, PaymentMethod } from '@app/common';

export class UpsertSecurityDepositConfigDto {
  @ApiProperty({ example: 'MOTORCYCLE' })
  @IsString()
  @IsNotEmpty()
  vehicleType!: string;

  @ApiProperty({ example: 2000 })
  @IsNumber()
  @Min(0)
  requiredAmount!: number;

  @ApiProperty({ default: true })
  @IsBoolean()
  isDepositRequired!: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowPartialPayment?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minPartialAmount?: number;

  @ApiPropertyOptional({ default: 7 })
  @IsOptional()
  @IsInt()
  @Min(1)
  dueDaysAfterApproval?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  refundEligibilityNote?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class InitiateDepositPaymentDto {
  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.ESEWA })
  @IsEnum(PaymentMethod)
  provider!: PaymentMethod;

  @ApiPropertyOptional({ example: 1500 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  amount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class VerifyDepositPaymentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  paymentRef!: string;

  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  provider!: PaymentMethod;

  @ApiPropertyOptional()
  @IsOptional()
  payload?: Record<string, unknown>;
}

export class RequestDepositRefundDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  deactivateAccount?: boolean;
}

export class ReviewDepositRefundDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED', 'REFUNDED'] })
  @IsEnum(['APPROVED', 'REJECTED', 'REFUNDED'])
  decision!: 'APPROVED' | 'REJECTED' | 'REFUNDED';

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  deductionAmount?: number;

  @ValidateIf((o: ReviewDepositRefundDto) => Number(o.deductionAmount || 0) > 0)
  @IsString()
  @IsNotEmpty({ message: 'Documented deductionReason is required when deductionAmount > 0' })
  deductionReason?: string;

  @ValidateIf((o: ReviewDepositRefundDto) => Number(o.deductionAmount || 0) > 0)
  @IsString()
  @IsNotEmpty({ message: 'Policy basis is required when deductionAmount > 0' })
  deductionPolicyBasis?: string;

  @ValidateIf((o: ReviewDepositRefundDto) => Number(o.deductionAmount || 0) > 0)
  @IsString()
  @IsNotEmpty({ message: 'Supporting evidence URL is required when deductionAmount > 0' })
  deductionEvidenceUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  adminNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  refundReference?: string;
}

export class RaiseDepositDisputeDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  refundRequestId?: string;
}

export class AdminRecordDepositDeductionDto {
  @ApiProperty()
  @IsNumber()
  @Min(1)
  amount!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  policyBasis!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  evidenceUrl!: string;
}

export class ProcessRejectionDepositDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  partnerId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  userId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  applicationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  riderName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  riderPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  vehicleType?: string;

  @ApiProperty({ enum: DeliveryRejectionCategory })
  @IsEnum(DeliveryRejectionCategory)
  rejectionCategory!: DeliveryRejectionCategory;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  rejectionReason!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  rejectedBy!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rejectedByRole?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  rejectedAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  pendingDeliveriesCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class InitiateDepositRefundDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  adminNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  idempotencyKey?: string;
}

export class VerifyDepositRefundDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  adminNotes?: string;
}

export class RetryDepositRefundDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  adminNotes?: string;
}

export class RecordManualDepositRefundDto {
  @ApiProperty({ enum: ['BANK_TRANSFER', 'ESEWA', 'KHALTI', 'FONEPAY', 'OTHER'] })
  @IsEnum(['BANK_TRANSFER', 'ESEWA', 'KHALTI', 'FONEPAY', 'OTHER'])
  manualPaymentMethod!: 'BANK_TRANSFER' | 'ESEWA' | 'KHALTI' | 'FONEPAY' | 'OTHER';

  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Verified bank or wallet destination details are required.' })
  @MinLength(4)
  @MaxLength(255)
  manualAccountDetails!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Actual payment refund transaction reference is required.' })
  @MinLength(3)
  @MaxLength(128)
  refundReference!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Payment proof / receipt evidence URL is required.' })
  @MaxLength(500)
  manualEvidenceUrl!: string;

  @ApiProperty({ default: true })
  @IsBoolean()
  @Equals(true, {
    message: 'You must confirm that the manual refund payment was actually transferred.',
  })
  paymentConfirmed!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  adminNotes?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  deductionAmount?: number;

  @ValidateIf((o: RecordManualDepositRefundDto) => Number(o.deductionAmount || 0) > 0)
  @IsString()
  @IsNotEmpty({ message: 'Documented deductionReason is required when deductionAmount > 0' })
  deductionReason?: string;

  @ValidateIf((o: RecordManualDepositRefundDto) => Number(o.deductionAmount || 0) > 0)
  @IsString()
  @IsNotEmpty({ message: 'Policy basis is required when deductionAmount > 0' })
  deductionPolicyBasis?: string;

  @ValidateIf((o: RecordManualDepositRefundDto) => Number(o.deductionAmount || 0) > 0)
  @IsString()
  @IsNotEmpty({ message: 'Supporting evidence URL is required when deductionAmount > 0' })
  deductionEvidenceUrl?: string;
}
