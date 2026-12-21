import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export const NOTIFICATION_CATEGORIES = [
  'GENERAL_ANNOUNCEMENT',
  'IMPORTANT_UPDATE',
  'PROMOTIONAL_OFFER',
  'ORDER_UPDATE',
  'PAYMENT_UPDATE',
  'REFUND_UPDATE',
  'RETURN_UPDATE',
  'DELIVERY_UPDATE',
  'SELLER_UPDATE',
  'ACCOUNT_UPDATE',
  'SECURITY_ALERT',
  'MAINTENANCE_ALERT',
  'SYSTEM_ANNOUNCEMENT',
  'SUPPORT_UPDATE',
  'BLOG_UPDATE',
  'CUSTOM',
] as const;

export const NOTIFICATION_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;

export const NOTIFICATION_CHANNELS = ['IN_APP', 'PUSH', 'WEB_PUSH', 'EMAIL', 'SMS'] as const;

export const AUDIENCE_MODES = [
  'EVERYONE',
  'ROLE',
  'MULTIPLE_ROLES',
  'DEPARTMENT',
  'TEAM',
  'INDIVIDUALS',
  'FILTERS',
] as const;

export type BroadcastCampaignDocument = HydratedDocument<BroadcastCampaign>;

@Schema({ timestamps: true, collection: 'broadcast_campaigns' })
export class BroadcastCampaign {
  @Prop({ required: true, trim: true })
  campaignName!: string;

  @Prop({ required: true, trim: true })
  title!: string;

  @Prop({ required: true, trim: true })
  message!: string;

  @Prop({ type: String, default: null })
  description!: string | null;

  @Prop({ type: String, default: null })
  imageUrl!: string | null;

  @Prop({ type: String, default: null })
  icon!: string | null;

  @Prop({ default: 'GENERAL_ANNOUNCEMENT', index: true })
  category!: string;

  @Prop({ type: String, default: null })
  customCategory!: string | null;

  @Prop({ default: 'NORMAL', enum: NOTIFICATION_PRIORITIES, index: true })
  priority!: string;

  @Prop({ type: String, default: null })
  actionUrl!: string | null;

  @Prop({ required: true, enum: AUDIENCE_MODES, default: 'ROLE' })
  audienceType!: string;

  @Prop({ type: Object, default: {} })
  audienceDefinition!: {
    audienceType: string;
    includeSuperAdmins?: boolean;
    selectedRoles?: string[];
    excludedRoles?: string[];
    selectedDepartments?: string[];
    selectedTeams?: string[];
    selectedUserIds?: string[];
    filters?: Record<string, unknown>;
  };

  @Prop({ type: [String], default: [], index: true })
  selectedRoles!: string[];

  @Prop({ type: [String], default: [] })
  excludedRoles!: string[];

  @Prop({ type: [String], default: [] })
  selectedDepartments!: string[];

  @Prop({ type: [String], default: [] })
  selectedTeams!: string[];

  @Prop({ type: [String], default: [] })
  selectedUserIds!: string[];

  @Prop({ type: Object, default: {} })
  filters!: Record<string, unknown>;

  @Prop({ type: [String], default: ['IN_APP'] })
  channels!: string[];

  @Prop({ type: String, default: null })
  templateId!: string | null;

  @Prop({ type: Object, default: {} })
  templateVariables!: Record<string, string>;

  @Prop({ type: Date, default: null, index: true })
  scheduleAt!: Date | null;

  @Prop({ default: 'Asia/Kathmandu' })
  timezone!: string;

  @Prop({
    default: 'DRAFT',
    enum: [
      'DRAFT',
      'PENDING_APPROVAL',
      'SCHEDULED',
      'QUEUED',
      'PROCESSING',
      'COMPLETED',
      'PARTIAL_FAILED',
      'FAILED',
      'CANCELLED',
    ],
    index: true,
  })
  status!: string;

  @Prop({ default: false })
  approvalRequired!: boolean;

  @Prop({ type: String, default: null })
  approvedBy!: string | null;

