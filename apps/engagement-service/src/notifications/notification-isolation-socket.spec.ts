import axios from 'axios';
import { UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PushDispatcherService } from '../push-dispatcher.service';
import { RealtimeGateway } from '../realtime.gateway';
import { getAllowedRolesForDomainEvent } from './notification-helpers';

jest.mock('axios');

describe('Notification Role Isolation, Socket.IO Security & Expo Receipt Polling', () => {
  it('enforces strict role isolation on domain event audience mapping', () => {
    expect(getAllowedRolesForDomainEvent(DomainEventName.DELIVERY_ASSIGNMENT_REQUESTED)).toEqual([
      UserRole.DELIVERY_PARTNER,
    ]);
    const supportRoles = getAllowedRolesForDomainEvent(DomainEventName.SUPPORT_TICKET_ASSIGNED);
    expect(supportRoles).toContain(UserRole.CUSTOMER_SUPPORT);
    expect(supportRoles).not.toContain(UserRole.CUSTOMER);

    expect(getAllowedRolesForDomainEvent(DomainEventName.BLOG_ARTICLE_SUBMITTED)).toEqual([
      UserRole.BLOGGER,
      UserRole.SUPER_ADMIN,
      UserRole.MARKETING_ADMIN,
    ]);

    const adminRoles = getAllowedRolesForDomainEvent(DomainEventName.STAFF_ACCOUNT_SUSPENDED);
    expect(adminRoles).toContain(UserRole.SUPER_ADMIN);
    expect(adminRoles).not.toContain(UserRole.CUSTOMER);
    expect(adminRoles).not.toContain(UserRole.DELIVERY_PARTNER);
  });

  it('rejects suspended DB account and blocks client-initiated room join/subscribe events on RealtimeGateway', async () => {
    const findOne = jest.fn().mockResolvedValue({
      _id: '507f1f77bcf86cd799439011',
      role: UserRole.CUSTOMER,
      isActive: false,
      isSuspended: true,
      accountStatus: 'SUSPENDED',
    });
    const fakeNotificationModel = {
      db: {
        collection: jest.fn(() => ({ findOne })),
      },
    };
    const fakeJwtService = {
      verifyAsync: jest.fn().mockResolvedValue({
        sub: '507f1f77bcf86cd799439011',
        role: UserRole.CUSTOMER,
        sessionId: 'sess-1',
      }),
    };
    const fakeConfigService = {
      get: jest.fn((_k: string, d?: unknown) => d),
      getOrThrow: jest.fn(() => 'test-secret'),
    };
    const fakeRedis = {
      client: { get: jest.fn().mockResolvedValue(null) },
    };

    const gateway = new RealtimeGateway(
      fakeJwtService as any,
      fakeConfigService as any,
      fakeNotificationModel as any,
      fakeRedis as any,
    );

    const mockClient = {
      id: 'sock-1',
      handshake: { auth: { token: 'valid-jwt' }, headers: {}, query: {} },
      data: {} as Record<string, unknown>,
      emit: jest.fn(),
      join: jest.fn(),
      disconnect: jest.fn(),
    };

    await gateway.handleConnection(mockClient as any);
    expect(mockClient.disconnect).toHaveBeenCalledWith(true);
    expect(mockClient.join).not.toHaveBeenCalled();

    // Verify client join/joinRoom/subscribe messages are explicitly blocked
    const emit = jest.fn();
    const join = jest.fn();
    const attackerClient = { data: { userId: 'cust-1' }, emit, join };

    const joinRes = gateway.rejectJoin(attackerClient as any, { room: 'user:other-victim' });
    const joinRoomRes = gateway.rejectJoinRoom(attackerClient as any, { room: 'role:SUPER_ADMIN' });
    const subscribeRes = gateway.rejectSubscribe(attackerClient as any, { channel: 'partner:1' });

    expect(join).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledTimes(3);
    expect(joinRes).toEqual(expect.objectContaining({ rejected: true }));
    expect(joinRoomRes).toEqual(expect.objectContaining({ rejected: true }));
    expect(subscribeRes).toEqual(expect.objectContaining({ rejected: true }));
  });

  it('disconnects active sockets and emits session:terminated on logout or suspension', async () => {
    const gateway = new RealtimeGateway(
      { verifyAsync: jest.fn() } as any,
      { get: jest.fn(), getOrThrow: jest.fn() } as any,
    );
    const sock1 = { data: { sessionId: 's1' }, emit: jest.fn(), disconnect: jest.fn() };
    const sock2 = { data: { sessionId: 's2' }, emit: jest.fn(), disconnect: jest.fn() };
    (gateway as any).server = {
      in: jest.fn(() => ({ fetchSockets: jest.fn().mockResolvedValue([sock1, sock2]) })),
    };

    const sessionDisconnected = await gateway.disconnectSessionSockets('user-1', 's1', 'USER_LOGOUT');
    expect(sessionDisconnected).toBe(1);
    expect(sock1.emit).toHaveBeenCalledWith('session:terminated', { reason: 'USER_LOGOUT' });
    expect(sock1.disconnect).toHaveBeenCalledWith(true);
    expect(sock2.disconnect).not.toHaveBeenCalled();

    const userDisconnected = await gateway.disconnectUserSockets('user-1', 'ACCOUNT_SUSPENDED');
    expect(userDisconnected).toBe(2);
    expect(sock2.emit).toHaveBeenCalledWith('session:terminated', { reason: 'ACCOUNT_SUSPENDED' });
    expect(sock2.disconnect).toHaveBeenCalledWith(true);
  });

  it('polls Expo Push receipts and marks DeviceNotRegistered tokens as inactive/INVALID', async () => {
    const updateMany = jest.fn().mockResolvedValue({ modifiedCount: 1 });
    const pushTokenModel = { updateMany };
    const configService = { get: jest.fn((_k: string, d?: unknown) => d) };

    (axios.post as jest.Mock).mockResolvedValueOnce({
      data: {
        data: {
          'ticket-ok-1': { status: 'ok' },
          'ticket-dead-2': {
            status: 'error',
            message: 'The device is no longer registered',
            details: {
              error: 'DeviceNotRegistered',
              expoPushToken: 'ExponentPushToken[dead-token-123]',
            },
          },
        },
      },
    });

    const dispatcher = new PushDispatcherService(pushTokenModel as any, configService as any);
    const receiptResult = await dispatcher.checkExpoPushReceipts([
      { ticketId: 'ticket-ok-1' },
      { ticketId: 'ticket-dead-2' },
    ]);

    expect(receiptResult.deliveredTickets).toEqual(['ticket-ok-1']);
    expect(receiptResult.failedTickets).toEqual([
      {
        ticketId: 'ticket-dead-2',
        error: 'The device is no longer registered',
        deadToken: true,
      },
    ]);
    expect(updateMany).toHaveBeenCalledWith(
      { token: 'ExponentPushToken[dead-token-123]' },
      expect.objectContaining({
        $set: expect.objectContaining({
          isActive: false,
          tokenStatus: 'INVALID',
          deviceStatus: 'REVOKED',
        }),
      }),
    );
  });
});
