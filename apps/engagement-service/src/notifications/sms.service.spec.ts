import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { DomainEventName } from '@app/event-contracts';
import { EngagementService } from '../engagement.service';
import { SmsService } from './sms.service';

describe('SmsService (NestSMS)', () => {
  const configured = {
    NESTSMS_API_KEY: 'test-key',
    NESTSMS_OTP_TEMPLATE_ID: 'tpl-1',
    NESTSMS_COMPANY_NAME: 'SSHOP',
  };
  const create = (env: Record<string, string>) =>
    new SmsService({ get: (k: string, d?: string) => env[k] ?? d } as unknown as ConfigService);
  let post: jest.SpyInstance;

  beforeEach(() => {
    post = jest.spyOn(axios, 'post').mockResolvedValue({ status: 200, data: { success: true } });
  });
  afterEach(() => jest.restoreAllMocks());

  it('sends the code of an OTP event through the approved template', async () => {
    const none = {} as never;
    const engagement = new EngagementService(
      none,
      none,
      none,
      none,
      none,
      none,
      none,
      { get: (_k: string, d?: string) => d ?? '' } as never,
      none,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      create(configured),
    );
    await engagement.processNotificationEvent('e1', DomainEventName.SMS_OTP_REQUESTED, {
      phone: '+9779801112233',
      otp: '482913',
      expiresInMinutes: 5,
    });
    expect(post).toHaveBeenCalledTimes(1);
    const [url, body, options] = post.mock.calls[0];
    expect(url).toBe('https://auth.nestsms.com/api/v1/sms/send');
    expect(body).toEqual({
      to: '9801112233',
      template_id: 'tpl-1',
      message_type: 'otp',
      variables: { companyName: 'SSHOP', otp: '482913', expiry: '5' },
    });
    expect(options.headers).toEqual({ 'X-API-Key': 'test-key' });
  });

  it.each([
    ['an HTTP error', { status: 401, data: { error: 'Invalid key' } }],
    ['success: false', { status: 200, data: { success: false, code: 'LOW_BALANCE' } }],
  ])('reports %s as not sent', async (_name, response) => {
    post.mockResolvedValue(response);
    expect(await create(configured).sendOtp('9801112233', '482913')).toBe(false);
  });

  it('survives a network failure and does nothing without credentials', async () => {
    post.mockRejectedValue(new Error('timeout'));
    expect(await create(configured).sendOtp('9801112233', '482913')).toBe(false);
    post.mockClear();
    expect(await create({}).sendOtp('9801112233', '482913')).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });
});