  @Prop({ type: Date, default: null })
  approvedAt!: Date | null;

  @Prop({ required: true })
  createdBy!: string;

  @Prop({ default: 'SUPER_ADMIN' })
  createdByRole!: string;

  @Prop({ type: String, default: null })
  idempotencyKey!: string | null;

  @Prop({ type: Date, default: null })
  sentAt!: Date | null;

  @Prop({ type: Date, default: null })
  cancelledAt!: Date | null;

  @Prop({ type: String, default: null })
  cancelledBy!: string | null;

  @Prop({
    type: Object,
    default: {
      estimatedRecipients: 0,
      excludedCount: 0,
      invalidContactCount: 0,
      duplicateCount: 0,
      totalJobs: 0,
      queuedCount: 0,
      processingCount: 0,
      providerAcceptedCount: 0,
      deliveredCount: 0,
      failedCount: 0,
      skippedCount: 0,
      readCount: 0,
      clickedCount: 0,
    },
  })
  stats!: {
    estimatedRecipients: number;
    excludedCount: number;
    invalidContactCount: number;
    duplicateCount: number;
    totalJobs: number;
    queuedCount: number;
    processingCount: number;
    providerAcceptedCount: number;
    deliveredCount: number;
    failedCount: number;
    skippedCount: number;
    readCount: number;
    clickedCount: number;
  };
}
export const BroadcastCampaignSchema = SchemaFactory.createForClass(BroadcastCampaign);
BroadcastCampaignSchema.index({ status: 1, scheduleAt: 1 });
BroadcastCampaignSchema.index({ createdBy: 1, createdAt: -1 });

export type NotificationDeliveryRecordDocument = HydratedDocument<NotificationDeliveryRecord>;

@Schema({ timestamps: true, collection: 'notification_deliveries' })
export class NotificationDeliveryRecord {
  @Prop({ required: true, index: true })
  campaignId!: string;

  @Prop({ required: true, index: true })
  recipientUserId!: string;

  @Prop({ type: String, default: 'CUSTOMER', index: true })
  recipientRole!: string;

  @Prop({ type: String, default: null })
  recipientDepartment!: string | null;

  @Prop({ required: true, enum: NOTIFICATION_CHANNELS, index: true })
  channel!: string;

  @Prop({ type: String, default: 'IN_APP' })
  provider!: string;

  @Prop({ type: String, default: null })
  providerMessageId!: string | null;

  @Prop({ type: String, default: null, index: true })
  expoTicketId!: string | null;

  @Prop({ type: String, default: null })
  receiptStatus!: string | null;

  @Prop({ type: Date, default: null })
  receiptCheckedAt!: Date | null;

  @Prop({
    default: 'QUEUED',
    enum: [
      'QUEUED',
      'PROCESSING',
      'PROVIDER_ACCEPTED',
      'DELIVERED',
      'FAILED',
      'SKIPPED',
      'READ',
      'CLICKED',
    ],
    index: true,
  })
  status!: string;

  @Prop({ default: 0 })
  attemptCount!: number;

  @Prop({ type: Date, default: null })
  lastAttemptAt!: Date | null;

  @Prop({ type: Date, default: null, index: true })
  nextRetryAt!: Date | null;

  @Prop({ type: Date, default: null })
  deliveredAt!: Date | null;

  @Prop({ type: Date, default: null })
  readAt!: Date | null;

  @Prop({ type: Date, default: null })
  clickedAt!: Date | null;

  @Prop({ type: String, default: null })
  failureReason!: string | null;

  @Prop({ type: String, default: null })
  notificationId!: string | null;

  @Prop({ required: true, unique: true })
  idempotencyKey!: string;

  @Prop({ type: Object, default: {} })
  metadata!: Record<string, unknown>;
}
export const NotificationDeliveryRecordSchema =
  SchemaFactory.createForClass(NotificationDeliveryRecord);
NotificationDeliveryRecordSchema.index(
  { campaignId: 1, recipientUserId: 1, channel: 1 },
  { unique: true },
);
NotificationDeliveryRecordSchema.index({ campaignId: 1, status: 1, channel: 1 });
NotificationDeliveryRecordSchema.index({ status: 1, nextRetryAt: 1 });

