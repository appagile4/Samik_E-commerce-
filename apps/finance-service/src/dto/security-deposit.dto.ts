import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
} from 'class-validator';
import { PaymentMethod } from '@app/common';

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
