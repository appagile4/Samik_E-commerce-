import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { Model, Types } from 'mongoose';
import * as nodemailer from 'nodemailer';
import { UserRole } from '@app/common';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import {
  DevicePushToken,
  DevicePushTokenDocument,
  Notification,
  NotificationDocument,
} from '../schemas/engagement.schemas';
import { PushDispatcherService } from '../push-dispatcher.service';
import { RealtimeGateway } from '../realtime.gateway';
import {
  BroadcastCampaign,
  BroadcastCampaignDocument,
  NotificationDeliveryRecord,
  NotificationDeliveryRecordDocument,
  NotificationPreference,
  NotificationPreferenceDocument,
  NotificationSettingConfig,
  NotificationSettingConfigDocument,
} from './notification.schemas';
import {
  escapeHtml,
  MANDATORY_SECURITY_CATEGORIES,
  preferenceGroupForCategory,
  renderTemplateString,
  sanitizePlainText,
  validateActionUrl,
} from './notification-helpers';

export const BROADCAST_JOBS_QUEUE = 'notifications.broadcast.jobs';

export interface UserNotificationPreferenceView {
  userId: string;
  role: string;
  categoryPreferences: Record<string, boolean>;
  channelPreferences: Record<string, boolean>;
  marketingConsent: { emailPromotions: boolean; smsPromotions: boolean };
  mandatoryCategories: string[];
  lockedKeys: string[];
  pushEnabled: boolean;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  promotionalEnabled: boolean;
  orderUpdates: boolean;
  deliveryUpdates: boolean;
  paymentUpdates: boolean;
  supportUpdates: boolean;
  accountSecurity: boolean;
}

export interface BroadcastDeliveryJobMessage {
  campaignId: string;
  deliveryIds: string[];
}

interface RecipientIdentityCache {
  email: string | null;
  phone: string | null;
  fullName: string;
  role: string;
  department: string | null;
}

