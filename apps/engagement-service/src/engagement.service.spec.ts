import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CloudinaryService } from '@app/cloudinary';
import { RequestUserContext, UserRole } from '@app/common';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { EngagementService } from './engagement.service';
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
});
