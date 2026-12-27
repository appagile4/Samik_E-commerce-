import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type SupportDepartmentDocument = HydratedDocument<SupportDepartment>;

@Schema({ collection: 'support_departments', timestamps: true })
export class SupportDepartment {
  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  code!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ default: '' })
  description!: string;

  @Prop({ required: true, trim: true })
  portalSlug!: string;

  @Prop({ default: false })
  isCore!: boolean;

  @Prop({ default: true })
  isActive!: boolean;

  @Prop({
    enum: ['MANUAL', 'ROUND_ROBIN', 'WORKLOAD', 'CATEGORY', 'PRIORITY'],
    default: 'WORKLOAD',
  })
  autoAssignMode!: string;

  @Prop({ default: 0 })
  roundRobinCursor!: number;

  @Prop({ type: [String], default: [] })
  categories!: string[];

  @Prop({ default: 'system' })
  createdBy!: string;

  @Prop({ default: 'system' })
  updatedBy!: string;
}

export const SupportDepartmentSchema = SchemaFactory.createForClass(SupportDepartment);

export type SupportRoleTemplateDocument = HydratedDocument<SupportRoleTemplate>;

@Schema({ collection: 'support_roles', timestamps: true })
export class SupportRoleTemplate {
  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  code!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ default: '' })
  description!: string;

  @Prop({ type: [String], default: [] })
  permissions!: string[];

  @Prop({ default: true })
  isSystem!: boolean;

  @Prop({ default: true })
  isActive!: boolean;

  @Prop({ default: 'system' })
  updatedBy!: string;
}

export const SupportRoleTemplateSchema = SchemaFactory.createForClass(SupportRoleTemplate);

export type SupportPermissionCatalogDocument = HydratedDocument<SupportPermissionCatalog>;

@Schema({ collection: 'support_permissions', timestamps: true })
export class SupportPermissionCatalog {
  @Prop({ required: true, unique: true, trim: true })
  key!: string;

  @Prop({ required: true })
  label!: string;

  @Prop({ required: true, index: true })
  group!: string;

  @Prop({ default: '' })
  description!: string;
}

export const SupportPermissionCatalogSchema = SchemaFactory.createForClass(
  SupportPermissionCatalog,
);

export type SupportStaffProfileDocument = HydratedDocument<SupportStaffProfile>;

@Schema({ collection: 'support_staff', timestamps: true })
export class SupportStaffProfile {
  @Prop({ required: true, unique: true, index: true })
  userId!: string;

  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  employeeId!: string;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ trim: true })
  mobileNumber?: string;

  @Prop()
  profileImage?: string;

  @Prop({ required: true, uppercase: true, trim: true, index: true })
  departmentCode!: string;

  @Prop({ required: true, uppercase: true, trim: true })
  supportRole!: string;

  @Prop({ type: [String], default: [] })
  permissions!: string[];

  @Prop({ enum: ['ASSIGNED_ONLY', 'TEAM', 'DEPARTMENT'], default: 'DEPARTMENT' })
  ticketAccessScope!: string;

  @Prop({ index: true })
  supervisorId?: string;

  @Prop()
  teamName?: string;

  @Prop({ default: 25 })
  maxActiveTickets!: number;

  @Prop({
    enum: ['PENDING_ACTIVATION', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED', 'ARCHIVED'],
    default: 'PENDING_ACTIVATION',
    index: true,
  })
  accountStatus!: string;

  @Prop({ type: Date })
  joiningDate?: Date;

  @Prop()
  internalNotes?: string;

  @Prop({ default: 0 })
  activeTicketCount!: number;

  @Prop({ default: 0 })
  resolvedTicketCount!: number;

  @Prop({ type: Date, default: null })
  lastAssignedAt?: Date | null;

  @Prop({ default: 'system' })
  createdBy!: string;

  @Prop({ default: 'system' })
  updatedBy!: string;

  @Prop({ type: Date, default: null })
  archivedAt?: Date | null;
}

export const SupportStaffProfileSchema = SchemaFactory.createForClass(SupportStaffProfile);

export type SupportMessageDocument = HydratedDocument<SupportMessageRecord>;

@Schema({ collection: 'support_messages', timestamps: true })
export class SupportMessageRecord {
  @Prop({ required: true, index: true })
  ticketId!: string;

  @Prop({ required: true, index: true })
  ticketNumber!: string;

