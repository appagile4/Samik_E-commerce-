import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Types, type Model } from 'mongoose';
import { hasEffectivePermission } from '@app/authorization';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { RedisService } from '@app/redis';
import { RefreshDevicePushTokenDto } from '../dto/engagement.dto';
import {
  DevicePushToken,
  DevicePushTokenDocument,
  Notification,
  NotificationDocument,
  NotificationTemplate,
  NotificationTemplateDocument,
} from '../schemas/engagement.schemas';
import { RealtimeGateway } from '../realtime.gateway';
import {
  BroadcastCampaign,
  BroadcastCampaignDocument,
  NotificationAuditLog,
  NotificationAuditLogDocument,
  NotificationCategoryConfig,
  NotificationCategoryConfigDocument,
  NotificationDeliveryRecord,
  NotificationDeliveryRecordDocument,
  NotificationSettingConfig,
  NotificationSettingConfigDocument,
} from './notification.schemas';
import {
  CreateBroadcastCampaignDto,
  PreviewAudienceDto,
  UpdateBroadcastCampaignDto,
  UpdateNotificationSettingsDto,
  UpsertBroadcastTemplateDto,
  UpsertNotificationCategoryDto,
} from './notification.dto';
import {
  AudiencePreviewSummary,
  NotificationAudienceService,
} from './notification-audience.service';
import { NotificationDeliveryService } from './notification-delivery.service';
import {
  buildNotificationRoleFilter,
  sanitizePlainText,
  SUPPORTED_PLACEHOLDERS,
  validateActionUrl,
  validateTemplatePlaceholders,
} from './notification-helpers';

const DEFAULT_CATEGORIES: Array<{
  key: string;
  name: string;
  description: string;
  icon: string;
  isMandatory: boolean;
}> = [
  { key: 'GENERAL_ANNOUNCEMENT', name: 'General Announcement', description: 'Platform announcements & feature highlights', icon: 'megaphone', isMandatory: false },
  { key: 'IMPORTANT_UPDATE', name: 'Important Update', description: 'Critical operational or policy updates', icon: 'alert-circle', isMandatory: false },
  { key: 'PROMOTIONAL_OFFER', name: 'Promotional Offer', description: 'Campaign discounts, deals & flash sales', icon: 'tag', isMandatory: false },
  { key: 'ORDER_UPDATE', name: 'Order Update', description: 'Order lifecycle confirmations & tracking milestones', icon: 'package', isMandatory: false },
  { key: 'PAYMENT_UPDATE', name: 'Payment Update', description: 'Payment confirmations, failures & wallet credits', icon: 'credit-card', isMandatory: false },
  { key: 'REFUND_UPDATE', name: 'Refund Update', description: 'Refund initiation & credit completion notices', icon: 'rotate-ccw', isMandatory: false },
  { key: 'DELIVERY_UPDATE', name: 'Delivery Update', description: 'Rider dispatch & doorstep delivery status', icon: 'truck', isMandatory: false },
  { key: 'SELLER_UPDATE', name: 'Seller Update', description: 'Store KYC, product approvals & settlements', icon: 'store', isMandatory: false },
  { key: 'ACCOUNT_UPDATE', name: 'Account Update', description: 'Account verification & status notices', icon: 'user-check', isMandatory: true },
  { key: 'SECURITY_ALERT', name: 'Security Alert', description: 'Mandatory login, password & security alerts', icon: 'shield-alert', isMandatory: true },
  { key: 'MAINTENANCE_ALERT', name: 'Maintenance Alert', description: 'Scheduled maintenance windows & service status', icon: 'wrench', isMandatory: true },
  { key: 'SYSTEM_ANNOUNCEMENT', name: 'System Announcement', description: 'Marketplace-wide notices across roles', icon: 'bell-ring', isMandatory: false },
  { key: 'SUPPORT_UPDATE', name: 'Support Update', description: 'Support ticket replies, SLA & escalations', icon: 'headphones', isMandatory: false },
  { key: 'BLOG_UPDATE', name: 'Blog & Content Update', description: 'Editorial article assignments, reviews & publishing', icon: 'book-open', isMandatory: false },
];

