import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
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
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const trimOptionalUpper = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const cleaned = value.trim();
  return cleaned ? cleaned.toUpperCase() : undefined;
};

const trimOptionalString = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const cleaned = value.trim();
  return cleaned || undefined;
};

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
  @Transform(trimString)
  @IsString({ message: 'Ticket subject must be text.' })
  @MinLength(4, { message: 'Ticket subject must be at least 4 characters long.' })
  @MaxLength(160, { message: 'Ticket subject cannot exceed 160 characters.' })
  subject!: string;

  @ApiProperty()
  @Transform(trimString)
  @IsString({ message: 'Ticket description must be text.' })
  @MinLength(5, { message: 'Please provide an issue description of at least 5 characters.' })
  @MaxLength(4000, { message: 'Description cannot exceed 4000 characters.' })
  description!: string;

  @ApiPropertyOptional({ default: 'GENERAL' })
  @IsOptional()
  @Transform(trimOptionalUpper)
  @IsString({ message: 'Category must be a valid string.' })
  @Matches(/^[A-Z0-9_ -]{2,60}$/, {
    message: 'Category must contain 2–60 letters, numbers, spaces, hyphens, or underscores.',
  })
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimOptionalUpper)
  @IsString({ message: 'Subcategory must be text.' })
  @MaxLength(60, { message: 'Subcategory cannot exceed 60 characters.' })
  subcategory?: string;

  @ApiPropertyOptional({ enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], default: 'MEDIUM' })
  @IsOptional()
  @IsEnum(['LOW', 'MEDIUM', 'HIGH', 'URGENT'], {
    message: 'Priority must be one of LOW, MEDIUM, HIGH, or URGENT.',
  })
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimOptionalString)
  @IsString({ message: 'Related user reference must be text.' })
  @MaxLength(120, { message: 'Related user reference cannot exceed 120 characters.' })
  relatedUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimOptionalString)
  @IsString({ message: 'Related order ID must be text.' })
  @MaxLength(80, { message: 'Related order ID cannot exceed 80 characters.' })
  relatedOrderId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimOptionalUpper)
  @IsString({ message: 'Order number must be text.' })
  @Matches(/^[A-Z0-9-]{4,40}$/, {
    message: 'Order number must be 4–40 characters using letters, numbers, or hyphens.',
  })
  orderNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimOptionalString)
  @IsString({ message: 'Assignee selection must be text.' })
  @MaxLength(80, { message: 'Assignee identifier cannot exceed 80 characters.' })
  assignToAgentId?: string;

  @ApiPropertyOptional({ type: [SupportAttachmentInputDto] })
  @IsOptional()
  @IsArray({ message: 'Attachments must be an array.' })
  @ArrayMaxSize(6, { message: 'Maximum 6 attachments allowed per ticket.' })
  @ValidateNested({ each: true })
  @Type(() => SupportAttachmentInputDto)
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
  @ArrayMaxSize(20)
  tags?: string[];

  @ApiPropertyOptional({ isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  steps?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(3000)
  replyTemplate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  escalationCriteria?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  slaHint?: string;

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