export type NotificationCategoryConfigDocument = HydratedDocument<NotificationCategoryConfig>;

@Schema({ timestamps: true, collection: 'notification_categories' })
export class NotificationCategoryConfig {
  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  key!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ default: '' })
  description!: string;

  @Prop({ default: 'bell' })
  icon!: string;

  @Prop({ default: false })
  isMandatory!: boolean;

  @Prop({ default: true })
  isSystem!: boolean;

  @Prop({ default: true })
  isActive!: boolean;
}
export const NotificationCategoryConfigSchema =
  SchemaFactory.createForClass(NotificationCategoryConfig);

export type NotificationPreferenceDocument = HydratedDocument<NotificationPreference>;

@Schema({ timestamps: true, collection: 'notification_preferences' })
export class NotificationPreference {
  @Prop({ required: true, unique: true, index: true })
  userId!: string;

  @Prop({ required: true })
  role!: string;

  @Prop({
    type: Object,
    default: {
      ORDER_UPDATE: true,
      PAYMENT_UPDATE: true,
      ACCOUNT_SECURITY: true,
      SUPPORT_UPDATE: true,
      PROMOTIONAL_OFFER: false,
      GENERAL_ANNOUNCEMENT: true,
      BLOG_UPDATE: true,
    },
  })
  categoryPreferences!: Record<string, boolean>;

  @Prop({
    type: Object,
    default: {
      IN_APP: true,
      PUSH: true,
      WEB_PUSH: true,
      EMAIL: true,
      SMS: false,
    },
  })
  channelPreferences!: Record<string, boolean>;

  @Prop({
    type: Object,
    default: {
      emailPromotions: false,
      smsPromotions: false,
    },
  })
  marketingConsent!: {
    emailPromotions: boolean;
    smsPromotions: boolean;
  };
}
export const NotificationPreferenceSchema =
  SchemaFactory.createForClass(NotificationPreference);

export type NotificationSettingConfigDocument = HydratedDocument<NotificationSettingConfig>;

@Schema({ timestamps: true, collection: 'notification_settings' })
export class NotificationSettingConfig {
  @Prop({ required: true, unique: true, default: 'DEFAULT' })
  key!: string;

  @Prop({ default: false })
  allowTargetingSuperAdminsByDefault!: boolean;

  @Prop({ default: true })
  requireDualApprovalForHighImpactGlobal!: boolean;

  @Prop({ default: 1000 })
  highImpactThresholdRecipients!: number;

  @Prop({ default: 100 })
  batchSize!: number;

  @Prop({ default: 25 })
  maxCampaignsPerHourPerActor!: number;

  @Prop({
    type: Object,
    default: { IN_APP: 1000, PUSH: 500, WEB_PUSH: 500, EMAIL: 60, SMS: 30 },
  })
  providerRateLimitsPerMin!: Record<string, number>;

  @Prop({ default: true })
  enableAutoRetries!: boolean;

  @Prop({ default: 3 })
  maxRetryAttempts!: number;
}
export const NotificationSettingConfigSchema =
  SchemaFactory.createForClass(NotificationSettingConfig);

export type NotificationAuditLogDocument = HydratedDocument<NotificationAuditLog>;

@Schema({ timestamps: true, collection: 'notification_audit_logs' })
export class NotificationAuditLog {
  @Prop({ required: true, index: true })
  actorId!: string;

  @Prop({ required: true })
  actorRole!: string;

  @Prop({ required: true, index: true })
  action!: string;

  @Prop({ type: String, default: null, index: true })
  campaignId!: string | null;

  @Prop({ type: String, default: null })
  targetId!: string | null;

  @Prop({ type: Object, default: {} })
  metadata!: Record<string, unknown>;
}
export const NotificationAuditLogSchema =
  SchemaFactory.createForClass(NotificationAuditLog);
NotificationAuditLogSchema.index({ createdAt: -1 });