  @Prop({ required: true })
  senderId!: string;

  @Prop({ required: true })
  senderRole!: string;

  @Prop({ required: true })
  senderName!: string;

  @Prop()
  senderDepartment?: string;

  @Prop({ required: true })
  body!: string;

  @Prop({ enum: ['USER_REPLY', 'AGENT_REPLY', 'SYSTEM_EVENT'], default: 'USER_REPLY' })
  messageType!: string;

  @Prop({ type: [Object], default: [] })
  attachments!: Array<{
    url: string;
    publicId?: string;
    name: string;
    mimeType: string;
    sizeBytes?: number;
  }>;

  @Prop({ type: Date, default: null })
  readByRequesterAt?: Date | null;

  @Prop({ type: Date, default: null })
  readByAgentAt?: Date | null;
}

export const SupportMessageRecordSchema = SchemaFactory.createForClass(SupportMessageRecord);

export type SupportInternalNoteDocument = HydratedDocument<SupportInternalNoteRecord>;

@Schema({ collection: 'support_internal_notes', timestamps: true })
export class SupportInternalNoteRecord {
  @Prop({ required: true, index: true })
  ticketId!: string;

  @Prop({ required: true })
  ticketNumber!: string;

  @Prop({ required: true })
  authorId!: string;

  @Prop({ required: true })
  authorName!: string;

  @Prop({ required: true })
  authorRole!: string;

  @Prop({ required: true })
  note!: string;

  @Prop({ type: [Object], default: [] })
  attachments!: Array<{
    url: string;
    publicId?: string;
    name: string;
    mimeType: string;
    sizeBytes?: number;
  }>;
}

export const SupportInternalNoteRecordSchema = SchemaFactory.createForClass(
  SupportInternalNoteRecord,
);

export type SupportAssignmentDocument = HydratedDocument<SupportAssignmentRecord>;

@Schema({ collection: 'support_assignments', timestamps: true })
export class SupportAssignmentRecord {
  @Prop({ required: true, index: true })
  ticketId!: string;

  @Prop({ required: true })
  ticketNumber!: string;

  @Prop()
  fromAgentId?: string;

  @Prop({ required: true, index: true })
  toAgentId!: string;

  @Prop()
  toAgentName?: string;

  @Prop({ required: true, index: true })
  departmentCode!: string;

  @Prop({ required: true })
  assignedBy!: string;

  @Prop({ default: 'MANUAL' })
  assignmentMode!: string;

  @Prop()
  reason?: string;

  @Prop({ type: Date, default: null })
  acceptedAt?: Date | null;

  @Prop({ type: Date, default: null })
  unassignedAt?: Date | null;
}

export const SupportAssignmentRecordSchema = SchemaFactory.createForClass(SupportAssignmentRecord);

export type SupportSlaRuleDocument = HydratedDocument<SupportSlaRule>;

@Schema({ collection: 'support_sla_rules', timestamps: true })
export class SupportSlaRule {
  @Prop({ required: true, uppercase: true, trim: true, index: true })
  departmentCode!: string;

  @Prop({ default: 'ALL', uppercase: true, trim: true })
  category!: string;

  @Prop({ enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], required: true })
  priority!: string;

  @Prop({ required: true })
  firstResponseMinutes!: number;

  @Prop({ required: true })
  resolutionMinutes!: number;

  @Prop({ default: 80 })
  warningThresholdPercent!: number;

  @Prop({ default: true })
  isActive!: boolean;

  @Prop({ default: 'system' })
  updatedBy!: string;
}

export const SupportSlaRuleSchema = SchemaFactory.createForClass(SupportSlaRule);
SupportSlaRuleSchema.index({ departmentCode: 1, category: 1, priority: 1 }, { unique: true });

export type SupportAttachmentDocument = HydratedDocument<SupportAttachmentRecord>;

@Schema({ collection: 'support_attachments', timestamps: true })
export class SupportAttachmentRecord {
  @Prop({ required: true, index: true })
  ticketId!: string;

  @Prop()
  messageId?: string;

  @Prop({ required: true })
  uploaderId!: string;

  @Prop({ required: true })
  url!: string;

  @Prop()
  publicId?: string;

  @Prop({ required: true })
  fileName!: string;

  @Prop({ required: true })
  mimeType!: string;

  @Prop({ default: 0 })
  sizeBytes!: number;

