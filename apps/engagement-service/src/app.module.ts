import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthenticationModule, JwtAuthGuard } from '@app/authentication';
import { AuthorizationModule, RbacGuard } from '@app/authorization';
import { CloudinaryModule } from '@app/cloudinary';
import { createServiceHealthController } from '@app/common';
import { AppConfigModule } from '@app/config';
import { createStructuredLoggerModule } from '@app/logging';
import { MongodbModule } from '@app/mongodb';
import { MonitoringModule } from '@app/monitoring';
import { PostgresqlModule } from '@app/postgresql';
import { RabbitmqModule } from '@app/rabbitmq';
import { RedisModule } from '@app/redis';
import { EngagementController } from './engagement.controller';
import { EngagementService } from './engagement.service';
import { PushDispatcherService } from './push-dispatcher.service';
import { RealtimeGateway } from './realtime.gateway';
import {
  AdCreativeMetadata,
  AdCreativeMetadataSchema,
  DevicePushToken,
  DevicePushTokenSchema,
  Notification,
  NotificationSchema,
  NewsletterSubscription,
  NewsletterSubscriptionSchema,
  NotificationTemplate,
  NotificationTemplateSchema,
  ProductQuestion,
  ProductQuestionSchema,
  ProductReview,
  ProductReviewSchema,
  SupportTicket,
  SupportTicketSchema,
} from './schemas/engagement.schemas';
import {
  SupportActivityLog,
  SupportActivityLogSchema,
  SupportAssignmentRecord,
  SupportAssignmentRecordSchema,
  SupportAttachmentRecord,
  SupportAttachmentRecordSchema,
  SupportDepartment,
  SupportDepartmentSchema,
  SupportInternalNoteRecord,
  SupportInternalNoteRecordSchema,
  SupportInvestigationRequest,
  SupportInvestigationRequestSchema,
  SupportKnowledgeBaseArticle,
  SupportKnowledgeBaseArticleSchema,
  SupportMessageRecord,
  SupportMessageRecordSchema,
  SupportPermissionCatalog,
  SupportPermissionCatalogSchema,
  SupportRoleTemplate,
  SupportRoleTemplateSchema,
  SupportSlaRule,
  SupportSlaRuleSchema,
  SupportStaffProfile,
  SupportStaffProfileSchema,
} from './support/support.schemas';
import {
  DeliverySupportController,
  SupportOpsController,
} from './support/support.controller';
import { SupportAdminService } from './support/support-admin.service';
import { SupportAnalyticsService } from './support/support-analytics.service';
import { SupportAuditNotifyService } from './support/support-audit-notify.service';
import { SupportTicketService } from './support/support-ticket.service';
import {
  BlogArticle,
  BlogArticleAnalytics,
  BlogArticleAnalyticsSchema,
  BlogArticleAssignment,
  BlogArticleAssignmentSchema,
  BlogArticleRevision,
  BlogArticleRevisionSchema,
  BlogArticleReview,
  BlogArticleReviewSchema,
  BlogArticleSchema,
  BlogCategory,
  BlogCategorySchema,
  BloggerActivityLog,
  BloggerActivityLogSchema,
  BloggerProfile,
  BloggerProfileSchema,
  BloggerRoleTemplate,
  BloggerRoleTemplateSchema,
  BlogMediaAsset,
  BlogMediaAssetSchema,
  BlogTag,
  BlogTagSchema,
} from './blog/blog.schemas';
import { BlogController } from './blog/blog.controller';
import { BlogAdminService } from './blog/blog-admin.service';
import { BlogWorkspaceService } from './blog/blog-workspace.service';
import {
  BroadcastCampaign,
  BroadcastCampaignSchema,
  NotificationAuditLog,
  NotificationAuditLogSchema,
  NotificationCategoryConfig,
  NotificationCategoryConfigSchema,
  NotificationDeliveryRecord,
  NotificationDeliveryRecordSchema,
  NotificationPreference,
  NotificationPreferenceSchema,
  NotificationSettingConfig,
  NotificationSettingConfigSchema,
} from './notifications/notification.schemas';
import { NotificationController } from './notifications/notification.controller';
import { NotificationAudienceService } from './notifications/notification-audience.service';
import { NotificationDeliveryService } from './notifications/notification-delivery.service';
import { SmsService } from './notifications/sms.service';
import { NotificationBroadcastService } from './notifications/notification-broadcast.service';

