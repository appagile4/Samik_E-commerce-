import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { Types } from 'mongoose';
import { DomainEventName } from '@app/event-contracts';
import { PushDispatcherService } from './push-dispatcher.service';
import { EngagementService } from './engagement.service';
import { NotificationBroadcastService } from './notifications/notification-broadcast.service';

const mockSendEachForMulticast = jest.fn();

jest.mock('fs', () => ({
  __esModule: true,
  ...jest.requireActual('fs'),
  existsSync: jest.fn(() => true),
  readFileSync: jest.fn(() =>
    JSON.stringify({
      project_id: 'shopixo-dd5c8',
      client_email: 'firebase-adminsdk@shopixo-dd5c8.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n',
    }),
  ),
}));

jest.mock('firebase-admin/app', () => ({
  getApps: jest.fn(() => []),
  initializeApp: jest.fn(() => ({ name: 'shopixo-fcm' })),
  cert: jest.fn((v) => v),
}));

jest.mock('firebase-admin/messaging', () => ({
  getMessaging: jest.fn(() => ({
    sendEachForMulticast: mockSendEachForMulticast,
  })),
}));

describe('Web Push Notification & FCM Device Lifecycle', () => {
  beforeEach(() => {
    mockSendEachForMulticast.mockReset();
  });

  const makeConfig = (overrides: Record<string, unknown> = {}) =>
    new ConfigService({
      FIREBASE_SERVICE_ACCOUNT_PATH: 'secrets/firebase-service-account.json',
      FIREBASE_PROJECT_ID: 'shopixo-dd5c8',
      FIREBASE_WEB_VAPID_KEY: 'test_fcm_vapid_public_key',
      PUBLIC_APP_URL: 'https://shopixo.com.np',
      ...overrides,
    });

  it('dispatches Web Push through FCM with sanitized actionUrl and isolates web vs mobile channels', async () => {
    const webTokenId = new Types.ObjectId();
    const mobileTokenId = new Types.ObjectId();
    const findMock = jest.fn().mockImplementation((query: Record<string, unknown>) => ({
      lean: jest.fn().mockResolvedValue(
        JSON.stringify(query).includes('android')
          ? [{ _id: mobileTokenId, userId: 'u-1', token: 'mob-fcm-1', tokenType: 'FCM', platform: 'android' }]
          : [{ _id: webTokenId, userId: 'u-1', token: 'web-fcm-1', tokenType: 'FCM', platform: 'web' }],
      ),
    }));
    const updateManyMock = jest.fn().mockResolvedValue({ modifiedCount: 1 });
    const updateOneMock = jest.fn().mockResolvedValue({ modifiedCount: 1 });

    mockSendEachForMulticast.mockResolvedValue({
      successCount: 1,
      failureCount: 0,
      responses: [{ success: true, messageId: 'fcm-msg-1' }],
    });

    const dispatcher = new PushDispatcherService(
      { find: findMock, updateMany: updateManyMock, updateOne: updateOneMock } as never,
      makeConfig(),
    );
    dispatcher.onModuleInit();

    const webRes = await dispatcher.sendToUserChannelDetailed('u-1', 'WEB_PUSH', {
      notificationId: 'n-1',
      eventId: 'evt-1',
      title: 'Order Delivered',
      body: 'Package arrived',
      data: { actionUrl: 'https://evil.com/phish' },
    });

    expect(webRes.status).toBe('PROVIDER_ACCEPTED');
    expect(webRes.provider).toBe('FCM_WEB');
    expect(webRes.providerMessageId).toBe('fcm-msg-1');
    expect(mockSendEachForMulticast).toHaveBeenCalledTimes(1);
    const sentPayload = mockSendEachForMulticast.mock.calls[0][0];
    expect(sentPayload.tokens).toEqual(['web-fcm-1']);
    expect(sentPayload.data.actionUrl).toBe('/notifications');
    expect(sentPayload.webpush.fcmOptions.link).toBe('https://shopixo.com.np/notifications');
    expect(updateManyMock).toHaveBeenCalledWith(
      { _id: { $in: [String(webTokenId)] } },
      expect.objectContaining({
        $set: expect.objectContaining({ lastDeliveryStatus: 'PROVIDER_ACCEPTED' }),
      }),
    );
  });

  it('automatically deactivates invalid or unregistered FCM web tokens', async () => {
    const deadId = new Types.ObjectId();
    const findMock = jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue([
        { _id: deadId, userId: 'u-2', token: 'stale-web-fcm', tokenType: 'FCM', platform: 'web' },
      ]),
    });
    const updateManyMock = jest.fn().mockResolvedValue({ modifiedCount: 1 });
    const updateOneMock = jest.fn().mockResolvedValue({ modifiedCount: 1 });

    mockSendEachForMulticast.mockResolvedValue({
      successCount: 0,
      failureCount: 1,
      responses: [
        {
          success: false,
          error: {
            code: 'messaging/registration-token-not-registered',
            message: 'Requested entity was not found.',
          },
        },
      ],
    });

    const dispatcher = new PushDispatcherService(
      { find: findMock, updateMany: updateManyMock, updateOne: updateOneMock } as never,
      makeConfig(),
    );
    dispatcher.onModuleInit();

    const res = await dispatcher.sendToUserChannelDetailed('u-2', 'WEB_PUSH', {
      notificationId: 'n-dead',
      eventId: 'evt-dead',
      title: 'Test',
      body: 'Body',
    });

    expect(res.status).toBe('FAILED');
    expect(res.deactivated).toBe(1);
    expect(updateManyMock).toHaveBeenCalledWith(
      { _id: { $in: [String(deadId)] } },
      expect.objectContaining({
        $set: expect.objectContaining({
          isActive: false,
          tokenStatus: 'INVALID',
          lastDeliveryStatus: 'INVALID_TOKEN',
          deactivationReason: 'messaging/registration-token-not-registered',
        }),
      }),
    );
  });

  it('registers browser FCM tokens with device metadata, rate-limits bursts, masks tokens in listing, and deactivates on logout', async () => {
    const pushTokenModel = {
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      findOneAndUpdate: jest.fn().mockResolvedValue({
        _id: 'tok-rec-1',
        tokenType: 'FCM',
        platform: 'web',
        browserName: 'Chrome 134',
        osName: 'Windows',
        deviceName: 'Desktop Browser',
      }),
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({
            lean: jest.fn().mockResolvedValue([
              {
                _id: 'tok-rec-1',
                userId: 'u-3',
                deviceId: 'web-browser-1',
                platform: 'web',
                tokenType: 'FCM',
                token: '1234567890abcdef_secret_token_end9999',
                browserName: 'Chrome 134',
                osName: 'Windows',
                deviceName: 'Desktop Browser',
                isActive: true,
                tokenStatus: 'ACTIVE',
                lastSeenAt: new Date(),
              },
            ]),
          }),
        }),
      }),
    };
    const redisMock = {
      client: {
        status: 'ready',
        incr: jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(26),
        expire: jest.fn().mockResolvedValue(1),
        del: jest.fn().mockResolvedValue(1),
      },
    };

    const eng = new EngagementService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      new ConfigService({ get: () => '' }),
      { emitToUser: jest.fn() } as never,
      undefined,
      pushTokenModel as never,
      undefined,
      redisMock as never,
    );

    const registered = await eng.registerDevicePushToken('u-3', {
      token: 'fcm-web-token-abc1234567890',
      platform: 'web',
      deviceId: 'web-browser-1',
      browserName: 'Chrome 134',
      osName: 'Windows',
      deviceName: 'Desktop Browser',
    });
    expect(registered.tokenType).toBe('FCM');
    expect(registered.platform).toBe('web');

    await expect(
      eng.registerDevicePushToken('u-3', {
        token: 'fcm-web-token-abc1234567890',
        platform: 'web',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });

    await eng.processNotificationEvent('evt-logout', DomainEventName.USER_LOGGED_OUT, {
      userId: 'u-3',
      allSessions: true,
    });
    expect(pushTokenModel.updateMany).toHaveBeenCalledWith(
      { userId: 'u-3', isActive: true },
      expect.objectContaining({
        $set: expect.objectContaining({
          isActive: false,
          tokenStatus: 'LOGGED_OUT',
          deactivationReason: 'LOGOUT_ALL_SESSIONS',
        }),
      }),
    );

    const broadcast = new NotificationBroadcastService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      pushTokenModel as never,
      {} as never,
      {} as never,
      {} as never,
      redisMock as never,
    );
    const devices = await broadcast.listUserDevices('u-3');
    expect(devices).toHaveLength(1);
    expect(devices[0].tokenPreview).toBe('12345678..._end9999');
    expect((devices[0] as Record<string, unknown>).token).toBeUndefined();
  });

  it('respects user WEB_PUSH vs PUSH channel preferences during real-time domain events', async () => {
    const pushDispatcher = { sendToUser: jest.fn().mockResolvedValue({ attempted: 1, delivered: 1, deactivated: 0, channels: ['PUSH'] }) };
    const notifModel = {
      exists: jest.fn().mockResolvedValue(false),
      findOneAndUpdate: jest.fn().mockResolvedValue({ _id: 'notif-1', title: 'Paid', body: 'Done' }),
    };
    const prefModel = {
      findOne: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          categoryPreferences: { ORDER_UPDATE: true },
          channelPreferences: { IN_APP: true, PUSH: true, WEB_PUSH: false },
        }),
      }),
    };

    const eng = new EngagementService(
      notifModel as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      new ConfigService({ get: () => '' }),
      { emitToUser: jest.fn() } as never,
      undefined,
      undefined,
      pushDispatcher as never,
      undefined,
      prefModel as never,
    );

    await eng.processNotificationEvent('evt-order-paid-1', DomainEventName.ORDER_PAID, {
      userId: 'u-4',
      orderNumber: 'SHP-100',
    });

    expect(pushDispatcher.sendToUser).toHaveBeenCalledWith(
      'u-4',
      expect.objectContaining({ eventId: 'evt-order-paid-1' }),
      ['PUSH'],
    );
  });

  it('dispatches Expo Push to both Android and iOS tokens and skips duplicate FCM/APNs for covered devices', async () => {
    const expoAndId = new Types.ObjectId();
    const expoIosId = new Types.ObjectId();
    const dupFcmAndId = new Types.ObjectId();

    const postSpy = jest.spyOn(axios, 'post').mockResolvedValueOnce({
      data: {
        data: [
          { status: 'ok', id: 'expo-receipt-and' },
          { status: 'ok', id: 'expo-receipt-ios' },
        ],
      },
    } as never);

    const findMock = jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue([
        {
          _id: expoAndId,
          userId: 'u-expo',
          token: 'ExponentPushToken[android-123]',
          tokenType: 'EXPO',
          platform: 'android',
          deviceId: 'dev-and-1',
        },
        {
          _id: expoIosId,
          userId: 'u-expo',
          token: 'ExponentPushToken[ios-456]',
          tokenType: 'EXPO',
          platform: 'ios',
          deviceId: 'dev-ios-1',
        },
        {
          _id: dupFcmAndId,
          userId: 'u-expo',
          token: 'raw-fcm-token',
          tokenType: 'FCM',
          platform: 'android',
          deviceId: 'dev-and-1',
        },
      ]),
    });

    const dispatcher = new PushDispatcherService(
      {
        find: findMock,
        updateMany: jest.fn().mockResolvedValue({ modifiedCount: 2 }),
        updateOne: jest.fn(),
      } as never,
      makeConfig(),
    );
    dispatcher.onModuleInit();

    const res = await dispatcher.sendToUser('u-expo', {
      notificationId: 'n-expo-1',
      eventId: 'evt-expo-1',
      title: 'Order Packed',
      body: 'Your order is ready for pickup',
      data: { actionUrl: '/orders/123' },
    });

    expect(res.delivered).toBe(2);
    expect(res.channels).toEqual(['EXPO']);
    expect(mockSendEachForMulticast).not.toHaveBeenCalled();
    expect(postSpy).toHaveBeenCalledWith(
      'https://exp.host/--/api/v2/push/send',
      expect.arrayContaining([
        expect.objectContaining({
          to: 'ExponentPushToken[android-123]',
          channelId: 'samik_orders',
          priority: 'high',
          sound: 'default',
        }),
        expect.objectContaining({
          to: 'ExponentPushToken[ios-456]',
          badge: 1,
          _contentAvailable: true,
          sound: 'default',
        }),
      ]),
      expect.any(Object),
    );
    postSpy.mockRestore();
  });
});