const STARTER_TEMPLATES: Array<{
  eventKey: string;
  name: string;
  category: string;
  roleScope: string[];
  titleTemplate: string;
  bodyTemplate: string;
  channels: string[];
}> = [
  { eventKey: 'TPL_CUST_WELCOME', name: 'Welcome to Shopixo', category: 'ACCOUNT_UPDATE', roleScope: ['CUSTOMER'], titleTemplate: 'Welcome to Shopixo, {{user_name}}!', bodyTemplate: 'Your Shopixo account is verified and ready for shopping across all verified Nepal stores.', channels: ['IN_APP', 'EMAIL', 'PUSH'] },
  { eventKey: 'TPL_CUST_ORDER_CONFIRMED', name: 'Order Confirmed', category: 'ORDER_UPDATE', roleScope: ['CUSTOMER'], titleTemplate: 'Order {{order_id}} Confirmed', bodyTemplate: 'Hi {{user_name}}, your order {{order_id}} is confirmed and being prepared by {{seller_name}}.', channels: ['IN_APP', 'PUSH', 'EMAIL'] },
  { eventKey: 'TPL_CUST_ORDER_SHIPPED', name: 'Order Shipped', category: 'ORDER_UPDATE', roleScope: ['CUSTOMER'], titleTemplate: 'Order {{order_id}} Shipped', bodyTemplate: 'Good news {{user_name}}! Your package {{order_id}} has been handed to delivery.', channels: ['IN_APP', 'PUSH'] },
  { eventKey: 'TPL_CUST_ORDER_OUT', name: 'Out for Delivery', category: 'DELIVERY_UPDATE', roleScope: ['CUSTOMER'], titleTemplate: 'Order {{order_id}} Out for Delivery', bodyTemplate: '{{delivery_partner_name}} is on the way to deliver order {{order_id}}.', channels: ['IN_APP', 'PUSH', 'SMS'] },
  { eventKey: 'TPL_CUST_ORDER_DELIVERED', name: 'Order Delivered', category: 'DELIVERY_UPDATE', roleScope: ['CUSTOMER'], titleTemplate: 'Order {{order_id}} Delivered', bodyTemplate: 'Your order {{order_id}} has been delivered. Thank you for shopping with Shopixo!', channels: ['IN_APP', 'PUSH', 'EMAIL'] },
  { eventKey: 'TPL_CUST_REFUND_PROCESSED', name: 'Refund Processed', category: 'REFUND_UPDATE', roleScope: ['CUSTOMER'], titleTemplate: 'Refund Processed: NPR {{amount}}', bodyTemplate: 'Refund for order {{order_id}} (Ref: {{transaction_id}}) of NPR {{amount}} has been completed.', channels: ['IN_APP', 'EMAIL', 'PUSH'] },
  { eventKey: 'TPL_SELLER_NEW_ORDER', name: 'New Order Received', category: 'SELLER_UPDATE', roleScope: ['VENDOR'], titleTemplate: 'New Order {{order_id}} Received', bodyTemplate: 'Hi {{seller_name}}, order {{order_id}} worth NPR {{amount}} awaits seller confirmation.', channels: ['IN_APP', 'PUSH', 'WEB_PUSH', 'EMAIL'] },
  { eventKey: 'TPL_SELLER_SETTLEMENT', name: 'Settlement Processed', category: 'PAYMENT_UPDATE', roleScope: ['VENDOR'], titleTemplate: 'Settlement Released: NPR {{amount}}', bodyTemplate: 'Settlement batch {{transaction_id}} for NPR {{amount}} has been transferred to your verified bank.', channels: ['IN_APP', 'EMAIL'] },
  { eventKey: 'TPL_RIDER_DELIVERY_ASSIGNED', name: 'New Delivery Assigned', category: 'DELIVERY_UPDATE', roleScope: ['DELIVERY_PARTNER'], titleTemplate: 'Delivery Assigned ({{order_id}})', bodyTemplate: 'Hi {{delivery_partner_name}}, pickup for order {{order_id}} is ready for dispatch.', channels: ['IN_APP', 'PUSH'] },
  { eventKey: 'TPL_RIDER_PAYOUT_PROCESSED', name: 'Payout Processed', category: 'PAYMENT_UPDATE', roleScope: ['DELIVERY_PARTNER'], titleTemplate: 'Delivery Payout Processed: NPR {{amount}}', bodyTemplate: 'Your payout ({{transaction_id}}) of NPR {{amount}} has been processed.', channels: ['IN_APP', 'PUSH', 'EMAIL'] },
  { eventKey: 'TPL_SUPPORT_TICKET_ASSIGNED', name: 'New Ticket Assigned', category: 'SUPPORT_UPDATE', roleScope: ['SUPPORT_AGENT', 'SUPPORT_MANAGER', 'CUSTOMER_SUPPORT', 'SELLER_SUPPORT'], titleTemplate: 'Ticket {{ticket_id}} Assigned', bodyTemplate: 'Support ticket {{ticket_id}} has been assigned to your queue for resolution.', channels: ['IN_APP', 'WEB_PUSH'] },
  { eventKey: 'TPL_BLOG_ARTICLE_APPROVED', name: 'Article Approved', category: 'BLOG_UPDATE', roleScope: ['BLOGGER'], titleTemplate: 'Article Approved: {{article_title}}', bodyTemplate: 'Hi {{user_name}}, your article "{{article_title}}" has passed editorial review and is approved.', channels: ['IN_APP', 'EMAIL'] },
];