const EngagementHealthController = createServiceHealthController('engagement-service');

@Module({
  imports: [
    AppConfigModule,
    createStructuredLoggerModule('engagement-service'),
    MonitoringModule,
    MongodbModule,
    PostgresqlModule,
    RabbitmqModule,
    RedisModule,
    CloudinaryModule,
    AuthenticationModule,
    AuthorizationModule,
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
      { name: DevicePushToken.name, schema: DevicePushTokenSchema },
      { name: NotificationTemplate.name, schema: NotificationTemplateSchema },
      { name: AdCreativeMetadata.name, schema: AdCreativeMetadataSchema },
      { name: NewsletterSubscription.name, schema: NewsletterSubscriptionSchema },
      { name: SupportTicket.name, schema: SupportTicketSchema },
      { name: ProductReview.name, schema: ProductReviewSchema },
      { name: ProductQuestion.name, schema: ProductQuestionSchema },
      { name: SupportDepartment.name, schema: SupportDepartmentSchema },
      { name: SupportRoleTemplate.name, schema: SupportRoleTemplateSchema },
      { name: SupportPermissionCatalog.name, schema: SupportPermissionCatalogSchema },
      { name: SupportStaffProfile.name, schema: SupportStaffProfileSchema },
      { name: SupportMessageRecord.name, schema: SupportMessageRecordSchema },
      { name: SupportInternalNoteRecord.name, schema: SupportInternalNoteRecordSchema },
      { name: SupportAssignmentRecord.name, schema: SupportAssignmentRecordSchema },
      { name: SupportSlaRule.name, schema: SupportSlaRuleSchema },
      { name: SupportAttachmentRecord.name, schema: SupportAttachmentRecordSchema },
      { name: SupportInvestigationRequest.name, schema: SupportInvestigationRequestSchema },
      { name: SupportKnowledgeBaseArticle.name, schema: SupportKnowledgeBaseArticleSchema },
      { name: SupportActivityLog.name, schema: SupportActivityLogSchema },
      { name: BloggerProfile.name, schema: BloggerProfileSchema },
      { name: BloggerRoleTemplate.name, schema: BloggerRoleTemplateSchema },
      { name: BlogCategory.name, schema: BlogCategorySchema },
      { name: BlogTag.name, schema: BlogTagSchema },
      { name: BlogArticle.name, schema: BlogArticleSchema },
      { name: BlogArticleRevision.name, schema: BlogArticleRevisionSchema },
      { name: BlogArticleReview.name, schema: BlogArticleReviewSchema },
      { name: BlogArticleAssignment.name, schema: BlogArticleAssignmentSchema },
      { name: BlogArticleAnalytics.name, schema: BlogArticleAnalyticsSchema },
      { name: BlogMediaAsset.name, schema: BlogMediaAssetSchema },
      { name: BloggerActivityLog.name, schema: BloggerActivityLogSchema },
      { name: BroadcastCampaign.name, schema: BroadcastCampaignSchema },
      { name: NotificationDeliveryRecord.name, schema: NotificationDeliveryRecordSchema },
      { name: NotificationCategoryConfig.name, schema: NotificationCategoryConfigSchema },
      { name: NotificationPreference.name, schema: NotificationPreferenceSchema },
      { name: NotificationSettingConfig.name, schema: NotificationSettingConfigSchema },
      { name: NotificationAuditLog.name, schema: NotificationAuditLogSchema },
    ]),
  ],
  controllers: [
    EngagementHealthController,
    NotificationController,
    EngagementController,
    SupportOpsController,
    DeliverySupportController,
    BlogController,
  ],
  providers: [
    RealtimeGateway,
    PushDispatcherService,
    NotificationAudienceService,
    SmsService,
    NotificationDeliveryService,
    NotificationBroadcastService,
    EngagementService,
    SupportAuditNotifyService,
    SupportAdminService,
    SupportTicketService,
    SupportAnalyticsService,
    BlogAdminService,
    BlogWorkspaceService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
  ],
})
export class AppModule {}
