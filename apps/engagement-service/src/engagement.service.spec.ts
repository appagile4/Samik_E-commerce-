import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { CloudinaryService } from '@app/cloudinary';
import { RequestUserContext, UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { EngagementService } from './engagement.service';
import {
  buildNotificationRoleFilter,
  isNotificationAllowedForRole,
} from './notifications/notification-helpers';
import { RealtimeGateway } from './realtime.gateway';

describe('EngagementService (Support Internal Note Isolation & IDOR)', () => {
  const createEngagement = () => {
    const ticketModel = { findById: jest.fn(), countDocuments: jest.fn() };
    const reviewModel = { findById: jest.fn(), findByIdAndDelete: jest.fn(), find: jest.fn() };
    const configService = { get: jest.fn(() => '') } as unknown as ConfigService;

    const service = new EngagementService(
      {} as never,
      ticketModel as never,
      reviewModel as never,
      {} as never,
      {} as PrismaService,
      {} as RabbitmqService,
      {} as CloudinaryService,
      configService,
      { emitToUser: jest.fn() } as unknown as RealtimeGateway,
    );
    return { service, ticketModel, reviewModel };
  };

  it('strips internal agent notes from customer ticket reads and blocks cross-user IDOR', async () => {
    const { service, ticketModel } = createEngagement();
    ticketModel.findById.mockReturnValue({
      lean: jest.fn().mockResolvedValue({
        _id: 't-1',
        requesterId: 'cust-1',
        subject: 'Damaged parcel',
        messages: [{ body: 'Please help' }],
        internalNotes: [{ agentId: 'ag-1', note: 'Suspected warehouse issue' }],
      }),
    });

    const owner: RequestUserContext = {
      userId: 'cust-1',
      email: 'c1@example.np',
      role: UserRole.CUSTOMER,
      permissions: [],
    };
    const attacker: RequestUserContext = {
      userId: 'cust-2',
      email: 'c2@example.np',
      role: UserRole.CUSTOMER,
      permissions: [],
    };
    const agent: RequestUserContext = {
      userId: 'ag-1',
      email: 'ag@shopixo.com.np',
      role: UserRole.SUPPORT_AGENT,
      permissions: [],
    };

    const customerView = await service.getTicketForUser(owner, 't-1');
    expect((customerView as Record<string, unknown>).internalNotes).toBeUndefined();

    await expect(service.getTicketForUser(attacker, 't-1')).rejects.toThrow(ForbiddenException);

    const agentView = await service.getTicketForUser(agent, 't-1');
    expect((agentView as { internalNotes: unknown[] }).internalNotes).toHaveLength(1);
  });

  it('allows only review author or admin to delete product reviews (blocks vendor and other customers)', async () => {
    const { service, reviewModel } = createEngagement();
    reviewModel.findById.mockResolvedValue({
      _id: 'rev-1',
      productId: 'prod-1',
      vendorId: 'vend-1',
      customerId: 'cust-owner',
    });
    reviewModel.findByIdAndDelete.mockResolvedValue({ _id: 'rev-1' });
    reviewModel.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue([]),
      }),
    });

    const otherCustomer: RequestUserContext = {
      userId: 'cust-other',
      email: 'other@example.np',
      role: UserRole.CUSTOMER,
      permissions: [],
    };
    const seller: RequestUserContext = {
      userId: 'vend-owner',
      email: 'seller@example.np',
      role: UserRole.VENDOR,
      vendorId: 'vend-1',
      permissions: [],
    };
    const author: RequestUserContext = {
      userId: 'cust-owner',
      email: 'owner@example.np',
      role: UserRole.CUSTOMER,
      permissions: [],
    };
    const superAdmin: RequestUserContext = {
      userId: 'admin-1',
      email: 'admin@shopixo.com.np',
      role: UserRole.SUPER_ADMIN,
      permissions: [],
    };

    await expect(service.deleteReview(otherCustomer, 'rev-1')).rejects.toThrow(ForbiddenException);
    await expect(service.deleteReview(seller, 'rev-1')).rejects.toThrow(ForbiddenException);
    await expect(service.deleteReview(author, 'rev-1')).resolves.toMatchObject({
      deleted: true,
      reviewId: 'rev-1',
    });
    await expect(service.deleteReview(superAdmin, 'rev-1')).resolves.toMatchObject({
      deleted: true,
      reviewId: 'rev-1',
    });
  });

  it('strictly isolates delivery-partner notifications from customers and vice versa', async () => {
    const customerId = String(new Types.ObjectId());
    const partnerUserId = String(new Types.ObjectId());
    const sellerUserId = String(new Types.ObjectId());
    const partnerId = String(new Types.ObjectId());
    const vendorId = String(new Types.ObjectId());
    const createdNotifs: Array<Record<string, unknown>> = [];

    const notificationModel = {
      db: {
        collection: jest.fn().mockImplementation((name: string) => {
          if (name === 'logistics_delivery_partners') {
            return {
              findOne: jest.fn().mockResolvedValue({ _id: new Types.ObjectId(partnerId), userId: partnerUserId }),
            };
          }
          if (name === 'vendors') {
            return {
              findOne: jest.fn().mockResolvedValue({ _id: new Types.ObjectId(vendorId), ownerUserId: sellerUserId }),
            };
          }
          if (name === 'identity_users') {
            return {
              find: jest.fn().mockReturnValue({
                toArray: jest.fn().mockResolvedValue([
                  { _id: new Types.ObjectId(customerId), role: UserRole.CUSTOMER },
                  { _id: new Types.ObjectId(partnerUserId), role: UserRole.DELIVERY_PARTNER },
                  { _id: new Types.ObjectId(sellerUserId), role: UserRole.VENDOR },
                ]),
              }),
            };
          }
          return { findOne: jest.fn().mockResolvedValue(null) };
        }),
      },
      exists: jest.fn().mockResolvedValue(false),
      findOneAndUpdate: jest.fn().mockImplementation((_filter, update) => {
        const doc = { _id: String(new Types.ObjectId()), ...update.$setOnInsert };
        createdNotifs.push(doc);
        return Promise.resolve(doc);
      }),
    };

    const prismaMock = {
      order: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'ord-1',
          customerId,
          suborders: [{ vendorId }],
        }),
      },
    } as unknown as PrismaService;

    const emitToUser = jest.fn();
    const service = new EngagementService(
      notificationModel as never,
      { countDocuments: jest.fn() } as never,
      { countDocuments: jest.fn() } as never,
      { countDocuments: jest.fn() } as never,
      prismaMock,
      { subscribe: jest.fn(), publish: jest.fn() } as unknown as RabbitmqService,
      {} as CloudinaryService,
      { get: jest.fn(() => '') } as unknown as ConfigService,
      { emitToUser, emitToPartner: jest.fn(), emitToDeliveryOpsAdmins: jest.fn() } as unknown as RealtimeGateway,
    );

    // 1. Delivery offer must ONLY notify the delivery partner, NOT customer or seller
    await service.processNotificationEvent('evt-offer-1', DomainEventName.DELIVERY_ASSIGNMENT_REQUESTED, {
      deliveryId: 'del-1',
      orderId: 'ord-1',
      suborderId: 'sub-1',
      offeredPartnerId: partnerId,
      userId: partnerUserId,
    });

    expect(createdNotifs).toHaveLength(1);
    expect(createdNotifs[0]).toMatchObject({
      userId: partnerUserId,
      recipientRole: UserRole.DELIVERY_PARTNER,
      title: 'New Delivery Offer Near You',
    });

    // 2. Customer Out-for-Delivery alert must ONLY notify customer, NOT partner or seller
    createdNotifs.length = 0;
    await service.processNotificationEvent('evt-ofd-1', DomainEventName.ORDER_OUT_FOR_DELIVERY, {
      orderId: 'ord-1',
      suborderId: 'sub-1',
      vendorId,
      deliveryPartnerId: partnerId,
      partnerId,
      userId: partnerUserId,
      deliveryOtp: '482913',
    });

    expect(createdNotifs).toHaveLength(1);
    expect(createdNotifs[0].body).toContain('482913');
    expect(JSON.stringify(createdNotifs[0].metadata ?? {})).not.toContain('482913');
    expect(createdNotifs[0]).toMatchObject({
      userId: customerId,
      recipientRole: UserRole.CUSTOMER,
      title: 'Out for Delivery',
    });

    // 3. Read-time guards block legacy leaked delivery notifications from customer reads
    expect(
      isNotificationAllowedForRole(
        {
          recipientRole: null,
          metadata: { eventName: DomainEventName.DELIVERY_ASSIGNMENT_REQUESTED },
        },
        UserRole.CUSTOMER,
      ),
    ).toBe(false);
    expect(
      isNotificationAllowedForRole(
        {
          recipientRole: UserRole.DELIVERY_PARTNER,
          metadata: {},
        },
        UserRole.CUSTOMER,
      ),
    ).toBe(false);
    // 4. Product rejection sends notification with product name and exact reason ONLY to product owner seller
    createdNotifs.length = 0;
    emitToUser.mockClear();
    await service.processNotificationEvent('evt-prod-rej-1', DomainEventName.PRODUCT_REJECTED, {
      productId: 'prod-xyz',
      productName: 'Himalayan Coffee 500g',
      sku: 'COF-500',
      vendorId,
      status: 'REJECTED',
      reason: 'Blurred packaging photo and missing expiry date.',
    });

    expect(createdNotifs).toHaveLength(1);
    expect(createdNotifs[0]).toMatchObject({
      userId: sellerUserId,
      recipientRole: UserRole.VENDOR,
      relatedEntityType: 'PRODUCT',
      relatedEntityId: 'prod-xyz',
      targetApp: 'SELLER_PANEL',
      deepLink: '/seller/products/edit/prod-xyz',
      title: 'Product Rejected: Himalayan Coffee 500g',
    });
    expect(String(createdNotifs[0].body)).toContain('Blurred packaging photo and missing expiry date.');
    expect(String(createdNotifs[0].body)).toContain('Himalayan Coffee 500g');
    expect(String(createdNotifs[0].description)).toContain(
      'Blurred packaging photo and missing expiry date.',
    );
    expect(emitToUser).toHaveBeenCalledWith(
      sellerUserId,
      'notification',
      expect.objectContaining({
        userId: sellerUserId,
        title: 'Product Rejected: Himalayan Coffee 500g',
      }),
    );
  });
});