@Injectable()
export class NotificationBroadcastService implements OnModuleInit {
  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(NotificationTemplate.name)
    private readonly templateModel: Model<NotificationTemplateDocument>,
    @InjectModel(BroadcastCampaign.name)
    private readonly campaignModel: Model<BroadcastCampaignDocument>,
    @InjectModel(NotificationDeliveryRecord.name)
    private readonly deliveryModel: Model<NotificationDeliveryRecordDocument>,
    @InjectModel(NotificationCategoryConfig.name)
    private readonly categoryModel: Model<NotificationCategoryConfigDocument>,
    @InjectModel(NotificationSettingConfig.name)
    private readonly settingModel: Model<NotificationSettingConfigDocument>,
    @InjectModel(NotificationAuditLog.name)
    private readonly auditModel: Model<NotificationAuditLogDocument>,
    @InjectModel(DevicePushToken.name)
    private readonly pushTokenModel: Model<DevicePushTokenDocument>,
    private readonly audienceService: NotificationAudienceService,
    private readonly deliveryService: NotificationDeliveryService,
    private readonly realtime: RealtimeGateway,
    @Optional()
    private readonly redis?: RedisService,
  ) {}

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    await this.ensureSeededDefaults();
  }

  async ensureSeededDefaults(): Promise<void> {
    await Promise.all([
      ...DEFAULT_CATEGORIES.map((cat) =>
        this.categoryModel.updateOne(
          { key: cat.key },
          { $setOnInsert: { ...cat, isSystem: true, isActive: true } },
          { upsert: true },
        ),
      ),
      ...STARTER_TEMPLATES.map((tpl) =>
        this.templateModel.updateOne(
          { eventKey: tpl.eventKey },
          {
            $setOnInsert: {
              ...tpl,
              placeholders: validateTemplatePlaceholders([tpl.titleTemplate, tpl.bodyTemplate]),
              status: 'ACTIVE',
              isActive: true,
            },
          },
          { upsert: true },
        ),
      ),
      this.settingModel.updateOne(
        { key: 'DEFAULT' },
        { $setOnInsert: { key: 'DEFAULT' } },
        { upsert: true },
      ),
    ]).catch(() => undefined);
  }

  private async logAudit(
    actor: RequestUserContext,
    action: string,
    campaignId: string | null,
    targetId: string | null,
    metadata: Record<string, unknown> = {},
  ) {
    await this.auditModel.create({
      actorId: actor.userId,
      actorRole: actor.role,
      action,
      campaignId,
      targetId,
      metadata,
    });
  }

  async previewAudience(actor: RequestUserContext, dto: PreviewAudienceDto): Promise<AudiencePreviewSummary> {
    this.audienceService.assertActorCanTargetAudience(actor, dto.audience);
    const { summary } = await this.audienceService.resolveAudienceUsers(
      dto.audience,
      dto.channels ?? ['IN_APP'],
    );
    return summary;
  }

  async createCampaign(actor: RequestUserContext, dto: CreateBroadcastCampaignDto) {
    this.audienceService.assertActorCanTargetAudience(actor, dto.audience);

    const safeActionUrl = validateActionUrl(dto.actionUrl);
    const title = sanitizePlainText(dto.title);
    const message = sanitizePlainText(dto.message);
    const description = dto.description ? sanitizePlainText(dto.description) : null;

    if (!title || !message) {
      throw new BadRequestException('Title and message content are required');
    }

    validateTemplatePlaceholders([title, message, description ?? '']);

    // Idempotency guard for accidental double submissions
    if (dto.idempotencyKey?.trim()) {
      const existing = await this.campaignModel
        .findOne({ idempotencyKey: dto.idempotencyKey.trim(), createdBy: actor.userId })
        .lean();
      if (existing) return existing;
    }

    const settings = await this.settingModel.findOne({ key: 'DEFAULT' }).lean();
    const rateLimit = settings?.maxCampaignsPerHourPerActor ?? 25;
    const oneHourAgo = new Date(Date.now() - 3_600_000);
    const recentCount = await this.campaignModel.countDocuments({
      createdBy: actor.userId,
      createdAt: { $gte: oneHourAgo },
    });
    if (recentCount >= rateLimit && actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException(
        `Hourly broadcast rate limit (${rateLimit}) reached for your account`,
      );
    }

    const { summary } = await this.audienceService.resolveAudienceUsers(
      dto.audience,
      dto.channels,
    );

    const mode = dto.dispatchMode || (dto.scheduleAt ? 'SCHEDULE' : 'DRAFT');
    if (mode === 'SEND_NOW' && dto.audience.audienceType === 'EVERYONE' && !dto.confirmHighImpact) {
      throw new BadRequestException(
        'High-impact global broadcasts require explicit confirmation before dispatching',
      );
    }
    if (mode === 'SCHEDULE') {
      if (!dto.scheduleAt || Number.isNaN(new Date(dto.scheduleAt).getTime())) {
        throw new BadRequestException('Valid scheduleAt timestamp is required for scheduling');
      }
      if (new Date(dto.scheduleAt).getTime() <= Date.now() - 30_000) {
        throw new BadRequestException('Scheduled broadcast date/time must be in the future');
      }
    }

    const threshold = settings?.highImpactThresholdRecipients ?? 1000;
    const needsDualApproval =
      Boolean(settings?.requireDualApprovalForHighImpactGlobal) &&
      dto.audience.audienceType === 'EVERYONE' &&
      summary.eligibleCount >= threshold &&
      actor.role !== UserRole.SUPER_ADMIN;

    const campaign = await this.campaignModel.create({
      campaignName: sanitizePlainText(dto.campaignName),
      title,
      message,
      description,
      imageUrl: dto.imageUrl?.trim() || null,
      icon: dto.icon?.trim() || 'megaphone',
      category: dto.category.trim().toUpperCase(),
      customCategory: dto.customCategory ? sanitizePlainText(dto.customCategory) : null,
      priority: dto.priority || 'NORMAL',
      actionUrl: safeActionUrl,
      audienceType: dto.audience.audienceType,
      audienceDefinition: dto.audience,
      selectedRoles: dto.audience.selectedRoles ?? [],
      excludedRoles: dto.audience.excludedRoles ?? [],
      selectedDepartments: dto.audience.selectedDepartments ?? [],
      selectedTeams: dto.audience.selectedTeams ?? [],
      selectedUserIds: dto.audience.selectedUserIds ?? [],
      filters: (dto.audience.filters ?? {}) as Record<string, unknown>,
      channels: dto.channels,
      templateId: dto.templateId || null,
      templateVariables: dto.templateVariables ?? {},
      scheduleAt: dto.scheduleAt ? new Date(dto.scheduleAt) : null,
      timezone: dto.timezone || 'Asia/Kathmandu',
      status: needsDualApproval ? 'PENDING_APPROVAL' : 'DRAFT',
      approvalRequired: needsDualApproval,
      createdBy: actor.userId,
      createdByRole: actor.role,
      idempotencyKey: dto.idempotencyKey?.trim() || null,
      stats: {
        estimatedRecipients: summary.eligibleCount,
        excludedCount: summary.excludedCount,
        invalidContactCount: summary.invalidContactCount,
        duplicateCount: summary.duplicateCount,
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
    });

    await this.logAudit(actor, 'CAMPAIGN_CREATED', String(campaign._id), null, {
      mode,
      audienceType: campaign.audienceType,
      estimatedRecipients: summary.eligibleCount,
      channels: campaign.channels,
    });

    if (needsDualApproval) {
      return campaign.toObject();
    }

    if (mode === 'SEND_NOW') {
      return this.sendOrScheduleCampaign(actor, String(campaign._id), {
        confirmHighImpact: Boolean(dto.confirmHighImpact),
      });
    }

    if (mode === 'SCHEDULE') {
      return this.sendOrScheduleCampaign(actor, String(campaign._id), {
        confirmHighImpact: true,
        scheduleOnly: true,
      });
    }

    return campaign.toObject();
  }

  async updateCampaign(
    actor: RequestUserContext,
    campaignId: string,
    dto: UpdateBroadcastCampaignDto,
  ) {
    const campaign = await this.campaignModel.findById(campaignId);
    if (!campaign) throw new NotFoundException('Campaign not found');

    if (!['DRAFT', 'SCHEDULED', 'PENDING_APPROVAL'].includes(campaign.status)) {
      throw new BadRequestException(
        `Cannot edit a campaign with status ${campaign.status}. Duplicate it to send a revised broadcast.`,
      );
    }

    const update: Record<string, unknown> = {};
    if (dto.campaignName !== undefined) update.campaignName = sanitizePlainText(dto.campaignName);
    if (dto.title !== undefined) update.title = sanitizePlainText(dto.title);
    if (dto.message !== undefined) update.message = sanitizePlainText(dto.message);
    if (dto.description !== undefined) update.description = dto.description ? sanitizePlainText(dto.description) : null;
    if (dto.imageUrl !== undefined) update.imageUrl = dto.imageUrl?.trim() || null;
    if (dto.icon !== undefined) update.icon = dto.icon?.trim() || null;
    if (dto.category !== undefined) update.category = dto.category.trim().toUpperCase();
    if (dto.customCategory !== undefined) update.customCategory = dto.customCategory ? sanitizePlainText(dto.customCategory) : null;
    if (dto.priority !== undefined) update.priority = dto.priority;
    if (dto.actionUrl !== undefined) update.actionUrl = validateActionUrl(dto.actionUrl);
    if (dto.channels !== undefined) update.channels = dto.channels;
    if (dto.scheduleAt !== undefined) update.scheduleAt = dto.scheduleAt ? new Date(dto.scheduleAt) : null;
    if (dto.timezone !== undefined) update.timezone = dto.timezone;

    if (dto.audience) {
      this.audienceService.assertActorCanTargetAudience(actor, dto.audience);
      const { summary } = await this.audienceService.resolveAudienceUsers(
        dto.audience,
        dto.channels ?? campaign.channels,
      );
      update.audienceType = dto.audience.audienceType;
      update.audienceDefinition = dto.audience;
      update.selectedRoles = dto.audience.selectedRoles ?? [];
      update.excludedRoles = dto.audience.excludedRoles ?? [];
      update.selectedDepartments = dto.audience.selectedDepartments ?? [];
      update.selectedTeams = dto.audience.selectedTeams ?? [];
      update.selectedUserIds = dto.audience.selectedUserIds ?? [];
      update.filters = dto.audience.filters ?? {};
      update['stats.estimatedRecipients'] = summary.eligibleCount;
      update['stats.excludedCount'] = summary.excludedCount;
      update['stats.invalidContactCount'] = summary.invalidContactCount;
      update['stats.duplicateCount'] = summary.duplicateCount;
    }

    validateTemplatePlaceholders([
      String(update.title ?? campaign.title),
      String(update.message ?? campaign.message),
    ]);

    const updated = await this.campaignModel
      .findByIdAndUpdate(campaignId, { $set: update }, { new: true })
      .lean();

    await this.logAudit(actor, 'CAMPAIGN_EDITED', campaignId, null, {
      fields: Object.keys(update),
    });
    return updated;
  }

  async approveCampaign(actor: RequestUserContext, campaignId: string) {
    if (actor.role !== UserRole.SUPER_ADMIN) {
      throw new ForbiddenException('Only Super Admin can approve high-impact pending broadcasts');
    }
    const campaign = await this.campaignModel.findById(campaignId);
    if (!campaign) throw new NotFoundException('Campaign not found');
    if (campaign.createdBy === actor.userId) {
      throw new BadRequestException('A second Super Admin must approve high-impact broadcasts');
    }

    campaign.approvalRequired = false;
    campaign.approvedBy = actor.userId;
    campaign.approvedAt = new Date();
    if (campaign.scheduleAt && campaign.scheduleAt.getTime() > Date.now()) {
      campaign.status = 'SCHEDULED';
    } else {
      campaign.status = 'DRAFT';
    }
    await campaign.save();
    await this.logAudit(actor, 'CAMPAIGN_APPROVED', campaignId, null, {});
    return campaign.toObject();
  }

  async sendOrScheduleCampaign(
    actor: RequestUserContext,
    campaignId: string,
    opts?: { confirmHighImpact?: boolean; scheduleOnly?: boolean },
  ) {
    const campaign = await this.campaignModel.findById(campaignId);
    if (!campaign) throw new NotFoundException('Campaign not found');

    if (campaign.approvalRequired && !campaign.approvedBy) {
      throw new ForbiddenException('Campaign requires second administrator approval before sending');
    }
    if (['COMPLETED', 'PROCESSING', 'CANCELLED'].includes(campaign.status)) {
      throw new BadRequestException(`Campaign already has status ${campaign.status}`);
    }

    this.audienceService.assertActorCanTargetAudience(
      actor,
      campaign.audienceDefinition as unknown as CreateBroadcastCampaignDto['audience'],
    );

    if (campaign.audienceType === 'EVERYONE' && !opts?.confirmHighImpact) {
      throw new BadRequestException(
        'Please confirm high-impact global broadcast dispatch before sending',
      );
    }

    const { eligibleUsers, summary } = await this.audienceService.resolveAudienceUsers(
      campaign.audienceDefinition as unknown as CreateBroadcastCampaignDto['audience'],
      campaign.channels,
    );

    if (eligibleUsers.length === 0) {
      throw new BadRequestException(
        'No eligible recipients matched the selected audience and filters',
      );
    }

    const settings = await this.settingModel.findOne({ key: 'DEFAULT' }).lean();
    const batchSize = Math.max(20, settings?.batchSize ?? 100);

    // Create durable idempotent per-recipient per-channel delivery records in paginated batches
    const createdDeliveryIds: string[] = [];
    for (let i = 0; i < eligibleUsers.length; i += 250) {
      const userChunk = eligibleUsers.slice(i, i + 250);
      const bulkOps = [];
      for (const recipient of userChunk) {
        for (const channel of campaign.channels) {
          const idempotencyKey = `${campaignId}:${recipient.userId}:${channel}`;
          bulkOps.push({
            updateOne: {
              filter: { idempotencyKey },
              update: {
                $setOnInsert: {
                  campaignId,
                  recipientUserId: recipient.userId,
                  recipientRole: recipient.role,
                  recipientDepartment: recipient.department,
                  channel,
                  provider: channel,
                  status: 'QUEUED',
                  attemptCount: 0,
                  idempotencyKey,
                },
              },
              upsert: true,
            },
          });
        }
      }
      if (bulkOps.length > 0) {
        await this.deliveryModel.bulkWrite(bulkOps, { ordered: false });
      }
    }

    const queuedDocs = await this.deliveryModel
      .find({ campaignId, status: 'QUEUED' })
      .select('_id')
      .lean();
    for (const d of queuedDocs) createdDeliveryIds.push(String(d._id));

    const isScheduledFuture =
      Boolean(opts?.scheduleOnly) ||
      (campaign.scheduleAt !== null && campaign.scheduleAt.getTime() > Date.now() + 10_000);

    await this.campaignModel.updateOne(
      { _id: campaignId },
      {
        $set: {
          status: isScheduledFuture ? 'SCHEDULED' : 'QUEUED',
          sentAt: isScheduledFuture ? null : new Date(),
          'stats.estimatedRecipients': summary.eligibleCount,
          'stats.excludedCount': summary.excludedCount,
          'stats.invalidContactCount': summary.invalidContactCount,
          'stats.duplicateCount': summary.duplicateCount,
          'stats.totalJobs': createdDeliveryIds.length,
          'stats.queuedCount': createdDeliveryIds.length,
        },
      },
    );

    await this.logAudit(
      actor,
      isScheduledFuture ? 'CAMPAIGN_SCHEDULED' : 'CAMPAIGN_SENT',
      campaignId,
      null,
      {
        recipientCount: summary.eligibleCount,
        totalChannelJobs: createdDeliveryIds.length,
        scheduleAt: campaign.scheduleAt,
      },
    );

    if (!isScheduledFuture) {
      await this.deliveryService.enqueueOrRunCampaignBatches(
        campaignId,
        createdDeliveryIds,
        batchSize,
      );
    }

    return this.campaignModel.findById(campaignId).lean();
  }

  async cancelCampaign(actor: RequestUserContext, campaignId: string) {
    const campaign = await this.campaignModel.findById(campaignId);
    if (!campaign) throw new NotFoundException('Campaign not found');

    if (['COMPLETED', 'CANCELLED'].includes(campaign.status)) {
      throw new BadRequestException(`Cannot cancel campaign with status ${campaign.status}`);
    }

    campaign.status = 'CANCELLED';
    campaign.cancelledAt = new Date();
    campaign.cancelledBy = actor.userId;
    await campaign.save();

    await this.deliveryModel.updateMany(
      { campaignId, status: 'QUEUED' },
      { $set: { status: 'SKIPPED', failureReason: 'Campaign cancelled by administrator' } },
    );
    await this.deliveryService.refreshCampaignStats(campaignId);
    await this.logAudit(actor, 'CAMPAIGN_CANCELLED', campaignId, null, {});

    return this.campaignModel.findById(campaignId).lean();
  }

  async duplicateCampaign(actor: RequestUserContext, campaignId: string) {
    const src = await this.campaignModel.findById(campaignId).lean();
    if (!src) throw new NotFoundException('Campaign not found');

    const copy = await this.campaignModel.create({
      campaignName: `${src.campaignName} (Copy)`,
      title: src.title,
      message: src.message,
      description: src.description,
      imageUrl: src.imageUrl,
      icon: src.icon,
      category: src.category,
      customCategory: src.customCategory,
      priority: src.priority,
      actionUrl: src.actionUrl,
      audienceType: src.audienceType,
      audienceDefinition: src.audienceDefinition,
      selectedRoles: src.selectedRoles,
      excludedRoles: src.excludedRoles,
      selectedDepartments: src.selectedDepartments,
      selectedTeams: src.selectedTeams,
      selectedUserIds: src.selectedUserIds,
      filters: src.filters,
      channels: src.channels,
      templateId: src.templateId,
      templateVariables: src.templateVariables,
      scheduleAt: null,
      timezone: src.timezone,
      status: 'DRAFT',
      createdBy: actor.userId,
      createdByRole: actor.role,
    });

    await this.logAudit(actor, 'CAMPAIGN_DUPLICATED', String(copy._id), campaignId, {});
    return copy.toObject();
  }

  async listCampaigns(params: {
    status?: string;
    category?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(params.page || 1));
    const limit = Math.min(50, Math.max(5, Number(params.limit || 15)));
    const filter: Record<string, unknown> = {};

    if (params.status && params.status !== 'ALL') {
      filter.status = params.status.toUpperCase();
    }
    if (params.category && params.category !== 'ALL') {
      filter.category = params.category.toUpperCase();
    }
    if (params.search?.trim()) {
      const rx = new RegExp(params.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ campaignName: rx }, { title: rx }, { message: rx }];
    }

    const [items, total] = await Promise.all([
      this.campaignModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.campaignModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getCampaignDetail(campaignId: string) {
    const campaign = await this.campaignModel.findById(campaignId).lean();
    if (!campaign) throw new NotFoundException('Campaign not found');
    await this.deliveryService.refreshCampaignStats(campaignId);
    return this.campaignModel.findById(campaignId).lean();
  }

  async listCampaignDeliveries(
    campaignId: string,
    params: {
      role?: string;
      department?: string;
      channel?: string;
      status?: string;
      userId?: string;
      from?: string;
      to?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const page = Math.max(1, Number(params.page || 1));
    const limit = Math.min(100, Math.max(10, Number(params.limit || 25)));
    const filter: Record<string, unknown> = { campaignId };

    if (params.role && params.role !== 'ALL') filter.recipientRole = params.role.toUpperCase();
    if (params.department && params.department !== 'ALL') {
      filter.recipientDepartment = params.department.toUpperCase();
    }
    if (params.channel && params.channel !== 'ALL') filter.channel = params.channel.toUpperCase();
    if (params.status && params.status !== 'ALL') filter.status = params.status.toUpperCase();
    if (params.userId?.trim()) filter.recipientUserId = params.userId.trim();
    if (params.from || params.to) {
      const range: Record<string, Date> = {};
      if (params.from) range.$gte = new Date(params.from);
      if (params.to) range.$lte = new Date(params.to);
      filter.createdAt = range;
    }

    const [items, total] = await Promise.all([
      this.deliveryModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.deliveryModel.countDocuments(filter),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async exportCampaignDeliveriesCsv(campaignId: string): Promise<{ filename: string; csv: string }> {
    const rows = await this.deliveryModel
      .find({ campaignId })
      .sort({ createdAt: -1 })
      .limit(10_000)
      .lean();

    const header = [
      'Delivery ID',
      'Campaign ID',
      'Recipient User ID',
      'Role',
      'Department',
      'Channel',
      'Provider',
      'Provider Message ID',
      'Status',
      'Attempts',
      'Last Attempt',
      'Delivered At',
      'Read At',
      'Clicked At',
      'Failure Reason',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      header.map(esc).join(','),
      ...rows.map((r) =>
        [
          r._id,
          r.campaignId,
          r.recipientUserId,
          r.recipientRole,
          r.recipientDepartment || '',
          r.channel,
          r.provider,
          r.providerMessageId || '',
          r.status,
          r.attemptCount,
          r.lastAttemptAt ? new Date(r.lastAttemptAt).toISOString() : '',
          r.deliveredAt ? new Date(r.deliveredAt).toISOString() : '',
          r.readAt ? new Date(r.readAt).toISOString() : '',
          r.clickedAt ? new Date(r.clickedAt).toISOString() : '',
          r.failureReason || '',
        ]
          .map(esc)
          .join(','),
      ),
    ];

    return {
      filename: `shopixo-campaign-${campaignId}-deliveries.csv`,
      csv: lines.join('\n'),
    };
  }

  async getOverviewAndAnalytics() {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000);
    const [
      campaignCount,
      scheduledCount,
      draftCount,
      statusGroups,
      channelGroups,
      roleGroups,
      dailyDeliveries,
      inAppReadStats,
      providers,
    ] = await Promise.all([
      this.campaignModel.countDocuments({ status: { $ne: 'DRAFT' } }),
      this.campaignModel.countDocuments({ status: 'SCHEDULED' }),
      this.campaignModel.countDocuments({ status: 'DRAFT' }),
      this.deliveryModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.deliveryModel.aggregate<{ _id: { channel: string; status: string }; count: number }>([
        { $group: { _id: { channel: '$channel', status: '$status' }, count: { $sum: 1 } } },
      ]),
      this.deliveryModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$recipientRole', count: { $sum: 1 } } },
      ]),
      this.deliveryModel.aggregate<{ _id: string; sent: number; failed: number }>([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            sent: { $sum: 1 },
            failed: {
              $sum: { $cond: [{ $eq: ['$status', 'FAILED'] }, 1, 0] },
            },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      this.notificationModel.aggregate<{ _id: boolean; count: number }>([
        { $group: { _id: '$isRead', count: { $sum: 1 } } },
      ]),
      this.deliveryService.getProviderDiagnostics(),
    ]);

    const sMap: Record<string, number> = {};
    for (const row of statusGroups) sMap[row._id] = row.count;

    const channelPerf: Record<
      string,
      { total: number; accepted: number; delivered: number; failed: number; skipped: number }
    > = {};
    for (const row of channelGroups) {
      const ch = row._id.channel;
      if (!channelPerf[ch]) {
        channelPerf[ch] = { total: 0, accepted: 0, delivered: 0, failed: 0, skipped: 0 };
      }
      channelPerf[ch].total += row.count;
      if (row._id.status === 'PROVIDER_ACCEPTED') channelPerf[ch].accepted += row.count;
      if (['DELIVERED', 'READ', 'CLICKED'].includes(row._id.status)) channelPerf[ch].delivered += row.count;
      if (row._id.status === 'FAILED') channelPerf[ch].failed += row.count;
      if (row._id.status === 'SKIPPED') channelPerf[ch].skipped += row.count;
    }

    const totalNotificationsStored = await this.notificationModel.countDocuments();
    const inAppRead = inAppReadStats.find((r) => r._id === true)?.count || 0;
    const inAppUnread = inAppReadStats.find((r) => r._id === false)?.count || 0;

    const totalDelivered = sMap['DELIVERED'] || 0;
    const totalAccepted = sMap['PROVIDER_ACCEPTED'] || 0;
    const totalRead = Math.max(inAppRead, sMap['READ'] || 0);
    const totalClicked = sMap['CLICKED'] || 0;
    const totalFailed = sMap['FAILED'] || 0;
    const totalPending = (sMap['QUEUED'] || 0) + (sMap['PROCESSING'] || 0);

    const clickDenominator = Math.max(1, totalDelivered + totalAccepted + totalRead);

    return {
      kpis: {
        totalNotificationsSent: totalNotificationsStored,
        totalBroadcastCampaigns: campaignCount,
        totalRecipientsReached: totalDelivered + totalAccepted + totalRead,
        successfullyDelivered: totalDelivered,
        providerAccepted: totalAccepted,
        pushNotificationsSent: (channelPerf['PUSH']?.total || 0) + (channelPerf['WEB_PUSH']?.total || 0),
        emailNotificationsSent: channelPerf['EMAIL']?.total || 0,
        smsNotificationsSent: channelPerf['SMS']?.total || 0,
        failedNotifications: totalFailed,
        pendingNotifications: totalPending,
        scheduledNotifications: scheduledCount,
        draftNotifications: draftCount,
        readNotifications: inAppRead,
        unreadNotifications: inAppUnread,
        clickThroughRatePct: Number(((totalClicked / clickDenominator) * 100).toFixed(2)),
      },
      charts: {
        dailySent: dailyDeliveries,
        weeklyActivity: this.bucketWeekly(dailyDeliveries),
        monthlyActivity: dailyDeliveries.slice(-30),
        roleDistribution: roleGroups.map((r) => ({ role: r._id || 'UNKNOWN', count: r.count })),
        channelPerformance: Object.entries(channelPerf).map(([channel, stats]) => ({
          channel,
          ...stats,
        })),
        readVsUnread: [
          { label: 'Read', count: inAppRead },
          { label: 'Unread', count: inAppUnread },
        ],
        failedVsSuccessful: [
          { label: 'Confirmed Delivered', count: totalDelivered + totalRead + totalClicked },
          { label: 'Provider Accepted', count: totalAccepted },
          { label: 'Failed', count: totalFailed },
        ],
      },
      providers,
    };
  }

  private bucketWeekly(rows: Array<{ _id: string; sent: number; failed: number }>) {
    const weeks = new Map<string, { week: string; sent: number; failed: number }>();
    for (const r of rows) {
      const dt = new Date(r._id);
      const day = dt.getUTCDay();
      const monday = new Date(dt);
      monday.setUTCDate(dt.getUTCDate() - ((day + 6) % 7));
      const key = monday.toISOString().slice(0, 10);
      const bucket = weeks.get(key) ?? { week: key, sent: 0, failed: 0 };
      bucket.sent += r.sent;
      bucket.failed += r.failed;
      weeks.set(key, bucket);
    }
    return Array.from(weeks.values());
  }

  // ---- Templates / Categories / Settings / Audit ----

  async listTemplates(status?: string) {
    const filter: Record<string, unknown> = {};
    if (status && status !== 'ALL') filter.status = status.toUpperCase();
    return this.templateModel.find(filter).sort({ updatedAt: -1 }).lean();
  }

  async upsertTemplate(actor: RequestUserContext, dto: UpsertBroadcastTemplateDto) {
    const placeholders = validateTemplatePlaceholders([dto.titleTemplate, dto.bodyTemplate]);
    const saved = await this.templateModel
      .findOneAndUpdate(
        { eventKey: dto.eventKey.trim() },
        {
          $set: {
            name: sanitizePlainText(dto.name),
            category: dto.category.trim().toUpperCase(),
            roleScope: dto.roleScope?.length ? dto.roleScope : ['ALL'],
            titleTemplate: sanitizePlainText(dto.titleTemplate),
            bodyTemplate: sanitizePlainText(dto.bodyTemplate),
            channelTemplates: dto.channelTemplates ?? {},
            placeholders,
            channels: dto.channels ?? ['IN_APP', 'EMAIL'],
            status: dto.status || 'ACTIVE',
            isActive: dto.status !== 'ARCHIVED',
          },
        },
        { upsert: true, new: true },
      )
      .lean();
    await this.logAudit(actor, 'TEMPLATE_UPSERTED', null, String(saved._id), {
      eventKey: dto.eventKey,
      supportedPlaceholders: SUPPORTED_PLACEHOLDERS,
    });
    return saved;
  }

  async deleteOrArchiveTemplate(actor: RequestUserContext, id: string) {
    const updated = await this.templateModel
      .findByIdAndUpdate(id, { $set: { status: 'ARCHIVED', isActive: false } }, { new: true })
      .lean();
    if (!updated) throw new NotFoundException('Notification template not found');
    await this.logAudit(actor, 'TEMPLATE_ARCHIVED', null, id, {});
    return updated;
  }

  async listCategories() {
    return this.categoryModel.find().sort({ isSystem: -1, name: 1 }).lean();
  }

  async upsertCategory(actor: RequestUserContext, dto: UpsertNotificationCategoryDto) {
    const key = dto.key.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    const saved = await this.categoryModel
      .findOneAndUpdate(
        { key },
        {
          $set: {
            name: sanitizePlainText(dto.name),
            description: sanitizePlainText(dto.description || ''),
            icon: dto.icon?.trim() || 'bell',
            isActive: dto.isActive ?? true,
          },
          $setOnInsert: { key, isSystem: false, isMandatory: false },
        },
        { upsert: true, new: true },
      )
      .lean();
    await this.logAudit(actor, 'CATEGORY_UPSERTED', null, String(saved._id), { key });
    return saved;
  }

  async getSettings() {
    const [settings, providers] = await Promise.all([
      this.settingModel.findOne({ key: 'DEFAULT' }).lean(),
      this.deliveryService.getProviderDiagnostics(),
    ]);
    return { settings: settings || { key: 'DEFAULT' }, providers };
  }

  async updateSettings(actor: RequestUserContext, dto: UpdateNotificationSettingsDto) {
    const saved = await this.settingModel
      .findOneAndUpdate({ key: 'DEFAULT' }, { $set: dto }, { upsert: true, new: true })
      .lean();
    await this.logAudit(actor, 'SETTINGS_UPDATED', null, 'DEFAULT', {
      fields: Object.keys(dto),
    });
    return saved;
  }

  async listAuditLogs(page = 1, limit = 30) {
    const safePage = Math.max(1, page);
    const safeLimit = Math.min(100, Math.max(5, limit));
    const [items, total] = await Promise.all([
      this.auditModel
        .find()
        .sort({ createdAt: -1 })
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit)
        .lean(),
      this.auditModel.countDocuments(),
    ]);
    return {
      items,
      meta: { page: safePage, limit: safeLimit, total, totalPages: Math.max(1, Math.ceil(total / safeLimit)) },
    };
  }

  // ---- User Notification Center Endpoints (Strictly Isolated by userId) ----

  async listUserNotifications(
    userId: string,
    params: {
      status?: string;
      category?: string;
      search?: string;
      since?: string;
      page?: number;
      limit?: number;
    },
    userRole?: string,
  ) {
    const page = Math.max(1, Number(params.page || 1));
    const limit = Math.min(50, Math.max(5, Number(params.limit || 25)));
    const andClauses: Record<string, unknown>[] = [{ userId }];
    const roleFilter = buildNotificationRoleFilter(userRole);
    if (Object.keys(roleFilter).length > 0) {
      andClauses.push(roleFilter);
    }

    if (params.status === 'ARCHIVED') {
      andClauses.push({ isArchived: true });
    } else {
      andClauses.push({ isArchived: { $ne: true } });
      if (params.status === 'UNREAD') andClauses.push({ isRead: false });
      if (params.status === 'READ') andClauses.push({ isRead: true });
    }

    if (params.category && params.category !== 'ALL') {
      andClauses.push({ category: params.category.toUpperCase() });
    }
    if (params.since) {
      const dt = new Date(params.since);
      if (!Number.isNaN(dt.getTime())) {
        andClauses.push({ createdAt: { $gte: dt } });
      }
    }
    if (params.search?.trim()) {
      const rx = new RegExp(params.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      andClauses.push({ $or: [{ title: rx }, { body: rx }, { description: rx }] });
    }

    const filter: Record<string, unknown> =
      andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

    const unreadFilterClauses: Record<string, unknown>[] = [
      { userId },
      { isArchived: { $ne: true } },
      { isRead: false },
    ];
    if (Object.keys(roleFilter).length > 0) {
      unreadFilterClauses.push(roleFilter);
    }

    const [items, total, unreadCount] = await Promise.all([
      this.notificationModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.notificationModel.countDocuments(filter),
      this.notificationModel.countDocuments(
        unreadFilterClauses.length === 3 ? { userId, isArchived: { $ne: true }, isRead: false } : { $and: unreadFilterClauses },
      ),
    ]);

    return {
      items,
      unreadCount,
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  private async invalidateUnreadCache(userId: string) {
    if (!userId || this.redis?.client.status !== 'ready') return;
    const keys = [
      `notifications:unread:${userId}`,
      `notifications:unread:v2:ANY:${userId}`,
      ...Object.values(UserRole).map((r) => `notifications:unread:v2:${r}:${userId}`),
    ];
    await this.redis.client.del(...keys).catch(() => undefined);
  }

  private async enforceDeviceRateLimit(userId: string) {
    if (!userId || this.redis?.client.status !== 'ready') return;
    const key = `ratelimit:push-register:${userId}`;
    try {
      const count = await this.redis.client.incr(key);
      if (count === 1) {
        await this.redis.client.expire(key, 60);
      }
      if (count > 25) {
        throw new HttpException(
          {
            message: 'Too many device token updates. Please wait a minute before retrying.',
            errorCode: 'RATE_LIMIT_EXCEEDED',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    } catch (err) {
      if (err instanceof HttpException) throw err;
    }
  }

  async getUnreadCount(userId: string, userRole?: string) {
    const cacheKey = `notifications:unread:v2:${userRole || 'ANY'}:${userId}`;
    if (this.redis?.client.status === 'ready') {
      const cached = await this.redis.client.get(cacheKey).catch(() => null);
      if (cached !== null) {
        const parsed = Number(cached);
        if (!Number.isNaN(parsed)) {
          return { unreadCount: parsed };
        }
      }
    }
    const roleFilter = buildNotificationRoleFilter(userRole);
    const countQuery =
      Object.keys(roleFilter).length > 0
        ? { $and: [{ userId, isArchived: { $ne: true }, isRead: false }, roleFilter] }
        : { userId, isArchived: { $ne: true }, isRead: false };
    const unreadCount = await this.notificationModel.countDocuments(countQuery);
    if (this.redis?.client.status === 'ready') {
      await this.redis.client.set(cacheKey, String(unreadCount), 'EX', 30).catch(() => undefined);
    }
    return { unreadCount };
  }

  async getNotificationById(userId: string, notificationId: string, userRole?: string) {
    const roleFilter = buildNotificationRoleFilter(userRole);
    const query =
      Object.keys(roleFilter).length > 0
        ? { $and: [{ _id: notificationId, userId }, roleFilter] }
        : { _id: notificationId, userId };
    const item = await this.notificationModel.findOne(query).lean();
    if (!item) throw new NotFoundException('Notification not found');
    return item;
  }

  async markRead(userId: string, notificationId: string, isRead = true, userRole?: string) {
    const now = new Date();
    const roleFilter = buildNotificationRoleFilter(userRole);
    const query =
      Object.keys(roleFilter).length > 0
        ? { $and: [{ _id: notificationId, userId }, roleFilter] }
        : { _id: notificationId, userId };
    const updated = await this.notificationModel
      .findOneAndUpdate(
        query,
        { $set: { isRead, readAt: isRead ? now : null } },
        { new: true },
      )
      .lean();
    if (!updated) throw new NotFoundException('Notification not found');

    if (isRead && updated.campaignId) {
      await this.deliveryModel.updateMany(
        {
          campaignId: updated.campaignId,
          recipientUserId: userId,
          channel: 'IN_APP',
          status: { $in: ['DELIVERED', 'PROVIDER_ACCEPTED'] },
        },
        { $set: { status: 'READ', readAt: now } },
      );
      void this.deliveryService.refreshCampaignStats(updated.campaignId);
    }

    await this.invalidateUnreadCache(userId);
    return updated;
  }

  async markAllRead(userId: string, userRole?: string) {
    const now = new Date();
    const roleFilter = buildNotificationRoleFilter(userRole);
    const query =
      Object.keys(roleFilter).length > 0
        ? { $and: [{ userId, isRead: false, isArchived: { $ne: true } }, roleFilter] }
        : { userId, isRead: false, isArchived: { $ne: true } };
    const res = await this.notificationModel.updateMany(
      query,
      { $set: { isRead: true, readAt: now } },
    );
    await this.invalidateUnreadCache(userId);
    return { updatedCount: res.modifiedCount };
  }

  async archiveNotification(userId: string, notificationId: string, userRole?: string) {
    const roleFilter = buildNotificationRoleFilter(userRole);
    const query =
      Object.keys(roleFilter).length > 0
        ? { $and: [{ _id: notificationId, userId }, roleFilter] }
        : { _id: notificationId, userId };
    const updated = await this.notificationModel
      .findOneAndUpdate(
        query,
        { $set: { isArchived: true, archivedAt: new Date() } },
        { new: true },
      )
      .lean();
    if (!updated) throw new NotFoundException('Notification not found');
    await this.invalidateUnreadCache(userId);
    return updated;
  }

  async trackClick(userId: string, notificationId: string, userRole?: string) {
    const now = new Date();
    const roleFilter = buildNotificationRoleFilter(userRole);
    const query =
      Object.keys(roleFilter).length > 0
        ? { $and: [{ _id: notificationId, userId }, roleFilter] }
        : { _id: notificationId, userId };
    const updated = await this.notificationModel
      .findOneAndUpdate(
        query,
        { $set: { clickedAt: now, isRead: true, readAt: now } },
        { new: true },
      )
      .lean();
    if (!updated) throw new NotFoundException('Notification not found');

    if (updated.campaignId) {
      await this.deliveryModel.updateMany(
        { campaignId: updated.campaignId, recipientUserId: userId },
        { $set: { status: 'CLICKED', clickedAt: now, readAt: now } },
      );
      void this.deliveryService.refreshCampaignStats(updated.campaignId);
    }
    await this.invalidateUnreadCache(userId);
    return updated;
  }

  async listUserDevices(userId: string) {
    const docs = await this.pushTokenModel
      .find({ userId })
      .sort({ isActive: -1, lastSeenAt: -1 })
      .limit(30)
      .lean();

    return docs.map((d) => {
      const rawToken = String(d.token || '');
      const maskedToken =
        rawToken.length > 16 ? `${rawToken.slice(0, 8)}...${rawToken.slice(-8)}` : '***';
      return {
        id: String(d._id),
        deviceId: d.deviceId ?? null,
        platform: d.platform,
        tokenType: d.tokenType,
        tokenPreview: maskedToken,
        browserName: d.browserName ?? null,
        osName: d.osName ?? null,
        deviceName: d.deviceName ?? null,
        isActive: Boolean(d.isActive),
        tokenStatus: d.tokenStatus || (d.isActive ? 'ACTIVE' : 'INVALID'),
        lastSeenAt: d.lastSeenAt,
        deactivatedAt: d.deactivatedAt ?? null,
        deactivationReason: d.deactivationReason ?? null,
        lastDeliveryStatus: d.lastDeliveryStatus ?? null,
        lastError: d.lastError ?? null,
      };
    });
  }

  async removeDeviceById(userId: string, deviceIdOrTokenId: string) {
    const ref = deviceIdOrTokenId.trim();
    const orClauses: Array<Record<string, unknown>> = [{ deviceId: ref }];
    if (Types.ObjectId.isValid(ref)) {
      orClauses.push({ _id: new Types.ObjectId(ref) });
    }
    const res = await this.pushTokenModel.updateMany(
      { userId, $or: orClauses },
      {
        $set: {
          isActive: false,
          tokenStatus: 'LOGGED_OUT',
          deactivatedAt: new Date(),
          deactivationReason: 'USER_REVOKED_DEVICE',
        },
      },
    );
    return { deactivated: res.modifiedCount };
  }

  async refreshDeviceToken(userId: string, dto: RefreshDevicePushTokenDto) {
    await this.enforceDeviceRateLimit(userId);
    if (!dto.newToken?.trim()) {
      throw new BadRequestException('newToken is required');
    }
    const now = new Date();
    if (dto.oldToken?.trim()) {
      await this.pushTokenModel.updateMany(
        { userId, token: dto.oldToken.trim() },
        {
          $set: {
            isActive: false,
            tokenStatus: 'EXPIRED',
            deactivatedAt: now,
            deactivationReason: 'TOKEN_ROTATED',
          },
        },
      );
    }
    const platform = dto.platform || 'android';
    const token = dto.newToken.trim();
    const tokenType = dto.tokenType
      ? dto.tokenType
      : token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken[')
        ? 'EXPO'
        : platform === 'ios' && /^[a-f0-9]{64,}$/i.test(token)
          ? 'APNS'
          : 'FCM';
    const doc = await this.pushTokenModel.findOneAndUpdate(
      { token },
      {
        $set: {
          userId,
          token,
          tokenType,
          platform,
          deviceId: dto.deviceId?.trim() || null,
          browserName: dto.browserName?.trim() || null,
          osName: dto.osName?.trim() || null,
          deviceName: dto.deviceName?.trim() || null,
          userAgent: dto.userAgent?.trim() || null,
          isActive: true,
          tokenStatus: 'ACTIVE',
          deactivatedAt: null,
          deactivationReason: null,
          lastError: null,
          lastSeenAt: now,
        },
      },
      { upsert: true, new: true },
    );
    return { refreshed: true, id: String(doc._id), tokenType: doc.tokenType, platform: doc.platform };
  }
}
