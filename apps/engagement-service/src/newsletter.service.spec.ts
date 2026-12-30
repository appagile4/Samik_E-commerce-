import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Model } from 'mongoose';
import { EngagementController } from './engagement.controller';
import { EngagementService } from './engagement.service';
import type { NewsletterSubscriptionDocument } from './schemas/engagement.schemas';

describe('EngagementService - Footer Newsletter Subscription', () => {
  const createNewsletterHarness = (findOneResult: unknown = null) => {
    const findOneExecMock = jest.fn().mockResolvedValue(findOneResult);
    const findOneMock = jest.fn().mockReturnValue({ exec: findOneExecMock });
    const createMock = jest.fn().mockImplementation(async (doc: Record<string, unknown>) => ({
      ...doc,
    }));

    const newsletterModel = {
      findOne: findOneMock,
      create: createMock,
    };

    const service = new EngagementService(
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
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      newsletterModel as unknown as Model<NewsletterSubscriptionDocument>,
    );

    return { service, findOneMock, findOneExecMock, createMock };
  };

  it('normalizes email and subscribes a new user', async () => {
    const { service, findOneMock, createMock } = createNewsletterHarness(null);

    const result = await service.subscribeNewsletter(
      { email: '  Customer.One@Example.COM ', source: 'website_footer' },
      '127.0.0.1',
    );

    expect(findOneMock).toHaveBeenCalledWith({ email: 'customer.one@example.com' });
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'customer.one@example.com',
        status: 'SUBSCRIBED',
        source: 'website_footer',
        ipAddress: '127.0.0.1',
      }),
    );
    expect(result).toMatchObject({
      subscribed: true,
      email: 'customer.one@example.com',
      message: 'Subscribed to Samik Shopping flash deals!',
    });
  });

  it('rejects duplicate active subscriptions with HTTP 409 ConflictException', async () => {
    const { service, createMock } = createNewsletterHarness({
      email: 'duplicate@example.com',
      status: 'SUBSCRIBED',
      save: jest.fn(),
    });

    let caughtError: unknown;
    try {
      await service.subscribeNewsletter({ email: 'Duplicate@Example.COM' }, '127.0.0.1');
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(ConflictException);
    expect((caughtError as ConflictException).getResponse()).toMatchObject({
      message: 'This email is already subscribed. Please use another email address.',
      errorCode: 'NEWSLETTER_ALREADY_SUBSCRIBED',
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it('maps Mongo E11000 duplicate key races to HTTP 409 ConflictException', async () => {
    const { service, createMock } = createNewsletterHarness(null);
    createMock.mockRejectedValueOnce(Object.assign(new Error('E11000 duplicate key'), { code: 11000 }));

    let caughtError: unknown;
    try {
      await service.subscribeNewsletter({ email: 'race@example.com' }, null);
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(ConflictException);
    expect((caughtError as ConflictException).getResponse()).toMatchObject({
      message: 'This email is already subscribed. Please use another email address.',
      errorCode: 'NEWSLETTER_ALREADY_SUBSCRIBED',
    });
  });

  it('reactivates a previously unsubscribed email instead of failing', async () => {
    const saveMock = jest.fn().mockImplementation(async function (this: Record<string, unknown>) {
      return this;
    });
    const existingDoc = {
      email: 'returning@example.com',
      status: 'UNSUBSCRIBED',
      source: 'website_footer',
      ipAddress: null as string | null,
      subscribedAt: new Date('2025-01-01T00:00:00Z'),
      save: saveMock,
    };
    const { service, createMock } = createNewsletterHarness(existingDoc);

    const result = await service.subscribeNewsletter(
      { email: 'returning@example.com', source: 'website_footer' },
      '10.0.0.5',
    );

    expect(createMock).not.toHaveBeenCalled();
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(existingDoc.status).toBe('SUBSCRIBED');
    expect(existingDoc.ipAddress).toBe('10.0.0.5');
    expect(result).toMatchObject({
      subscribed: true,
      email: 'returning@example.com',
    });
  });

  it('forwards client IP and payload from EngagementController.subscribeNewsletter', async () => {
    const subscribeMock = jest.fn().mockResolvedValue({
      subscribed: true,
      email: 'ctrl@example.com',
      message: 'Subscribed to Samik Shopping flash deals!',
    });
    const controller = new EngagementController(
      { subscribeNewsletter: subscribeMock } as unknown as EngagementService, {} as never);

    const res = await controller.subscribeNewsletter(
      { email: 'ctrl@example.com', source: 'website_footer' },
      { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }, ip: '127.0.0.1' } as never,
    );

    expect(subscribeMock).toHaveBeenCalledWith(
      { email: 'ctrl@example.com', source: 'website_footer' },
      '203.0.113.9',
    );
    expect(res).toMatchObject({ subscribed: true, email: 'ctrl@example.com' });
  });
});
