import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type NotificationDocument = HydratedDocument<Notification>;

@Schema({ timestamps: true, collection: 'engagement_notifications' })
export class Notification {
  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ type: String, default: null, index: true })
  recipientRole!: string | null;

  @Prop({ type: String, default: null, index: true })
  notificationType!: string | null;

  @Prop({ type: String, default: null })
  relatedEntityType!: string | null;

  @Prop({ type: String, default: null, index: true })
  relatedEntityId!: string | null;

  @Prop({ type: String, default: null })
  targetApp!: string | null;

  @Prop({ type: String, default: null })
  deepLink!: string | null;

  @Prop({ required: true, index: true })
  eventId!: string;

  @Prop({ type: String, default: null, index: true })
  campaignId!: string | null;

  @Prop({ required: true })
  title!: string;

  @Prop({ required: true })
  body!: string;

  @Prop({ type: String, default: null })
  description!: string | null;

  @Prop({ default: 'GENERAL_ANNOUNCEMENT', index: true })
  category!: string;

  @Prop({ type: String, default: null })
  customCategory!: string | null;

  @Prop({ default: 'NORMAL', enum: ['LOW', 'NORMAL', 'HIGH', 'URGENT'], index: true })
  priority!: string;

  @Prop({ type: String, default: null })
  imageUrl!: string | null;

  @Prop({ type: String, default: null })
  icon!: string | null;

  @Prop({ type: String, default: null })
  actionUrl!: string | null;

  @Prop({ default: 'IN_APP', enum: ['IN_APP', 'EMAIL', 'SMS', 'WEB_PUSH', 'PUSH'] })
  channel!: string;

  @Prop({ default: false, index: true })
  isRead!: boolean;

  @Prop({ type: Date, default: null })
  readAt!: Date | null;

  @Prop({ default: false, index: true })
  isArchived!: boolean;

  @Prop({ type: Date, default: null })
  archivedAt!: Date | null;

  @Prop({ type: Date, default: null })
  clickedAt!: Date | null;

  @Prop({ type: Date, default: null })
  expiresAt!: Date | null;

  @Prop({ type: Object, default: {} })
  metadata!: Record<string, unknown>;
}
export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ eventId: 1, userId: 1 }, { unique: true });
NotificationSchema.index({ userId: 1, isArchived: 1, isRead: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, category: 1, createdAt: -1 });

export type DevicePushTokenDocument = HydratedDocument<DevicePushToken>;

@Schema({ timestamps: true, collection: 'engagement_push_tokens' })
export class DevicePushToken {
  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ type: String, default: null, index: true })
  role!: string | null;

  @Prop({ type: String, default: null, index: true })
  appName!: string | null;

  @Prop({ required: true, unique: true })
  token!: string;

  @Prop({ required: true, enum: ['EXPO', 'FCM', 'APNS', 'WEB_PUSH'], index: true })
  tokenType!: 'EXPO' | 'FCM' | 'APNS' | 'WEB_PUSH';

  @Prop({ required: true, enum: ['android', 'ios', 'web'], index: true })
  platform!: 'android' | 'ios' | 'web';

  @Prop({ type: String, default: null })
  deviceId!: string | null;

  @Prop({
    default: 'ACTIVE',
    enum: ['ACTIVE', 'REVOKED', 'LOGGED_OUT', 'SUSPENDED'],
    index: true,
  })
  deviceStatus!: 'ACTIVE' | 'REVOKED' | 'LOGGED_OUT' | 'SUSPENDED';

  @Prop({ type: String, default: null })
  appVersion!: string | null;

  @Prop({ type: String, default: null })
  browserName!: string | null;

  @Prop({ type: String, default: null })
  osName!: string | null;

  @Prop({ type: String, default: null })
  deviceName!: string | null;

  @Prop({ type: String, default: null })
  userAgent!: string | null;

  @Prop({ type: Object, default: null })
  subscription!: Record<string, unknown> | null;

  @Prop({ default: true, index: true })
  isActive!: boolean;

  @Prop({
    default: 'ACTIVE',
    enum: ['ACTIVE', 'INVALID', 'LOGGED_OUT', 'EXPIRED'],
    index: true,
  })
  tokenStatus!: 'ACTIVE' | 'INVALID' | 'LOGGED_OUT' | 'EXPIRED';

  @Prop({ type: Date, default: null })
  deactivatedAt!: Date | null;

  @Prop({ type: String, default: null })
  deactivationReason!: string | null;

  @Prop({ type: String, default: null })
  lastDeliveryStatus!: string | null;

  @Prop({ type: String, default: null })
  lastError!: string | null;

  @Prop({ type: Date, default: () => new Date() })
  lastSeenAt!: Date;
}
export const DevicePushTokenSchema = SchemaFactory.createForClass(DevicePushToken);
DevicePushTokenSchema.index({ userId: 1, isActive: 1 });
DevicePushTokenSchema.index({ userId: 1, role: 1, isActive: 1 });
DevicePushTokenSchema.index({ userId: 1, platform: 1, isActive: 1 });
DevicePushTokenSchema.index({ userId: 1, deviceId: 1 });
DevicePushTokenSchema.index({ deviceId: 1, appName: 1, isActive: 1 });

