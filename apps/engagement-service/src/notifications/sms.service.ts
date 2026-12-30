import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

const NESTSMS_SEND_URL = 'https://auth.nestsms.com/api/v1/sms/send';

/** Sends verification codes by SMS through NestSMS, using the OTP template approved there. */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly configService: ConfigService) {}

  /** Never throws: a failed SMS is logged and the user can ask for a new code. */
  async sendOtp(phone: string, otp: string, minutes = 5): Promise<boolean> {
    const masked = `${phone.slice(0, 6)}****`;
    const apiKey = this.env('NESTSMS_API_KEY');
    const templateId = this.env('NESTSMS_OTP_TEMPLATE_ID');
    if (!apiKey || !templateId) {
      this.logger.warn(
        `SMS to ${masked} not sent: NESTSMS_API_KEY and NESTSMS_OTP_TEMPLATE_ID are not set`,
      );
      return false;
    }

    const senderId = this.env('NESTSMS_SENDER_ID');
    try {
      const { status, data } = await axios.post<Record<string, unknown>>(
        NESTSMS_SEND_URL,
        {
          to: this.localMobile(phone),
          template_id: templateId,
          message_type: 'otp',
          variables: {
            companyName: this.env('NESTSMS_COMPANY_NAME') || 'Samik Shopping',
            otp,
            expiry: String(minutes),
          },
          ...(senderId ? { sender_id: senderId } : {}),
        },
        { headers: { 'X-API-Key': apiKey }, timeout: 8000, validateStatus: () => true },
      );
      if (status < 200 || status >= 300 || data?.success === false) {
        const reason = [data?.code, data?.error || data?.message]
          .filter((part) => typeof part === 'string')
          .join(' ');
        throw new Error(`${reason.slice(0, 200)} (HTTP ${status})`.trim());
      }
      this.logger.log(`OTP SMS to ${masked} accepted by NestSMS`);
      return true;
    } catch (err) {
      // Only the message: the full error also holds the API key and the code
      this.logger.error(`OTP SMS to ${masked} failed: ${(err as Error).message}`);
      return false;
    }
  }

  /** NestSMS wants the 10-digit number without the country code. */
  private localMobile(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    return digits.length > 10 ? digits.replace(/^977/, '') : digits;
  }

  private env(key: string): string {
    return String(this.configService.get<string>(key, '') ?? '').trim();
  }
}
