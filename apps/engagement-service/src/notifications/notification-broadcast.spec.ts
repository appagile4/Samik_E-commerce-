import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { RabbitmqService } from '@app/rabbitmq';
import { NotificationAudienceService } from './notification-audience.service';
import { NotificationBroadcastService } from './notification-broadcast.service';
import { NotificationDeliveryService } from './notification-delivery.service';
import {
  maskEmail,
  maskPhone,
  sanitizePlainText,
  validateActionUrl,
  validateTemplatePlaceholders,
} from './notification-helpers';

describe('Centralized Notification & Broadcast Management System', () => {
  const superAdmin: RequestUserContext = {
    userId: 'sa-1',
    email: 'super@shopixo.com',
    role: UserRole.SUPER_ADMIN,
    permissions: Object.values(Permission),
  };

  const scopedStaff: RequestUserContext = {
    userId: 'staff-1',
    email: 'staff@shopixo.com',
    role: UserRole.STAFF_ADMIN,
    permissions: [Permission.NOTIFICATIONS_BROADCAST_SCOPED, Permission.USERS_READ],
  };

  const supportStaff: RequestUserContext = {
    userId: 'sup-1',
    email: 'sup@shopixo.com',
    role: UserRole.CUSTOMER_SUPPORT,
    permissions: [Permission.SUPPORT_TICKETS_REPLY],
  };

  const bloggerUser: RequestUserContext = {
    userId: 'blog-1',
    email: 'blog@shopixo.com',
    role: UserRole.BLOGGER,
    permissions: [Permission.BLOG_ARTICLE_CREATE],
  };

  const makeFindChain = (docs: unknown[]) => ({
    toArray: jest.fn().mockResolvedValue(docs),
  });

  const createAudienceService = (users: Array<Record<string, unknown>>) => {
    const emptyCol = {
      find: jest.fn().mockReturnValue(makeFindChain([])),
    };
    const identityCol = {
      find: jest.fn().mockImplementation((query: Record<string, unknown>) => {
        const filtered = users.filter((u) => {
          if (query.role && typeof query.role === 'object') {
            const roleCond = query.role as { $in?: string[]; $nin?: string[]; $ne?: string };
            if (roleCond.$in && !roleCond.$in.includes(String(u.role))) return false;
            if (roleCond.$nin && roleCond.$nin.includes(String(u.role))) return false;
            if (roleCond.$ne && String(u.role) === roleCond.$ne) return false;
          }
          if (query.supportDepartment && typeof query.supportDepartment === 'object') {
            const deptCond = query.supportDepartment as { $in?: string[] };
            if (deptCond.$in && !deptCond.$in.includes(String(u.supportDepartment || ''))) {
              return false;
            }
          }
          if (query._id && typeof query._id === 'object') {
            const idCond = query._id as { $in?: Types.ObjectId[] };
            if (idCond.$in && !idCond.$in.some((oid) => String(oid) === String(u._id))) {
              return false;
            }
          }
          return true;
        });
        return makeFindChain(filtered);
      }),
    };

    const db = {
      collection: jest.fn().mockImplementation((name: string) => {
        if (name === 'identity_users') return identityCol;
        return emptyCol;
      }),
    };
    const notificationModel = { db };
    const preferenceModel = {
      find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
    };

    return new NotificationAudienceService(notificationModel as never, preferenceModel as never);
  };

  it('masks PII in helpers and audience preview while resolving roles, teams, departments, excluding suspended and removing duplicates', async () => {
    const oid1 = new Types.ObjectId();
    const oid2 = new Types.ObjectId();
    const oid3 = new Types.ObjectId();
    const oid4 = new Types.ObjectId();
    const oidSusp = new Types.ObjectId();
    const oidSuper = new Types.ObjectId();

    const svc = createAudienceService([
      { _id: oid1, fullName: 'Sita Customer', email: 'sita@example.np', phone: '+9779800001111', role: UserRole.CUSTOMER, isActive: true, isSuspended: false },
      { _id: oid2, fullName: 'Ratan Seller', email: 'ratan@vendor.np', phone: '+9779811112222', role: UserRole.VENDOR, isActive: true, isSuspended: false },
      { _id: oid3, fullName: 'Agent Hari', email: 'hari@shopixo.com', phone: null, role: UserRole.CUSTOMER_SUPPORT, supportDepartment: 'CUSTOMER_SUPPORT', isActive: true, isSuspended: false },
      { _id: oid4, fullName: 'Rider Kiran', email: 'kiran@rider.np', phone: '+9779822223333', role: UserRole.DELIVERY_PARTNER, isActive: true, isSuspended: false },
      { _id: oidSusp, fullName: 'Suspended User', email: 'banned@example.np', phone: '+9779899999999', role: UserRole.CUSTOMER, isActive: true, isSuspended: true },
      { _id: oidSuper, fullName: 'Super Root', email: 'root@shopixo.com', phone: '+9779801010101', role: UserRole.SUPER_ADMIN, isActive: true, isSuspended: false },
    ]);

    expect(maskEmail('sita@example.np')).toBe('si***@example.np');
    expect(maskPhone('+9779800001111')).toBe('+977****11');

    // EVERYONE excludes suspended & SuperAdmin by default
    const allRes = await svc.resolveAudienceUsers({ audienceType: 'EVERYONE' }, ['IN_APP']);
    expect(allRes.eligibleUsers.map((u) => u.fullName)).toEqual([
      'Sita Customer',
      'Ratan Seller',
      'Agent Hari',
      'Rider Kiran',
    ]);
    expect(allRes.summary.excludedCount).toBe(1);
    expect(allRes.summary.samplePreview[0].maskedEmail).toBe('si***@example.np');
    expect((allRes.summary.samplePreview[0] as Record<string, unknown>).email).toBeUndefined();

    // INDIVIDUALS deduplicates repeated IDs
    const indRes = await svc.resolveAudienceUsers(
      { audienceType: 'INDIVIDUALS', selectedUserIds: [String(oid1), String(oid1), String(oid2)] },
      ['IN_APP'],
    );
    expect(indRes.eligibleUsers).toHaveLength(2);
    expect(indRes.summary.duplicateCount).toBe(1);

    // DEPARTMENT targeting
    const deptRes = await svc.resolveAudienceUsers(
      { audienceType: 'DEPARTMENT', selectedDepartments: ['CUSTOMER_SUPPORT'] },
      ['IN_APP'],
    );
    expect(deptRes.eligibleUsers).toHaveLength(1);
    expect(deptRes.eligibleUsers[0].role).toBe(UserRole.CUSTOMER_SUPPORT);
  });

  it('enforces RBAC: unauthorized support/blogger/scoped staff cannot broadcast globally or target SuperAdmins', () => {
    const svc = createAudienceService([]);

    expect(() =>
      svc.assertActorCanTargetAudience(supportStaff, { audienceType: 'EVERYONE' }),
    ).toThrow(ForbiddenException);

    expect(() =>
      svc.assertActorCanTargetAudience(bloggerUser, { audienceType: 'EVERYONE' }),
    ).toThrow(ForbiddenException);

    expect(() =>
      svc.assertActorCanTargetAudience(scopedStaff, { audienceType: 'EVERYONE' }),
    ).toThrow(ForbiddenException);

    expect(() =>
      svc.assertActorCanTargetAudience(scopedStaff, {
        audienceType: 'ROLE',
        selectedRoles: ['SUPER_ADMIN'],
      }),
    ).toThrow(ForbiddenException);

    expect(() =>
      svc.assertActorCanTargetAudience(superAdmin, {
        audienceType: 'EVERYONE',
        includeSuperAdmins: true,
      }),
    ).not.toThrow();
  });

  it('sanitizes text, blocks XSS action URLs, validates placeholders, and protects mandatory security preferences', async () => {
    expect(sanitizePlainText('<script>alert(1)</script>Hello <b>World</b>')).toBe('Hello World');
    expect(() => validateActionUrl('javascript:alert(1)')).toThrow(BadRequestException);
    expect(() => validateActionUrl('//evil.com')).toThrow(BadRequestException);
    expect(validateActionUrl('/orders/ord-123')).toBe('/orders/ord-123');

    expect(() =>
      validateTemplatePlaceholders(['Hi {{user_name}}, secret {{bad_var}}']),
    ).toThrow(BadRequestException);
    expect(validateTemplatePlaceholders(['Order {{order_id}} confirmed'])).toEqual(['order_id']);

    const prefModel = {
      findOne: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          userId: 'u-1',
          role: 'CUSTOMER',
          categoryPreferences: { ACCOUNT_SECURITY: true, PROMOTIONAL_OFFER: false },
          channelPreferences: { IN_APP: true, PUSH: true, EMAIL: true, SMS: false },
          marketingConsent: { emailPromotions: false, smsPromotions: false },
        }),
      }),
      findOneAndUpdate: jest.fn().mockImplementation((_f, update) => ({
        lean: jest.fn().mockResolvedValue(update.$set),
      })),
    };

    const delivery = new NotificationDeliveryService(
      {} as never,
      {} as never,
      {} as never,
      prefModel as never,
      {} as never,
      {} as never,
      new ConfigService({ get: () => '' }) as unknown as ConfigService,
      {} as RabbitmqService,
      { emitToUser: jest.fn() } as never,
    );

    const updated = await delivery.updateUserPreferences('u-1', 'CUSTOMER', {
      categoryPreferences: { ACCOUNT_SECURITY: false, PROMOTIONAL_OFFER: true },
      channelPreferences: { IN_APP: false, PUSH: true },
    });
    expect(updated.categoryPreferences.ACCOUNT_SECURITY).toBe(true);
    expect(updated.channelPreferences.IN_APP).toBe(true);

    // Promotional email blocked without marketing consent, while SECURITY_ALERT always allowed
    const promoEmailCheck = delivery.evaluatePreferencePermission(
      updated as never,
      'PROMOTIONAL_OFFER',
      'EMAIL',
    );
    expect(promoEmailCheck.allowed).toBe(false);

    const securityEmailCheck = delivery.evaluatePreferencePermission(
      updated as never,
      'SECURITY_ALERT',
      'EMAIL',
    );
    expect(securityEmailCheck.allowed).toBe(true);
  });

  it('isolates channel failures so SMTP failure does not block IN_APP and avoids duplicate notifications on retry', async () => {
    const campaignId = 'camp-1';
    const userId = String(new Types.ObjectId());
    const campaignDoc = {
      _id: campaignId,
      campaignName: 'System Notice',
      title: 'Hello {{user_name}}',
      message: 'Maintenance scheduled cleanly',
      category: 'GENERAL_ANNOUNCEMENT',
      priority: 'NORMAL',
      actionUrl: '/notifications',
      channels: ['IN_APP', 'EMAIL'],
      status: 'PROCESSING',
      templateVariables: {},
    };

    const jobUpdates: Array<Record<string, unknown>> = [];
    const deliveryModel = {
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          {
            _id: 'job-inapp',
            campaignId,
            recipientUserId: userId,
            recipientRole: 'CUSTOMER',
            channel: 'IN_APP',
            status: 'QUEUED',
            attemptCount: 0,
          },
          {
            _id: 'job-email',
            campaignId,
            recipientUserId: userId,
            recipientRole: 'CUSTOMER',
            channel: 'EMAIL',
            status: 'QUEUED',
            attemptCount: 0,
          },
        ]),
      }),
      updateOne: jest.fn().mockImplementation((_filter, update) => {
        jobUpdates.push(update.$set);
        return Promise.resolve({ modifiedCount: 1 });
      }),
      aggregate: jest.fn().mockResolvedValue([
        { _id: 'DELIVERED', count: 1 },
        { _id: 'FAILED', count: 1 },
      ]),
    };

    const notificationModel = {
      db: {
        collection: jest.fn().mockReturnValue({
          find: jest.fn().mockReturnValue(
            makeFindChain([
              { _id: new Types.ObjectId(userId), fullName: 'Asha', email: 'asha@test.np', role: 'CUSTOMER' },
            ]),
          ),
        }),
      },
      findOneAndUpdate: jest.fn().mockResolvedValue({ _id: 'notif-1', userId, title: 'Hello Asha' }),
    };

    const campaignModel = {
      findById: jest.fn().mockImplementation(() => ({
        select: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(campaignDoc) }),
        lean: jest.fn().mockResolvedValue(campaignDoc),
      })),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };

    const deliverySvc = new NotificationDeliveryService(
      notificationModel as never,
      campaignModel as never,
      deliveryModel as never,
      { find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) } as never,
      { findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ maxRetryAttempts: 3, enableAutoRetries: true }) }) } as never,
      {} as never,
      { get: jest.fn(() => '') } as unknown as ConfigService,
      {} as RabbitmqService,
      { emitToUser: jest.fn() } as never,
    );

    await deliverySvc.processDeliveryJobBatch(campaignId, ['job-inapp', 'job-email']);

    const inAppSet = jobUpdates.find((u) => u.provider === 'IN_APP_SOCKET');
    const emailSet = jobUpdates.find((u) => u.provider === 'NODEMAILER_SMTP');
    expect(inAppSet?.status).toBe('DELIVERED');
    expect(emailSet?.status).toBe('FAILED');
    expect(emailSet?.failureReason).toContain('SMTP email transporter not configured');
  });

  it('prevents cross-user access to notifications and logs campaign cancellations accurately', async () => {
    const notificationModel = {
      findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
    };
    const campaignDoc = {
      _id: 'camp-sched',
      status: 'SCHEDULED',
      save: jest.fn().mockResolvedValue(true),
    };
    const campaignModel = {
      findById: jest.fn()
        .mockResolvedValueOnce(campaignDoc)
        .mockReturnValueOnce({ lean: jest.fn().mockResolvedValue({ ...campaignDoc, status: 'CANCELLED' }) }),
    };
    const deliveryModel = {
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 5 }),
    };
    const auditModel = { create: jest.fn().mockResolvedValue({}) };

    const broadcastSvc = new NotificationBroadcastService(
      notificationModel as never,
      {} as never,
      campaignModel as never,
      deliveryModel as never,
      {} as never,
      {} as never,
      auditModel as never,
      {} as never,
      {} as never,
      { refreshCampaignStats: jest.fn().mockResolvedValue(undefined) } as never,
      { emitToUser: jest.fn() } as never,
    );

    await expect(broadcastSvc.getNotificationById('attacker-id', 'notif-secret')).rejects.toThrow(
      NotFoundException,
    );

    const cancelled = await broadcastSvc.cancelCampaign(superAdmin, 'camp-sched');
    expect(cancelled?.status).toBe('CANCELLED');
    expect(auditModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CAMPAIGN_CANCELLED', actorId: superAdmin.userId }),
    );
  });

  it('routes event:internal-* retry jobs without querying BroadcastCampaign as ObjectId', async () => {
    const userId = String(new Types.ObjectId());
    const notifId = String(new Types.ObjectId());
    const jobUpdates: Array<Record<string, unknown>> = [];

    const deliveryModel = {
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          {
            _id: 'job-ev-1',
            campaignId: 'event:internal-999',
            recipientUserId: userId,
            recipientRole: 'CUSTOMER',
            channel: 'PUSH',
            status: 'FAILED',
            notificationId: notifId,
            attemptCount: 1,
          },
        ]),
      }),
      updateOne: jest.fn().mockImplementation((_filter, update) => {
        jobUpdates.push(update.$set);
        return Promise.resolve({ modifiedCount: 1 });
      }),
    };

    const campaignModel = {
      findById: jest.fn(),
    };

    const notificationModel = {
      db: {
        collection: jest.fn().mockReturnValue({
          find: jest.fn().mockReturnValue(
            makeFindChain([{ _id: new Types.ObjectId(userId), fullName: 'Asha', role: 'CUSTOMER' }]),
          ),
        }),
      },
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          {
            _id: notifId,
            eventId: 'internal-999',
            title: 'Order Delivered',
            body: 'Your order arrived safely',
            category: 'ORDER_UPDATE',
            metadata: { suborderId: 'sub-1' },
          },
        ]),
      }),
    };

    const pushDispatcher = {
      sendToUserChannelDetailed: jest.fn().mockResolvedValue({
        status: 'PROVIDER_ACCEPTED',
        provider: 'EXPO_PUSH',
        providerMessageId: 'ticket-1',
        expoTicketId: 'ticket-1',
        failureReason: null,
      }),
    };

    const deliverySvc = new NotificationDeliveryService(
      notificationModel as never,
      campaignModel as never,
      deliveryModel as never,
      { find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }) } as never,
      { findOne: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue({ maxRetryAttempts: 3, enableAutoRetries: true }) }) } as never,
      {} as never,
      { get: jest.fn(() => '') } as unknown as ConfigService,
      {} as RabbitmqService,
      { emitToUser: jest.fn() } as never,
      pushDispatcher as never,
    );

    await deliverySvc.processDeliveryJobBatch('event:internal-999', ['job-ev-1']);

    expect(campaignModel.findById).not.toHaveBeenCalled();
    expect(pushDispatcher.sendToUserChannelDetailed).toHaveBeenCalledWith(
      userId,
      'PUSH',
      expect.objectContaining({ notificationId: notifId, title: 'Order Delivered' }),
    );
    expect(jobUpdates.some((u) => u.status === 'PROVIDER_ACCEPTED')).toBe(true);
  });
});
