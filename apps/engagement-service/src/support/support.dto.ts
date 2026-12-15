import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class SupportAttachmentInputDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  url!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  publicId?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  mimeType!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  sizeBytes?: number;
}

export class AdminCreateSupportStaffDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  employeeId?: string;

  @ApiProperty()
  @IsEmail()
  email!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  mobileNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  profileImage?: string;

  @ApiProperty({ example: 'CUSTOMER_SUPPORT' })
  @IsString()
  @IsNotEmpty()
  departmentCode!: string;

  @ApiProperty({
    enum: ['SUPPORT_AGENT', 'SENIOR_SUPPORT_AGENT', 'SUPPORT_TEAM_LEADER', 'SUPPORT_MANAGER'],
  })
  @IsString()
  @IsNotEmpty()
  supportRole!: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];

  @ApiPropertyOptional({ enum: ['ASSIGNED_ONLY', 'TEAM', 'DEPARTMENT'], default: 'DEPARTMENT' })
  @IsOptional()
  @IsEnum(['ASSIGNED_ONLY', 'TEAM', 'DEPARTMENT'])
  ticketAccessScope?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supervisorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  teamName?: string;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  maxActiveTickets?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  joiningDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  internalNotes?: string;

  @ApiPropertyOptional({
    description: 'Initial password set by Super Admin (min 8 chars). If omitted, an activation invite email is sent.',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  password?: string;
}

export class AdminUpdateSupportStaffPasswordDto {
  @ApiProperty({ example: 'Support@2026' })
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  password!: string;

  @ApiPropertyOptional({ example: 'Support@2026' })
  @IsOptional()
  @IsString()
  confirmPassword?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  revokeSessions?: boolean;
}

export class AdminUpdateSupportStaffDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  mobileNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  profileImage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  departmentCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supportRole?: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];

  @ApiPropertyOptional({ enum: ['ASSIGNED_ONLY', 'TEAM', 'DEPARTMENT'] })
  @IsOptional()
  @IsEnum(['ASSIGNED_ONLY', 'TEAM', 'DEPARTMENT'])
  ticketAccessScope?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supervisorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  teamName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  maxActiveTickets?: number;

  @ApiPropertyOptional({
    enum: ['PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED', 'ARCHIVED'],
  })
  @IsOptional()
  @IsString()
  accountStatus?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  internalNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

export class UpsertDepartmentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  portalSlug?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ enum: ['MANUAL', 'ROUND_ROBIN', 'WORKLOAD', 'CATEGORY', 'PRIORITY'] })
  @IsOptional()
  @IsEnum(['MANUAL', 'ROUND_ROBIN', 'WORKLOAD', 'CATEGORY', 'PRIORITY'])
  autoAssignMode?: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  categories?: string[];
}

export class UpsertSupportRoleDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ isArray: true })
  @IsArray()
  @IsString({ each: true })
  permissions!: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpsertSlaRuleDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  departmentCode!: string;

  @ApiPropertyOptional({ default: 'ALL' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiProperty({ enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] })
  @IsEnum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
  priority!: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

  @ApiProperty()
  @IsInt()
  @Min(5)
  @Max(10080)
  firstResponseMinutes!: number;

  @ApiProperty()
  @IsInt()
  @Min(15)
  @Max(43200)
  resolutionMinutes!: number;

  @ApiPropertyOptional({ default: 80 })
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(99)
  warningThresholdPercent?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateDepartmentTicketDto {
  @ApiProperty()
  @IsString()
  @MinLength(4)
  subject!: string;

  @ApiProperty()
  @IsString()
  @MinLength(5)
  description!: string;

  @ApiPropertyOptional({ default: 'GENERAL' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subcategory?: string;

  @ApiPropertyOptional({ enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], default: 'MEDIUM' })
  @IsOptional()
  @IsEnum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  relatedUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  relatedOrderId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  orderNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignToAgentId?: string;

  @ApiPropertyOptional({ type: [SupportAttachmentInputDto] })
  @IsOptional()
  @IsArray()
  attachments?: SupportAttachmentInputDto[];
}

export class TicketConversationReplyDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  message!: string;

  @ApiPropertyOptional({ type: [SupportAttachmentInputDto] })
  @IsOptional()
  @IsArray()
  attachments?: SupportAttachmentInputDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  nextStatus?: string;
}

export class TicketInternalNoteDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  note!: string;

  @ApiPropertyOptional({ type: [SupportAttachmentInputDto] })
  @IsOptional()
  @IsArray()
  attachments?: SupportAttachmentInputDto[];
}

export class UpdateTicketWorkflowDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  priority?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  resolutionSummary?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}

export class AssignOrTransferTicketDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  agentUserId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  overrideLimit?: boolean;
}

export class EscalateTicketDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3)
  escalationLevel?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  escalateToAgentId?: string;
}

export class SubmitInvestigationRequestDto {
  @ApiProperty({
    enum: [
      'REFUND_APPROVAL',
      'REPLACEMENT_APPROVAL',
      'SETTLEMENT_INVESTIGATION',
      'PAYMENT_INVESTIGATION',
      'PENALTY_REVIEW',
      'PAYOUT_INVESTIGATION',
    ],
  })
  @IsString()
  @IsNotEmpty()
  requestType!: string;

  @ApiProperty()
  @IsString()
  @MinLength(8)
  summary!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class ReviewInvestigationRequestDto {
  @ApiProperty({ enum: ['IN_REVIEW', 'APPROVED', 'REJECTED'] })
  @IsEnum(['IN_REVIEW', 'APPROVED', 'REJECTED'])
  status!: 'IN_REVIEW' | 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reviewNote?: string;
}

export class UpsertKnowledgeBaseDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  title!: string;

  @ApiProperty()
  @IsString()
  @MinLength(5)
  summary!: string;

  @ApiProperty()
  @IsString()
  @MinLength(10)
  content!: string;

  @ApiProperty({ enum: ['CUSTOMER', 'SELLER', 'DELIVERY', 'INTERNAL'] })
  @IsEnum(['CUSTOMER', 'SELLER', 'DELIVERY', 'INTERNAL'])
  audience!: 'CUSTOMER' | 'SELLER' | 'DELIVERY' | 'INTERNAL';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  departmentCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  tags?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}

export class SubmitCsatDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  comment?: string;
}