export type SupportTicketDocument = HydratedDocument<SupportTicket>;

@Schema({ timestamps: true, collection: 'engagement_support_tickets' })
export class SupportTicket {
  @Prop({ required: true, unique: true })
  ticketNumber!: string;

  @Prop({ required: true, index: true })
  requesterId!: string;

  @Prop({
    required: true,
    enum: ['CUSTOMER', 'VENDOR', 'DELIVERY_PARTNER', 'SUPPORT_STAFF', 'ADMIN'],
    index: true,
  })
  requesterType!: string;

  @Prop({ type: String, default: null, index: true })
  orderId!: string | null;

  @Prop({ type: String, default: null })
  orderNumber?: string | null;

  @Prop({ required: true })
  category!: string;

  @Prop({ required: true })
  subject!: string;

  @Prop({ required: true })
  description!: string;

  @Prop({ type: [String], default: [] })
  attachments!: string[];

  @Prop({ default: 'MEDIUM', enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT', 'EMERGENCY'], index: true })
  priority!: string;

  @Prop({
    default: 'OPEN',
    enum: [
      'NEW',
      'OPEN',
      'ASSIGNED',
      'IN_PROGRESS',
      'WAITING_USER',
      'WAITING_FOR_CUSTOMER',
      'WAITING_FOR_INTERNAL_TEAM',
      'ESCALATED',
      'RESOLVED',
      'CLOSED',
      'REOPENED',
    ],
    index: true,
  })
  status!: string;

  @Prop({ type: String, default: null, index: true })
  assignedAgentId!: string | null;

  @Prop({ type: Date, default: null })
  slaDueAt!: Date | null;

  @Prop({ type: [Object], default: [] })
  messages!: Array<{
    senderId: string;
    senderRole: string;
    body: string;
    attachments?: string[];
    sentAt: string;
  }>;

  // Strictly filtered out of customer/vendor/partner responses
  @Prop({ type: [Object], default: [] })
  internalNotes!: Array<{
    agentId: string;
    note: string;
    createdAt: string;
  }>;

  @Prop({ uppercase: true, trim: true, default: 'CUSTOMER_SUPPORT', index: true })
  departmentCode!: string;

  @Prop({ default: 'GENERAL', trim: true })
  subcategory!: string;

  @Prop({
    enum: [
      'CUSTOMER_APP',
      'CUSTOMER_WEB',
      'SELLER_DASHBOARD',
      'DELIVERY_PARTNER',
      'SUPPORT_PORTAL',
      'ADMIN_PANEL',
    ],
    default: 'CUSTOMER_WEB',
  })
  channel!: string;

  @Prop({ default: 'CUSTOMER' })
  requesterRole!: string;

  @Prop({ type: String, default: null })
  assignedTeam?: string | null;

  @Prop({ type: String, default: null })
  supervisorId?: string | null;

  @Prop({ default: 0 })
  escalationLevel!: number;

  @Prop({ type: Date, default: null })
  escalatedAt?: Date | null;

  @Prop({ type: String, default: null })
  escalatedBy?: string | null;

  @Prop({ type: Date, default: null })
  firstResponseAt?: Date | null;

  @Prop({ type: Date, default: null })
  resolvedAt?: Date | null;

  @Prop({ type: Date, default: null })
  closedAt?: Date | null;

  @Prop({ type: Date, default: null })
  reopenedAt?: Date | null;

  @Prop({ type: Date, default: null })
  slaFirstResponseDueAt?: Date | null;

  @Prop({ type: Date, default: null })
  slaResolutionDueAt?: Date | null;

  @Prop({ default: false, index: true })
  slaBreached!: boolean;

  @Prop({ default: false })
  slaWarned!: boolean;

  @Prop({ type: String, default: null })
  resolutionSummary?: string | null;

  @Prop({ type: Number, default: null })
  csatRating?: number | null;

  @Prop({ type: String, default: null })
  csatComment?: string | null;

  @Prop({ default: 0 })
  reopenCount!: number;

  @Prop({ type: Date, default: null })
  lastMessageAt?: Date | null;
}
export const SupportTicketSchema = SchemaFactory.createForClass(SupportTicket);

export type ProductReviewDocument = HydratedDocument<ProductReview>;

@Schema({ timestamps: true, collection: 'engagement_product_reviews' })
export class ProductReview {
  @Prop({ required: true, index: true })
  productId!: string;

  @Prop({ required: true, index: true })
  vendorId!: string;

  @Prop({ required: true, index: true })
  customerId!: string;

  @Prop({ type: String, default: null })
  customerName!: string | null;

  @Prop({ type: String, default: null })
  orderId!: string | null;

  @Prop({ required: true, min: 1, max: 5 })
  rating!: number;

  @Prop({ required: true })
  comment!: string;

  @Prop({ type: [String], default: [] })
  imageUrls!: string[];

  @Prop({ default: true })
  verifiedPurchase!: boolean;

  @Prop({ default: 'APPROVED', enum: ['PENDING', 'APPROVED', 'REJECTED'] })
  moderationStatus!: string;

  @Prop({ type: String, default: null })
  vendorReply!: string | null;

  @Prop({ type: Date, default: null })
  vendorRepliedAt!: Date | null;
}
export const ProductReviewSchema = SchemaFactory.createForClass(ProductReview);
ProductReviewSchema.index({ productId: 1, customerId: 1 }, { unique: true });

export type ProductQuestionDocument = HydratedDocument<ProductQuestion>;

@Schema({ timestamps: true, collection: 'engagement_product_questions' })
export class ProductQuestion {
  @Prop({ required: true, index: true })
  productId!: string;

  @Prop({ required: true, index: true })
  vendorId!: string;

  @Prop({ required: true, index: true })
  customerId!: string;

  @Prop({ required: true })
  question!: string;

  @Prop({ type: String, default: null })
  answer!: string | null;

  @Prop({ type: String, default: null })
  answeredBy!: string | null;

  @Prop({ type: Date, default: null })
  answeredAt!: Date | null;

  @Prop({ default: 'UNANSWERED', enum: ['UNANSWERED', 'ANSWERED', 'HIDDEN'], index: true })
  status!: 'UNANSWERED' | 'ANSWERED' | 'HIDDEN';
}
export const ProductQuestionSchema = SchemaFactory.createForClass(ProductQuestion);
ProductQuestionSchema.index({ vendorId: 1, status: 1, createdAt: -1 });

export type NotificationTemplateDocument = HydratedDocument<NotificationTemplate>;

@Schema({ timestamps: true, collection: 'engagement_notification_templates' })
export class NotificationTemplate {
  @Prop({ required: true, unique: true, index: true })
  eventKey!: string;

  @Prop({ type: String, default: '' })
  name!: string;

  @Prop({ default: 'GENERAL_ANNOUNCEMENT', index: true })
  category!: string;

  @Prop({ type: [String], default: ['ALL'] })
  roleScope!: string[];

  @Prop({ required: true })
  titleTemplate!: string;

  @Prop({ required: true })
  bodyTemplate!: string;

  @Prop({ type: Object, default: {} })
  channelTemplates!: {
    inApp?: { title?: string; body?: string };
    push?: { title?: string; body?: string };
    webPush?: { title?: string; body?: string };
    email?: { subject?: string; headline?: string; bodyHtml?: string };
    sms?: { text?: string };
  };

  @Prop({ type: [String], default: [] })
  placeholders!: string[];

  @Prop({ type: [String], default: ['IN_APP', 'EMAIL'] })
  channels!: string[];

  @Prop({ default: 'ACTIVE', enum: ['ACTIVE', 'ARCHIVED'], index: true })
  status!: string;

  @Prop({ default: true })
  isActive!: boolean;
}
export const NotificationTemplateSchema = SchemaFactory.createForClass(NotificationTemplate);

export type AdCreativeMetadataDocument = HydratedDocument<AdCreativeMetadata>;

@Schema({ timestamps: true, collection: 'engagement_ad_creatives' })
export class AdCreativeMetadata {
  @Prop({ required: true, unique: true, index: true })
  campaignId!: string;

  @Prop({ required: true, index: true })
  vendorId!: string;

  @Prop({ type: String, default: null })
  bannerImageUrl!: string | null;

  @Prop({ type: String, default: null })
  headline!: string | null;

  @Prop({ type: String, default: 'Shop Now' })
  ctaText!: string;

  @Prop({ type: String, default: null })
  destinationPath!: string | null;

  @Prop({ type: String, default: null })
  reviewNotes!: string | null;
}
export const AdCreativeMetadataSchema = SchemaFactory.createForClass(AdCreativeMetadata);

export type NewsletterSubscriptionDocument = HydratedDocument<NewsletterSubscription>;

@Schema({ timestamps: true, collection: 'engagement_newsletter_subscriptions' })
export class NewsletterSubscription {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ default: 'SUBSCRIBED', enum: ['SUBSCRIBED', 'UNSUBSCRIBED'], index: true })
  status!: 'SUBSCRIBED' | 'UNSUBSCRIBED';

  @Prop({ type: String, default: 'website_footer', trim: true })
  source!: string;

  @Prop({ type: String, default: null })
  ipAddress!: string | null;

  @Prop({ type: Date, default: () => new Date() })
  subscribedAt!: Date;
}
export const NewsletterSubscriptionSchema =
  SchemaFactory.createForClass(NewsletterSubscription);