  @Prop({ default: true })
  scannedClean!: boolean;
}

export const SupportAttachmentRecordSchema = SchemaFactory.createForClass(SupportAttachmentRecord);

export type SupportInvestigationDocument = HydratedDocument<SupportInvestigationRequest>;

@Schema({ collection: 'support_investigation_requests', timestamps: true })
export class SupportInvestigationRequest {
  @Prop({ required: true, unique: true })
  requestNumber!: string;

  @Prop({ required: true, index: true })
  ticketId!: string;

  @Prop({ required: true })
  ticketNumber!: string;

  @Prop({ required: true, index: true })
  departmentCode!: string;

  @Prop({
    enum: [
      'REFUND_APPROVAL',
      'REPLACEMENT_APPROVAL',
      'SETTLEMENT_INVESTIGATION',
      'PAYMENT_INVESTIGATION',
      'PENALTY_REVIEW',
      'PAYOUT_INVESTIGATION',
    ],
    required: true,
  })
  requestType!: string;

  @Prop({ required: true })
  requestedBy!: string;

  @Prop({ required: true })
  requestedByName!: string;

  @Prop({ required: true })
  summary!: string;

  @Prop({ type: Object, default: {} })
  metadata!: Record<string, unknown>;

  @Prop({
    enum: ['PENDING_ADMIN_REVIEW', 'IN_REVIEW', 'APPROVED', 'REJECTED'],
    default: 'PENDING_ADMIN_REVIEW',
  })
  status!: string;

  @Prop()
  reviewedBy?: string;

  @Prop()
  reviewNote?: string;
}

export const SupportInvestigationRequestSchema = SchemaFactory.createForClass(
  SupportInvestigationRequest,
);

export type SupportKnowledgeBaseDocument = HydratedDocument<SupportKnowledgeBaseArticle>;

@Schema({ collection: 'support_knowledge_base', timestamps: true })
export class SupportKnowledgeBaseArticle {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  slug!: string;

  @Prop({ required: true, trim: true })
  title!: string;

  @Prop({ required: true })
  summary!: string;

  @Prop({ required: true })
  content!: string;

  @Prop({ enum: ['CUSTOMER', 'SELLER', 'DELIVERY', 'INTERNAL'], required: true, index: true })
  audience!: string;

  @Prop({ uppercase: true, trim: true, index: true })
  departmentCode?: string;

  @Prop({ default: 'GENERAL', uppercase: true, trim: true })
  category!: string;

  @Prop({ type: [String], default: [] })
  tags!: string[];

  @Prop({ type: [String], default: [] })
  steps?: string[];

  @Prop({ default: '' })
  replyTemplate?: string;

  @Prop({ default: '' })
  escalationCriteria?: string;

  @Prop({ default: '' })
  slaHint?: string;

  @Prop({ default: true })
  isPublished!: boolean;

  @Prop({ default: 0 })
  viewCount!: number;

  @Prop({ default: 0 })
  helpfulCount!: number;

  @Prop({ type: [String], default: [] })
  helpfulVoterIds?: string[];

  @Prop({ default: 'system' })
  createdBy!: string;

  @Prop({ default: '' })
  updatedBy?: string;
}

export const SupportKnowledgeBaseArticleSchema = SchemaFactory.createForClass(
  SupportKnowledgeBaseArticle,
);

export type SupportActivityLogDocument = HydratedDocument<SupportActivityLog>;

@Schema({ collection: 'support_activity_logs', timestamps: true })
export class SupportActivityLog {
  @Prop({ required: true, index: true })
  actorId!: string;

  @Prop({ required: true })
  actorRole!: string;

  @Prop()
  actorDepartment?: string;

  @Prop({ required: true, index: true })
  action!: string;

  @Prop({ required: true })
  targetType!: string;

  @Prop({ required: true, index: true })
  targetId!: string;

  @Prop({ index: true })
  ticketId?: string;

  @Prop({ type: Object, default: null })
  beforeData?: Record<string, unknown> | null;

  @Prop({ type: Object, default: null })
  afterData?: Record<string, unknown> | null;

  @Prop()
  reason?: string;

  @Prop()
  ipAddress?: string;
}

export const SupportActivityLogSchema = SchemaFactory.createForClass(SupportActivityLog);
SupportActivityLogSchema.index({ createdAt: -1 });