@Injectable()
export class NotificationDeliveryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationDeliveryService.name);
  private mailTransporter: nodemailer.Transporter | null = null;
  private schedulerInterval: ReturnType<typeof setInterval> | null = null;

  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(BroadcastCampaign.name)
    private readonly campaignModel: Model<BroadcastCampaignDocument>,
    @InjectModel(NotificationDeliveryRecord.name)
    private readonly deliveryModel: Model<NotificationDeliveryRecordDocument>,
    @InjectModel(NotificationPreference.name)
    private readonly preferenceModel: Model<NotificationPreferenceDocument>,
    @InjectModel(NotificationSettingConfig.name)
    private readonly settingModel: Model<NotificationSettingConfigDocument>,
    @InjectModel(DevicePushToken.name)
    private readonly pushTokenModel: Model<DevicePushTokenDocument>,
    private readonly configService: ConfigService,
    private readonly rabbitmq: RabbitmqService,
    private readonly realtime: RealtimeGateway,
    @Optional()
    private readonly pushDispatcher?: PushDispatcherService,
    @Optional()
    private readonly redis?: RedisService,
  ) {
    const smtpHost = this.configService.get<string>('SMTP_HOST', '').trim();
    if (smtpHost && smtpHost !== 'smtp.example.com') {
      const smtpPort = Number(this.configService.get<string | number>('SMTP_PORT', 587));
      const rawSecure = this.configService.get<string | boolean>('SMTP_SECURE', false);
      const secure = rawSecure === true || String(rawSecure).toLowerCase() === 'true';
      const smtpUser = this.configService.get<string>('SMTP_USER', '').trim();
      const smtpPass = this.configService.get<string>('SMTP_PASS', '').replace(/\s+/g, '');
      this.mailTransporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure,
        auth: { user: smtpUser, pass: smtpPass },
      });
    }
  }

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;

    await Promise.all([
      this.campaignModel.syncIndexes().catch(() => undefined),
      this.deliveryModel.syncIndexes().catch(() => undefined),
      this.preferenceModel.syncIndexes().catch(() => undefined),
    ]);

    const queueBound = await this.rabbitmq
      .consumeWork<BroadcastDeliveryJobMessage>(
        BROADCAST_JOBS_QUEUE,
        async (job) => {
          await this.processDeliveryJobBatch(job.campaignId, job.deliveryIds);
        },
        { maxRetries: 4, prefetch: 4 },
      )
      .catch(() => false);

    if (queueBound) {
      this.logger.log(`Bound durable broadcast queue: ${BROADCAST_JOBS_QUEUE}`);
    }

    // Periodic worker for due scheduled campaigns & exponential backoff retries
    this.schedulerInterval = setInterval(() => {
      void this.tickScheduledAndRetries();
    }, 15_000);
    this.schedulerInterval.unref?.();
  }

  onModuleDestroy() {
    if (this.schedulerInterval) {
      clearInterval(this.schedulerInterval);
      this.schedulerInterval = null;
    }
  }

  async getProviderDiagnostics() {
    const pushCaps = this.pushDispatcher?.getCapabilitySummary() ?? {
      fcmConfigured: false,
      fcmProjectId: null,
      fcmWebPushReady: false,
      fcmWebVapidKey: null,
      apnsKeyLoaded: false,
      apnsDirectReady: false,
      expoPushReady: true,
      webPushReady: false,
      legacyWebPushReady: false,
      vapidPublicKey: null,
    };
    const smsToken = this.configService.get<string>('SMS_API_TOKEN', '').trim();
    const smsConfigured =
      Boolean(smsToken) && !smsToken.startsWith('example_') && !smsToken.startsWith('your_');

    return {
      inAppReady: true,
      realtimeSocketReady: true,
      push: pushCaps,
      emailConfigured: Boolean(this.mailTransporter),
      smsConfigured,
      smsProvider: smsConfigured ? 'HTTP_SMS_GATEWAY' : 'UNCONFIGURED',
    };
  }

  private formatPreferenceView(
    userId: string,
    role: string,
    categoryPreferences: Record<string, boolean>,
    channelPreferences: Record<string, boolean>,
    marketingConsent: { emailPromotions: boolean; smsPromotions: boolean },
  ): UserNotificationPreferenceView {
    return {
      userId,
      role,
      categoryPreferences,
      channelPreferences,
      marketingConsent,
      mandatoryCategories: Array.from(MANDATORY_SECURITY_CATEGORIES),
      lockedKeys: ['ACCOUNT_SECURITY', 'IN_APP'],
      pushEnabled: channelPreferences.PUSH !== false,
      inAppEnabled: channelPreferences.IN_APP !== false,
      emailEnabled: channelPreferences.EMAIL !== false,
      smsEnabled: Boolean(channelPreferences.SMS),
      promotionalEnabled: Boolean(categoryPreferences.PROMOTIONAL_OFFER),
      orderUpdates: categoryPreferences.ORDER_UPDATE !== false,
      deliveryUpdates: categoryPreferences.ORDER_UPDATE !== false,
      paymentUpdates: categoryPreferences.PAYMENT_UPDATE !== false,
      supportUpdates: categoryPreferences.SUPPORT_UPDATE !== false,
      accountSecurity: true,
    };
  }

  async getOrCreateUserPreferences(
    userId: string,
    role: string,
  ): Promise<UserNotificationPreferenceView> {
    const existing = await this.preferenceModel.findOne({ userId }).lean();
    if (existing) {
      return this.formatPreferenceView(
        String(existing.userId),
        String(existing.role),
        existing.categoryPreferences || {},
        existing.channelPreferences || {},
        existing.marketingConsent || { emailPromotions: false, smsPromotions: false },
      );
    }

    const created = await this.preferenceModel.create({
      userId,
      role,
      categoryPreferences: {
        ORDER_UPDATE: true,
        PAYMENT_UPDATE: true,
        ACCOUNT_SECURITY: true,
        SUPPORT_UPDATE: true,
        PROMOTIONAL_OFFER: false,
        GENERAL_ANNOUNCEMENT: true,
        BLOG_UPDATE: true,
      },
      channelPreferences: {
        IN_APP: true,
        PUSH: true,
        WEB_PUSH: true,
        EMAIL: true,
        SMS: false,
      },
      marketingConsent: {
        emailPromotions: false,
        smsPromotions: false,
      },
    });
    const obj = created.toObject();
    return this.formatPreferenceView(
      String(obj.userId),
      String(obj.role),
      obj.categoryPreferences || {},
      obj.channelPreferences || {},
      obj.marketingConsent || { emailPromotions: false, smsPromotions: false },
    );
  }

  async updateUserPreferences(
    userId: string,
    role: string,
    body: {
      categoryPreferences?: Record<string, boolean>;
      channelPreferences?: Record<string, boolean>;
      marketingConsent?: { emailPromotions?: boolean; smsPromotions?: boolean };
      pushEnabled?: boolean;
      inAppEnabled?: boolean;
      emailEnabled?: boolean;
      smsEnabled?: boolean;
      promotionalEnabled?: boolean;
      orderUpdates?: boolean;
      deliveryUpdates?: boolean;
      paymentUpdates?: boolean;
      supportUpdates?: boolean;
    },
  ): Promise<UserNotificationPreferenceView> {
    const current = await this.getOrCreateUserPreferences(userId, role);

    const flatCategoryPatches: Record<string, boolean> = {};
    if (typeof body.promotionalEnabled === 'boolean') {
      flatCategoryPatches.PROMOTIONAL_OFFER = body.promotionalEnabled;
    }
    if (typeof body.orderUpdates === 'boolean') {
      flatCategoryPatches.ORDER_UPDATE = body.orderUpdates;
    } else if (typeof body.deliveryUpdates === 'boolean') {
      flatCategoryPatches.ORDER_UPDATE = body.deliveryUpdates;
    }
    if (typeof body.paymentUpdates === 'boolean') {
      flatCategoryPatches.PAYMENT_UPDATE = body.paymentUpdates;
    }
    if (typeof body.supportUpdates === 'boolean') {
      flatCategoryPatches.SUPPORT_UPDATE = body.supportUpdates;
    }

    const flatChannelPatches: Record<string, boolean> = {};
    if (typeof body.pushEnabled === 'boolean') {
      flatChannelPatches.PUSH = body.pushEnabled;
    }
    if (typeof body.emailEnabled === 'boolean') {
      flatChannelPatches.EMAIL = body.emailEnabled;
    }
    if (typeof body.smsEnabled === 'boolean') {
      flatChannelPatches.SMS = body.smsEnabled;
    }

    const nextCategoryPrefs: Record<string, boolean> = {
      ...(current.categoryPreferences || {}),
      ...flatCategoryPatches,
      ...(body.categoryPreferences || {}),
      // Mandatory security and operational safety notifications cannot be turned off
      ACCOUNT_SECURITY: true,
    };

    const nextChannelPrefs: Record<string, boolean> = {
      ...(current.channelPreferences || {}),
      ...flatChannelPatches,
      ...(body.channelPreferences || {}),
      // Mandatory in-app record cannot be disabled for account safety notices
      IN_APP: true,
    };

    const nextMarketingConsent = {
      emailPromotions:
        typeof body.marketingConsent?.emailPromotions === 'boolean'
          ? body.marketingConsent.emailPromotions
          : Boolean(current.marketingConsent?.emailPromotions),
      smsPromotions:
        typeof body.marketingConsent?.smsPromotions === 'boolean'
          ? body.marketingConsent.smsPromotions
          : Boolean(current.marketingConsent?.smsPromotions),
    };

    const updated = await this.preferenceModel
      .findOneAndUpdate(
        { userId },
        {
          $set: {
            role,
            categoryPreferences: nextCategoryPrefs,
            channelPreferences: nextChannelPrefs,
            marketingConsent: nextMarketingConsent,
          },
        },
        { upsert: true, new: true },
      )
      .lean();

    return this.formatPreferenceView(
      String(updated.userId),
      String(updated.role),
      updated.categoryPreferences || nextCategoryPrefs,
      updated.channelPreferences || nextChannelPrefs,
      updated.marketingConsent || nextMarketingConsent,
    );
  }

  evaluatePreferencePermission(
    pref: NotificationPreference | null,
    category: string,
    channel: string,
  ): { allowed: boolean; skipReason?: string } {
    if (MANDATORY_SECURITY_CATEGORIES.has(category)) {
      return { allowed: true };
    }
    if (!pref) {
      // Promotional marketing email/SMS requires explicit opt-in consent when user preference exists/defaults
      if (category === 'PROMOTIONAL_OFFER' && (channel === 'EMAIL' || channel === 'SMS')) {
        return {
          allowed: false,
          skipReason: `Skipped promotional ${channel}: recipient has not opted in to marketing consent`,
        };
      }
      return { allowed: true };
    }

    const groupKey = preferenceGroupForCategory(category);
    if (pref.categoryPreferences?.[groupKey] === false) {
      return {
        allowed: false,
        skipReason: `Skipped ${channel}: recipient disabled ${groupKey} notifications`,
      };
    }

    if (channel !== 'IN_APP' && pref.channelPreferences?.[channel] === false) {
      return {
        allowed: false,
        skipReason: `Skipped ${channel}: recipient disabled ${channel} channel`,
      };
    }

    if (category === 'PROMOTIONAL_OFFER') {
      if (channel === 'EMAIL' && !pref.marketingConsent?.emailPromotions) {
        return {
          allowed: false,
          skipReason: 'Skipped promotional EMAIL: recipient has not opted in to email promotions',
        };
      }
      if (channel === 'SMS' && !pref.marketingConsent?.smsPromotions) {
        return {
          allowed: false,
          skipReason: 'Skipped promotional SMS: recipient has not opted in to SMS promotions',
        };
      }
    }

    return { allowed: true };
  }

  async enqueueOrRunCampaignBatches(
    campaignId: string,
    deliveryIds: string[],
    batchSize = 100,
  ): Promise<void> {
    for (let i = 0; i < deliveryIds.length; i += batchSize) {
      const slice = deliveryIds.slice(i, i + batchSize);
      const sentToMq = await this.rabbitmq
        .enqueueWork<BroadcastDeliveryJobMessage>(BROADCAST_JOBS_QUEUE, {
          campaignId,
          deliveryIds: slice,
        })
        .catch(() => false);

      if (!sentToMq) {
        // Queue offline / test fallback: schedule async batch execution without blocking caller
        const timer = setTimeout(() => {
          void this.processDeliveryJobBatch(campaignId, slice);
        }, 15);
        timer.unref?.();
      }
    }
  }

  private async loadRecipientIdentities(
    userIds: string[],
  ): Promise<Map<string, RecipientIdentityCache>> {
    const map = new Map<string, RecipientIdentityCache>();
    if (userIds.length === 0) return map;

    const { Types } = await import('mongoose');
    const objIds = userIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (objIds.length === 0) return map;

    const docs = await this.notificationModel.db
      .collection('identity_users')
      .find(
        { _id: { $in: objIds } },
        {
          projection: {
            _id: 1,
            email: 1,
            phone: 1,
            fullName: 1,
            role: 1,
            supportDepartment: 1,
            isActive: 1,
            isSuspended: 1,
            accountStatus: 1,
          },
        },
      )
      .toArray();

    for (const u of docs) {
      map.set(String(u._id), {
        email: u.email ? String(u.email).trim() : null,
        phone: u.phone ? String(u.phone).trim() : null,
        fullName: String(u.fullName || 'Shopixo User'),
        role: String(u.role || UserRole.CUSTOMER),
        department: u.supportDepartment ? String(u.supportDepartment) : null,
      });
    }
    return map;
  }

  private async processEventRetryBatch(campaignId: string, deliveryIds: string[]): Promise<void> {
    const jobs = await this.deliveryModel
      .find({
        _id: { $in: deliveryIds },
        status: { $in: ['QUEUED', 'FAILED'] },
      })
      .lean();

    if (jobs.length === 0) return;

    const userIds = Array.from(new Set(jobs.map((j) => j.recipientUserId)));
    const notifIds = Array.from(
      new Set(
        jobs
          .map((j) => j.notificationId)
          .filter((id): id is string => typeof id === 'string' && Types.ObjectId.isValid(id)),
      ),
    );

    const [identityMap, prefsList, settings, notifDocs] = await Promise.all([
      this.loadRecipientIdentities(userIds),
      this.preferenceModel.find({ userId: { $in: userIds } }).lean(),
      this.settingModel.findOne({ key: 'DEFAULT' }).lean(),
      notifIds.length > 0
        ? this.notificationModel.find({ _id: { $in: notifIds } }).lean()
        : Promise.resolve([]),
    ]);

    const prefMap = new Map<string, NotificationPreference>();
    for (const p of prefsList) {
      prefMap.set(p.userId, p as NotificationPreference);
    }
    const notifMap = new Map(notifDocs.map((n) => [String(n._id), n]));
    const maxRetries = settings?.maxRetryAttempts ?? 3;
    const autoRetry = settings?.enableAutoRetries !== false;

    for (const job of jobs) {
      const recipient = identityMap.get(job.recipientUserId);
      if (!recipient) {
        await this.deliveryModel.updateOne(
          { _id: job._id },
          {
            $set: {
              status: 'SKIPPED',
              attemptCount: job.attemptCount + 1,
              lastAttemptAt: new Date(),
              nextRetryAt: null,
              failureReason: 'Recipient user account is no longer available',
            },
          },
        );
        continue;
      }

      const notif = job.notificationId ? notifMap.get(job.notificationId) : undefined;
      if (!notif) {
        await this.deliveryModel.updateOne(
          { _id: job._id },
          {
            $set: {
              status: 'SKIPPED',
              attemptCount: job.attemptCount + 1,
              lastAttemptAt: new Date(),
              nextRetryAt: null,
              failureReason: 'Referenced notification record not found for event retry',
            },
          },
        );
        continue;
      }

      const prefDecision = this.evaluatePreferencePermission(
        prefMap.get(job.recipientUserId) ?? null,
        String(notif.category || 'GENERAL_ANNOUNCEMENT'),
        job.channel,
      );
      if (!prefDecision.allowed) {
        await this.deliveryModel.updateOne(
          { _id: job._id },
          {
            $set: {
              status: 'SKIPPED',
              attemptCount: job.attemptCount + 1,
              lastAttemptAt: new Date(),
              nextRetryAt: null,
              failureReason: prefDecision.skipReason || 'Opted out by user preference',
            },
          },
        );
        continue;
      }

      const nextAttempts = job.attemptCount + 1;
      if ((job.channel === 'PUSH' || job.channel === 'WEB_PUSH') && this.pushDispatcher) {
        await this.deliveryModel.updateOne(
          { _id: job._id },
          { $set: { status: 'PROCESSING', lastAttemptAt: new Date() } },
        );
        const res = await this.pushDispatcher.sendToUserChannelDetailed(
          job.recipientUserId,
          job.channel as 'PUSH' | 'WEB_PUSH',
          {
            notificationId: String(notif._id),
            eventId: String(notif.eventId || campaignId),
            title: sanitizePlainText(String(notif.title || 'Shopixo Notification')),
            body: sanitizePlainText(String(notif.body || '')),
            recipientRole: recipient.role,
            data: (notif.metadata as Record<string, unknown>) || {},
          },
        );
        const shouldRetry = res.status === 'FAILED' && autoRetry && nextAttempts < maxRetries;
        const retryDelayMs = 60_000 * Math.pow(2, Math.max(0, nextAttempts - 1));
        await this.deliveryModel.updateOne(
          { _id: job._id },
          {
            $set: {
              status: res.status,
              provider: res.provider,
              providerMessageId: res.providerMessageId,
              expoTicketId: res.expoTicketId ?? job.expoTicketId ?? null,
              attemptCount: nextAttempts,
              lastAttemptAt: new Date(),
              nextRetryAt: shouldRetry ? new Date(Date.now() + retryDelayMs) : null,
              deliveredAt: job.deliveredAt ?? null,
              failureReason: res.failureReason,
            },
          },
        );
      } else {
        await this.deliveryModel.updateOne(
          { _id: job._id },
          {
            $set: {
              status: 'SKIPPED',
              attemptCount: nextAttempts,
              lastAttemptAt: new Date(),
              nextRetryAt: null,
              failureReason: `Event retry not supported for channel ${job.channel}`,
            },
          },
        );
      }
    }
  }

  private isInvalidMongoObjectId(id: string): boolean {
    if (!id || id.startsWith('event:')) return true;
    const isRealMongooseModel = Boolean(
      (this.campaignModel as unknown as { schema?: unknown })?.schema,
    );
    return isRealMongooseModel && !Types.ObjectId.isValid(id);
  }

  async processDeliveryJobBatch(campaignId: string, deliveryIds: string[]): Promise<void> {
    if (this.isInvalidMongoObjectId(campaignId)) {
      await this.processEventRetryBatch(campaignId, deliveryIds);
      return;
    }

    const campaign = await this.campaignModel.findById(campaignId).lean();
    if (!campaign || campaign.status === 'CANCELLED') {
      if (campaign?.status === 'CANCELLED') {
        await this.deliveryModel.updateMany(
          { _id: { $in: deliveryIds }, status: { $in: ['QUEUED', 'PROCESSING'] } },
          {
            $set: {
              status: 'SKIPPED',
              failureReason: 'Campaign was cancelled before dispatch',
            },
          },
        );
        await this.refreshCampaignStats(campaignId);
      }
      return;
    }

    if (campaign.status === 'QUEUED' || campaign.status === 'SCHEDULED') {
      await this.campaignModel.updateOne(
        { _id: campaignId },
        { $set: { status: 'PROCESSING', sentAt: campaign.sentAt || new Date() } },
      );
    }

    const jobs = await this.deliveryModel
      .find({
        _id: { $in: deliveryIds },
        status: { $in: ['QUEUED', 'FAILED'] },
      })
      .lean();

    if (jobs.length === 0) return;

    const userIds = Array.from(new Set(jobs.map((j) => j.recipientUserId)));
    const [identityMap, prefsList, settings] = await Promise.all([
      this.loadRecipientIdentities(userIds),
      this.preferenceModel.find({ userId: { $in: userIds } }).lean(),
      this.settingModel.findOne({ key: 'DEFAULT' }).lean(),
    ]);

    const prefMap = new Map<string, NotificationPreference>();
    for (const p of prefsList) {
      prefMap.set(p.userId, p as NotificationPreference);
    }
    const maxRetries = settings?.maxRetryAttempts ?? 3;
    const autoRetry = settings?.enableAutoRetries !== false;

    for (const job of jobs) {
      // Re-check cancellation mid-batch for responsiveness
      const freshCampaign = await this.campaignModel
        .findById(campaignId)
        .select('status')
        .lean();
      if (freshCampaign?.status === 'CANCELLED') {
        await this.deliveryModel.updateOne(
          { _id: job._id },
          {
            $set: {
              status: 'SKIPPED',
              failureReason: 'Campaign cancelled during execution',
            },
          },
        );
        continue;
      }

      const recipient = identityMap.get(job.recipientUserId);
      if (!recipient) {
        await this.deliveryModel.updateOne(
          { _id: job._id },
          {
            $set: {
              status: 'SKIPPED',
              attemptCount: job.attemptCount + 1,
              lastAttemptAt: new Date(),
              failureReason: 'Recipient user account is no longer available',
            },
          },
        );
        continue;
      }

      // Evaluate recipient channel & consent preferences independently per channel
      const prefDecision = this.evaluatePreferencePermission(
        prefMap.get(job.recipientUserId) ?? null,
        campaign.category,
        job.channel,
      );
      if (!prefDecision.allowed) {
        await this.deliveryModel.updateOne(
          { _id: job._id },
          {
            $set: {
              status: 'SKIPPED',
              attemptCount: job.attemptCount + 1,
              lastAttemptAt: new Date(),
              failureReason: prefDecision.skipReason || 'Opted out by user preference',
            },
          },
        );
        continue;
      }

      await this.deliveryModel.updateOne(
        { _id: job._id },
        { $set: { status: 'PROCESSING', lastAttemptAt: new Date() } },
      );

      const vars: Record<string, string> = {
        ...(campaign.templateVariables || {}),
        user_name: recipient.fullName,
        scheduled_date: campaign.scheduleAt ? new Date(campaign.scheduleAt).toISOString() : '',
      };

      const title = sanitizePlainText(renderTemplateString(campaign.title, vars));
      const body = sanitizePlainText(renderTemplateString(campaign.message, vars));
      const description = campaign.description
        ? sanitizePlainText(renderTemplateString(campaign.description, vars))
        : null;
      const safeActionUrl = validateActionUrl(campaign.actionUrl);

      const result = await this.executeSingleChannel(
        campaign,
        job,
        recipient,
        title,
        body,
        description,
        safeActionUrl,
      );

      const nextAttempts = job.attemptCount + 1;
      const shouldRetry =
        result.status === 'FAILED' && autoRetry && nextAttempts < maxRetries;
      const retryDelayMs = 60_000 * Math.pow(2, nextAttempts - 1);

      await this.deliveryModel.updateOne(
        { _id: job._id },
        {
          $set: {
            status: result.status,
            provider: result.provider,
            providerMessageId: result.providerMessageId,
            expoTicketId: result.expoTicketId ?? job.expoTicketId ?? null,
            attemptCount: nextAttempts,
            lastAttemptAt: new Date(),
            nextRetryAt: shouldRetry ? new Date(Date.now() + retryDelayMs) : null,
            deliveredAt: result.status === 'DELIVERED' ? new Date() : job.deliveredAt,
            notificationId: result.notificationId ?? job.notificationId,
            failureReason: result.failureReason,
          },
        },
      );
    }

    await this.refreshCampaignStats(campaignId);
  }

  private async executeSingleChannel(
    campaign: BroadcastCampaign,
    job: NotificationDeliveryRecord,
    recipient: RecipientIdentityCache,
    title: string,
    body: string,
    description: string | null,
    actionUrl: string | null,
  ): Promise<{
    status: 'PROVIDER_ACCEPTED' | 'DELIVERED' | 'FAILED' | 'SKIPPED';
    provider: string;
    providerMessageId: string | null;
    expoTicketId?: string | null;
    failureReason: string | null;
    notificationId?: string | null;
  }> {
    const campaignIdStr = String((campaign as unknown as { _id: unknown })._id);
    const meta = {
      campaignId: campaignIdStr,
      category: campaign.category,
      customCategory: campaign.customCategory,
      priority: campaign.priority,
      actionUrl,
      imageUrl: campaign.imageUrl,
      icon: campaign.icon,
    };

    if (job.channel === 'IN_APP') {
      const eventId = `campaign:${campaignIdStr}:${job.recipientUserId}`;
      const notif = await this.notificationModel.findOneAndUpdate(
        { eventId, userId: job.recipientUserId },
        {
          $setOnInsert: {
            userId: job.recipientUserId,
            recipientRole: recipient.role,
            campaignId: campaignIdStr,
            eventId,
            title,
            body,
            description,
            category: campaign.category,
            customCategory: campaign.customCategory || null,
            priority: campaign.priority,
            imageUrl: campaign.imageUrl || null,
            icon: campaign.icon || null,
            actionUrl,
            channel: 'IN_APP',
            metadata: meta,
          },
        },
        { upsert: true, new: true },
      );

      if (this.redis?.client.status === 'ready') {
        await this.redis.client
          .del(`notifications:unread:${job.recipientUserId}`)
          .catch(() => undefined);
      }
      this.realtime.emitToUser(job.recipientUserId, 'notification', notif);
      return {
        status: 'DELIVERED',
        provider: 'IN_APP_SOCKET',
        providerMessageId: String(notif._id),
        notificationId: String(notif._id),
        failureReason: null,
      };
    }

    if (job.channel === 'PUSH' || job.channel === 'WEB_PUSH') {
      if (!this.pushDispatcher) {
        return {
          status: 'FAILED',
          provider: job.channel,
          providerMessageId: null,
          failureReason: 'PushDispatcherService unavailable',
        };
      }
      const res = await this.pushDispatcher.sendToUserChannelDetailed(
        job.recipientUserId,
        job.channel as 'PUSH' | 'WEB_PUSH',
        {
          notificationId: campaignIdStr,
          eventId: `campaign:${campaignIdStr}`,
          title,
          body,
          recipientRole: recipient.role,
          data: meta,
        },
      );
      return {
        status: res.status,
        provider: res.provider,
        providerMessageId: res.providerMessageId,
        expoTicketId: res.expoTicketId,
        failureReason: res.failureReason,
      };
    }

    if (job.channel === 'EMAIL') {
      if (!recipient.email || !recipient.email.includes('@')) {
        return {
          status: 'SKIPPED',
          provider: 'NODEMAILER_SMTP',
          providerMessageId: null,
          failureReason: 'Recipient has no valid email address',
        };
      }
      if (!this.mailTransporter) {
        return {
          status: 'FAILED',
          provider: 'NODEMAILER_SMTP',
          providerMessageId: null,
          failureReason: 'SMTP email transporter not configured (set SMTP_HOST/SMTP_USER/SMTP_PASS)',
        };
      }

      const from = this.configService.get<string>(
        'SMTP_FROM',
        'Samik Shopping <no-reply@shopixo.com.np>',
      );
      const safeTitle = escapeHtml(title);
      const safeBody = escapeHtml(body).replace(/\n/g, '<br/>');
      const safeDesc = description ? `<p style="color:#475569;font-size:13px;line-height:1.6">${escapeHtml(description)}</p>` : '';
      const safeBtn = actionUrl
        ? `<p style="margin-top:20px"><a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:10px 20px;background:#0049C9;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700">Open in Shopixo</a></p>`
        : '';

      try {
        const info = await this.mailTransporter.sendMail({
          from,
          to: recipient.email,
          subject: title,
          text: `${title}\n\n${body}${description ? `\n\n${description}` : ''}${actionUrl ? `\n\nView details: ${actionUrl}` : ''}`,
          html: `
            <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:14px;background:#ffffff;color:#0f172a">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:#0049C9;text-transform:uppercase">${escapeHtml(campaign.customCategory || campaign.category)}</div>
              <h2 style="margin:8px 0 12px;font-size:20px;color:#0B235B">${safeTitle}</h2>
              <p style="margin:0 0 12px;font-size:14px;line-height:1.65;color:#1e293b">${safeBody}</p>
              ${safeDesc}
              ${safeBtn}
            </div>
          `,
        });
        return {
          status: 'PROVIDER_ACCEPTED',
          provider: 'NODEMAILER_SMTP',
          providerMessageId: info.messageId ? String(info.messageId) : null,
          failureReason: null,
        };
      } catch (err) {
        return {
          status: 'FAILED',
          provider: 'NODEMAILER_SMTP',
          providerMessageId: null,
          failureReason: `SMTP send failed: ${(err as Error).message}`,
        };
      }
    }

    if (job.channel === 'SMS') {
      if (!recipient.phone || recipient.phone.length < 7) {
        return {
          status: 'SKIPPED',
          provider: 'HTTP_SMS_GATEWAY',
          providerMessageId: null,
          failureReason: 'Recipient has no valid mobile number',
        };
      }

      const token = this.configService.get<string>('SMS_API_TOKEN', '').trim();
      const apiUrl = this.configService.get<string>(
        'SMS_API_URL',
        'https://api.sparrowsms.com/v2/sms/',
      );
      const sender = this.configService.get<string>('SMS_SENDER_IDENTITY', 'ShopixoNP');

      if (!token || token.startsWith('example_') || token.startsWith('your_')) {
        return {
          status: 'FAILED',
          provider: 'HTTP_SMS_GATEWAY',
          providerMessageId: null,
          failureReason: 'SMS provider credentials (SMS_API_TOKEN) are not configured on backend',
        };
      }

      const smsText = `${title}: ${body}`.slice(0, 320);
      try {
        const res = await axios.post<{ message_id?: string; id?: string; response_code?: number }>(
          apiUrl,
          { token, from: sender, to: recipient.phone, text: smsText },
          { timeout: 6000 },
        );
        return {
          status: 'PROVIDER_ACCEPTED',
          provider: 'HTTP_SMS_GATEWAY',
          providerMessageId: String(res.data?.message_id || res.data?.id || ''),
          failureReason: null,
        };
      } catch (err) {
        return {
          status: 'FAILED',
          provider: 'HTTP_SMS_GATEWAY',
          providerMessageId: null,
          failureReason: `SMS gateway error: ${(err as Error).message}`,
        };
      }
    }

    return {
      status: 'FAILED',
      provider: 'UNKNOWN',
      providerMessageId: null,
      failureReason: `Unsupported channel: ${job.channel}`,
    };
  }

  async refreshCampaignStats(campaignId: string): Promise<void> {
    if (this.isInvalidMongoObjectId(campaignId)) return;

    const grouped = await this.deliveryModel.aggregate<{ _id: string; count: number }>([
      { $match: { campaignId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);

    const byStatus: Record<string, number> = {};
    let totalJobs = 0;
    for (const row of grouped) {
      byStatus[row._id] = row.count;
      totalJobs += row.count;
    }

    const queuedCount = byStatus['QUEUED'] || 0;
    const processingCount = byStatus['PROCESSING'] || 0;
    const providerAcceptedCount = byStatus['PROVIDER_ACCEPTED'] || 0;
    const deliveredCount = byStatus['DELIVERED'] || 0;
    const failedCount = byStatus['FAILED'] || 0;
    const skippedCount = byStatus['SKIPPED'] || 0;
    const readCount = byStatus['READ'] || 0;
    const clickedCount = byStatus['CLICKED'] || 0;

    const current = await this.campaignModel.findById(campaignId).lean();
    if (!current || current.status === 'CANCELLED') return;

    let nextCampaignStatus = current.status;
    if (queuedCount === 0 && processingCount === 0 && totalJobs > 0) {
      const successTotal = providerAcceptedCount + deliveredCount + readCount + clickedCount;
      if (failedCount > 0 && successTotal === 0) {
        nextCampaignStatus = 'FAILED';
      } else if (failedCount > 0) {
        nextCampaignStatus = 'PARTIAL_FAILED';
      } else {
        nextCampaignStatus = 'COMPLETED';
      }
    }

    await this.campaignModel.updateOne(
      { _id: campaignId },
      {
        $set: {
          status: nextCampaignStatus,
          'stats.totalJobs': totalJobs,
          'stats.queuedCount': queuedCount,
          'stats.processingCount': processingCount,
          'stats.providerAcceptedCount': providerAcceptedCount,
          'stats.deliveredCount': deliveredCount,
          'stats.failedCount': failedCount,
          'stats.skippedCount': skippedCount,
          'stats.readCount': readCount,
          'stats.clickedCount': clickedCount,
        },
      },
    );
  }

  async retryDeliveryRecord(deliveryId: string) {
    const rec = await this.deliveryModel.findById(deliveryId).lean();
    if (!rec) return null;
    await this.deliveryModel.updateOne(
      { _id: deliveryId },
      { $set: { status: 'QUEUED', nextRetryAt: null } },
    );
    await this.processDeliveryJobBatch(rec.campaignId, [deliveryId]);
    return this.deliveryModel.findById(deliveryId).lean();
  }

  async retryFailedForCampaign(campaignId: string): Promise<{ queued: number }> {
    const failedDocs = await this.deliveryModel
      .find({ campaignId, status: 'FAILED' })
      .select('_id')
      .lean();
    if (failedDocs.length === 0) return { queued: 0 };

    const ids = failedDocs.map((d) => String(d._id));
    await this.deliveryModel.updateMany(
      { _id: { $in: ids } },
      { $set: { status: 'QUEUED', nextRetryAt: null } },
    );
    if (!this.isInvalidMongoObjectId(campaignId)) {
      await this.campaignModel.updateOne({ _id: campaignId }, { $set: { status: 'PROCESSING' } });
    }
    await this.enqueueOrRunCampaignBatches(campaignId, ids, 100);
    return { queued: ids.length };
  }

  async tickScheduledAndRetries(): Promise<void> {
    try {
      const now = new Date();
      // 1. Dispatch due scheduled campaigns
      const dueCampaigns = await this.campaignModel
        .find({ status: 'SCHEDULED', scheduleAt: { $lte: now } })
        .limit(10)
        .lean();

      for (const camp of dueCampaigns) {
        const pendingIds = await this.deliveryModel
          .find({ campaignId: String(camp._id), status: 'QUEUED' })
          .select('_id')
          .lean();
        if (pendingIds.length > 0) {
          await this.enqueueOrRunCampaignBatches(
            String(camp._id),
            pendingIds.map((d) => String(d._id)),
            100,
          );
        }
      }

      // 2. Exponential backoff retry jobs due
      const dueRetries = await this.deliveryModel
        .find({ status: 'FAILED', nextRetryAt: { $ne: null, $lte: now } })
        .limit(100)
        .lean();

      const byCampaign = new Map<string, string[]>();
      for (const job of dueRetries) {
        const list = byCampaign.get(job.campaignId) ?? [];
        list.push(String(job._id));
        byCampaign.set(job.campaignId, list);
      }
      for (const [campaignId, ids] of byCampaign.entries()) {
        await this.deliveryModel.updateMany(
          { _id: { $in: ids } },
          { $set: { status: 'QUEUED', nextRetryAt: null } },
        );
        await this.enqueueOrRunCampaignBatches(campaignId, ids, 100);
      }

      // 3. Validate Expo Push receipts (transition PROVIDER_ACCEPTED -> DELIVERED / FAILED + clean dead tokens)
      if (this.pushDispatcher) {
        const acceptedExpo = await this.deliveryModel
          .find({
            provider: /EXPO/i,
            status: 'PROVIDER_ACCEPTED',
            expoTicketId: { $ne: null },
            lastAttemptAt: { $lte: new Date(Date.now() - 5000) },
          })
          .limit(100)
          .lean();

        if (acceptedExpo.length > 0) {
          const check = await this.pushDispatcher.checkExpoPushReceipts(
            acceptedExpo.map((rec) => ({
              ticketId: rec.expoTicketId!,
              userId: rec.recipientUserId,
            })),
          );
          if (check.deliveredTickets.length > 0) {
            await this.deliveryModel.updateMany(
              { expoTicketId: { $in: check.deliveredTickets } },
              {
                $set: {
                  status: 'DELIVERED',
                  receiptStatus: 'ok',
                  receiptCheckedAt: now,
                  deliveredAt: now,
                },
              },
            );
          }
          for (const fail of check.failedTickets) {
            await this.deliveryModel.updateMany(
              { expoTicketId: fail.ticketId },
              {
                $set: {
                  status: 'FAILED',
                  receiptStatus: 'error',
                  receiptCheckedAt: now,
                  failureReason: fail.error,
                },
              },
            );
          }
          const touchedCampaignIds = Array.from(
            new Set(
              acceptedExpo
                .map((r) => r.campaignId)
                .filter((cid) => cid && !cid.startsWith('event:')),
            ),
          );
          for (const cid of touchedCampaignIds) {
            await this.refreshCampaignStats(cid).catch(() => undefined);
          }
        }
      }
    } catch (err) {
      this.logger.warn(`Notification scheduler tick warning: ${(err as Error).message}`);
    }
  }
}
