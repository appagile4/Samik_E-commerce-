import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { PaymentMethod } from '@app/common';
import { isDummyPaymentMode, isDummyPaymentRef, withDummyPayments } from './dummy-payment.adapter';

export interface PaymentInitRequest {
  paymentId: string;
  orderNumber: string;
  amount: string;
  currency: string;
  preferredMethodLabel?: string;
}

export interface PaymentInitResult {
  provider: PaymentMethod;
  redirectUrl?: string;
  formFields?: Record<string, string>;
  checkoutOptions?: Record<string, unknown>;
  providerRef: string;
}

export interface PaymentVerificationResult {
  verified: boolean;
  providerRef: string;
  rawResponse: Record<string, unknown>;
}

export interface GatewayRefundRequest {
  providerRef: string;
  amount: string;
  refundId: string;
  reason: string;
}

export interface GatewayRefundStatusRequest {
  refundRef: string;
  originalProviderRef?: string;
}

export interface GatewayRefundResult {
  initiated: boolean;
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  refundRef: string;
  rawResponse: Record<string, unknown>;
  failureReason?: string;
}

export interface IPaymentProviderAdapter {
  readonly provider: PaymentMethod;
  initiate(req: PaymentInitRequest): Promise<PaymentInitResult>;
  verify(
    providerRef: string,
    amount: string,
    payload?: Record<string, unknown>,
  ): Promise<PaymentVerificationResult>;
  verifyWebhookSignature(payload: Record<string, unknown>, signatureHeader?: string): boolean;
  supportsAutomaticRefund?(): boolean;
  initiateRefund?(req: GatewayRefundRequest): Promise<GatewayRefundResult>;
  verifyRefundStatus?(req: GatewayRefundStatusRequest): Promise<GatewayRefundResult>;
}

@Injectable()
export class EsewaPaymentAdapter implements IPaymentProviderAdapter {
  readonly provider = PaymentMethod.ESEWA;

  constructor(private readonly configService: ConfigService) {}

  async initiate(req: PaymentInitRequest): Promise<PaymentInitResult> {
    const merchantCode = this.configService.get<string>('ESEWA_MERCHANT_CODE', '');
    const secretKey = this.configService.get<string>('ESEWA_SECRET_KEY', '');
    const baseUrl = this.configService.get<string>('ESEWA_BASE_URL', '');
    if (!merchantCode || !secretKey || !baseUrl) {
      throw new BadRequestException({
        message: 'eSewa payment gateway credentials are not configured',
        errorCode: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }

    const signedFieldNames = 'total_amount,transaction_uuid,product_code';
    const message = `total_amount=${req.amount},transaction_uuid=${req.paymentId},product_code=${merchantCode}`;
    const signature = createHmac('sha256', secretKey).update(message).digest('base64');

    return {
      provider: this.provider,
      redirectUrl: `${baseUrl}/api/epay/main/v2/form`,
      providerRef: req.paymentId,
      formFields: {
        amount: req.amount,
        tax_amount: '0',
        total_amount: req.amount,
        transaction_uuid: req.paymentId,
        product_code: merchantCode,
        product_service_charge: '0',
        product_delivery_charge: '0',
        success_url: this.configService.get<string>('ESEWA_SUCCESS_URL', ''),
        failure_url: this.configService.get<string>('ESEWA_FAILURE_URL', ''),
        signed_field_names: signedFieldNames,
        signature,
      },
    };
  }

  async verify(providerRef: string, amount: string): Promise<PaymentVerificationResult> {
    const merchantCode = this.configService.get<string>('ESEWA_MERCHANT_CODE', '');
    const baseUrl = this.configService.get<string>('ESEWA_BASE_URL', '');
    if (!merchantCode || !baseUrl) {
      throw new BadRequestException({
        message: 'eSewa payment gateway credentials are not configured',
        errorCode: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }

    const res = await axios.get<Record<string, unknown>>(
      `${baseUrl}/api/epay/transaction/status/?product_code=${encodeURIComponent(merchantCode)}&total_amount=${encodeURIComponent(amount)}&transaction_uuid=${encodeURIComponent(providerRef)}`,
      { timeout: 8000 },
    );

    const status = String(res.data?.status || '').toUpperCase();
    return {
      verified: status === 'COMPLETE',
      providerRef: String(res.data?.ref_id || providerRef),
      rawResponse: res.data,
    };
  }

  verifyWebhookSignature(payload: Record<string, unknown>): boolean {
    const secretKey = this.configService.get<string>('ESEWA_SECRET_KEY', '');
    const signedFields = String(payload.signed_field_names || '');
    const incomingSig = String(payload.signature || '');
    if (!secretKey || !signedFields || !incomingSig) return false;

    const msg = signedFields
      .split(',')
      .map((field) => `${field}=${String(payload[field] ?? '')}`)
      .join(',');
    const expected = createHmac('sha256', secretKey).update(msg).digest('base64');
    const a = Buffer.from(expected);
    const b = Buffer.from(incomingSig);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  supportsAutomaticRefund(): boolean {
    const refundUrl = this.configService.get<string>('ESEWA_REFUND_API_URL', '').trim();
    const merchantCode = this.configService.get<string>('ESEWA_MERCHANT_CODE', '').trim();
    const secretKey = this.configService.get<string>('ESEWA_SECRET_KEY', '').trim();
    return Boolean(refundUrl && merchantCode && secretKey);
  }

  async initiateRefund(req: GatewayRefundRequest): Promise<GatewayRefundResult> {
    const refundUrl = this.configService.get<string>('ESEWA_REFUND_API_URL', '').trim();
    const merchantCode = this.configService.get<string>('ESEWA_MERCHANT_CODE', '').trim();
    const secretKey = this.configService.get<string>('ESEWA_SECRET_KEY', '').trim();
    if (!refundUrl || !merchantCode || !secretKey) {
      throw new BadRequestException({
        message: 'Automatic refunds are not supported on this eSewa merchant integration; manual refund required.',
        errorCode: 'GATEWAY_MANUAL_REFUND_REQUIRED',
      });
    }
    const signature = createHmac('sha256', secretKey)
      .update(`${req.providerRef}:${req.amount}:${merchantCode}`)
      .digest('base64');
    const res = await axios.post<Record<string, unknown>>(
      refundUrl,
      {
        product_code: merchantCode,
        transaction_uuid: req.providerRef,
        refund_amount: req.amount,
        refund_reference: req.refundId,
        reason: req.reason,
        signature,
      },
      { timeout: 10000 },
    );
    const gatewayStatus = String(res.data?.status || '').toUpperCase();
    if (gatewayStatus === 'FAILED' || gatewayStatus === 'REJECTED') {
      return {
        initiated: false,
        status: 'FAILED',
        refundRef: String(res.data?.refund_id || res.data?.ref_id || req.refundId),
        rawResponse: res.data,
        failureReason: String(res.data?.message || 'eSewa rejected refund request'),
      };
    }
    // Always stay PROCESSING on initiate until verified by verifyRefundStatus
    return {
      initiated: true,
      status: 'PROCESSING',
      refundRef: String(res.data?.refund_id || res.data?.ref_id || req.refundId),
      rawResponse: res.data,
    };
  }

  async verifyRefundStatus(req: GatewayRefundStatusRequest): Promise<GatewayRefundResult> {
    const statusUrl = this.configService.get<string>('ESEWA_REFUND_STATUS_URL', '').trim();
    const merchantCode = this.configService.get<string>('ESEWA_MERCHANT_CODE', '').trim();
    if (!statusUrl || !merchantCode) {
      return {
        initiated: true,
        status: 'PROCESSING',
        refundRef: req.refundRef,
        rawResponse: { message: 'eSewa refund status lookup URL not configured' },
      };
    }
    const res = await axios.get<Record<string, unknown>>(
      `${statusUrl}?product_code=${encodeURIComponent(merchantCode)}&refund_id=${encodeURIComponent(req.refundRef)}`,
      { timeout: 8000 },
    );
    const st = String(res.data?.status || '').toUpperCase();
    return {
      initiated: true,
      status:
        st === 'COMPLETE' || st === 'COMPLETED' || st === 'REFUNDED' || st === 'SETTLED'
          ? 'COMPLETED'
          : st === 'FAILED' || st === 'CANCELED' || st === 'REJECTED'
            ? 'FAILED'
            : 'PROCESSING',
      refundRef: String(res.data?.refund_id || req.refundRef),
      rawResponse: res.data,
      failureReason:
        st === 'FAILED' || st === 'REJECTED'
          ? String(res.data?.message || 'eSewa refund failed verification')
          : undefined,
    };
  }
}

@Injectable()
export class KhaltiPaymentAdapter implements IPaymentProviderAdapter {
  readonly provider = PaymentMethod.KHALTI;

  constructor(private readonly configService: ConfigService) {}

  private assertConfigured() {
    const key = this.configService.get<string>('KHALTI_SECRET_KEY', '');
    const base = this.configService.get<string>('KHALTI_BASE_URL', '');
    if (!key || !base || key.startsWith('example_')) {
      throw new BadRequestException({
        message: 'Khalti payment gateway credentials are not configured',
        errorCode: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }
    return { key, base };
  }

  async initiate(req: PaymentInitRequest): Promise<PaymentInitResult> {
    const { key, base } = this.assertConfigured();
    const res = await axios.post<{ pidx: string; payment_url: string }>(
      `${base}/epayment/initiate/`,
      {
        return_url: this.configService.get<string>('KHALTI_RETURN_URL', ''),
        website_url: this.configService.get<string>('PUBLIC_APP_URL', ''),
        amount: Math.round(Number(req.amount) * 100),
        purchase_order_id: req.paymentId,
        purchase_order_name: req.orderNumber,
      },
      { headers: { Authorization: `Key ${key}` }, timeout: 8000 },
    );
    return {
      provider: this.provider,
      redirectUrl: res.data.payment_url,
      providerRef: res.data.pidx,
    };
  }

  async verify(providerRef: string, amount: string): Promise<PaymentVerificationResult> {
    const { key, base } = this.assertConfigured();
    const res = await axios.post<Record<string, unknown>>(
      `${base}/epayment/lookup/`,
      { pidx: providerRef },
      { headers: { Authorization: `Key ${key}` }, timeout: 8000 },
    );
    // Khalti reports the amount in paisa
    const amountMatches = Number(res.data?.total_amount) === Math.round(Number(amount) * 100);
    return {
      verified: String(res.data?.status || '') === 'Completed' && amountMatches,
      providerRef,
      rawResponse: res.data,
    };
  }

  verifyWebhookSignature(payload: Record<string, unknown>, signatureHeader?: string): boolean {
    const key = this.configService.get<string>('KHALTI_SECRET_KEY', '');
    if (!key || !signatureHeader) return false;
    const expected = createHmac('sha256', key).update(JSON.stringify(payload)).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signatureHeader);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  supportsAutomaticRefund(): boolean {
    const refundUrl = this.configService.get<string>('KHALTI_REFUND_API_URL', '').trim();
    const key = this.configService.get<string>('KHALTI_SECRET_KEY', '').trim();
    return Boolean(refundUrl && key && !key.startsWith('example_'));
  }

  async initiateRefund(req: GatewayRefundRequest): Promise<GatewayRefundResult> {
    const { key } = this.assertConfigured();
    const refundUrl = this.configService.get<string>('KHALTI_REFUND_API_URL', '').trim();
    if (!refundUrl) {
      throw new BadRequestException({
        message: 'Automatic refunds are not configured for Khalti; manual refund required.',
        errorCode: 'GATEWAY_MANUAL_REFUND_REQUIRED',
      });
    }
    const targetUrl = refundUrl.includes('{pidx}')
      ? refundUrl.replace('{pidx}', encodeURIComponent(req.providerRef))
      : refundUrl;
    const res = await axios.post<Record<string, unknown>>(
      targetUrl,
      {
        pidx: req.providerRef,
        amount: Math.round(Number(req.amount) * 100),
        refund_id: req.refundId,
        reason: req.reason,
      },
      { headers: { Authorization: `Key ${key}` }, timeout: 10000 },
    );
    const statusText = String(res.data?.status || '').toUpperCase();
    if (statusText === 'FAILED' || statusText === 'REJECTED') {
      return {
        initiated: false,
        status: 'FAILED',
        refundRef: String(res.data?.refund_id || res.data?.idx || req.refundId),
        rawResponse: res.data,
        failureReason: String(res.data?.detail || res.data?.message || 'Khalti rejected refund'),
      };
    }
    return {
      initiated: true,
      status: 'PROCESSING',
      refundRef: String(res.data?.refund_id || res.data?.idx || req.refundId),
      rawResponse: res.data,
    };
  }

  async verifyRefundStatus(req: GatewayRefundStatusRequest): Promise<GatewayRefundResult> {
    const { key, base } = this.assertConfigured();
    const statusUrl = this.configService.get<string>('KHALTI_REFUND_STATUS_URL', '').trim();
    if (statusUrl) {
      const target = statusUrl.includes('{refundRef}')
        ? statusUrl.replace('{refundRef}', encodeURIComponent(req.refundRef))
        : `${statusUrl}?refund_id=${encodeURIComponent(req.refundRef)}`;
      const res = await axios.get<Record<string, unknown>>(target, {
        headers: { Authorization: `Key ${key}` },
        timeout: 8000,
      });
      const st = String(res.data?.status || '').toUpperCase();
      return {
        initiated: true,
        status:
          st === 'COMPLETED' || st === 'REFUNDED' || st === 'SETTLED'
            ? 'COMPLETED'
            : st === 'FAILED' || st === 'REJECTED'
              ? 'FAILED'
              : 'PROCESSING',
        refundRef: String(res.data?.refund_id || req.refundRef),
        rawResponse: res.data,
        failureReason:
          st === 'FAILED' || st === 'REJECTED'
            ? String(res.data?.detail || res.data?.message || 'Khalti refund failed')
            : undefined,
      };
    }
    if (req.originalProviderRef) {
      const res = await axios.post<Record<string, unknown>>(
        `${base}/epayment/lookup/`,
        { pidx: req.originalProviderRef },
        { headers: { Authorization: `Key ${key}` }, timeout: 8000 },
      );
      const st = String(res.data?.status || '').toUpperCase();
      return {
        initiated: true,
        status:
          st === 'REFUNDED' || st === 'PARTIALLY REFUNDED'
            ? 'COMPLETED'
            : st === 'FAILED'
              ? 'FAILED'
              : 'PROCESSING',
        refundRef: req.refundRef,
        rawResponse: res.data,
      };
    }
    return {
      initiated: true,
      status: 'PROCESSING',
      refundRef: req.refundRef,
      rawResponse: { message: 'Khalti refund status pending gateway settlement' },
    };
  }
}

@Injectable()
export class FonepayPaymentAdapter implements IPaymentProviderAdapter {
  readonly provider = PaymentMethod.FONEPAY;

  constructor(private readonly configService: ConfigService) {}

  async initiate(req: PaymentInitRequest): Promise<PaymentInitResult> {
    const pid = this.configService.get<string>('FONEPAY_MERCHANT_CODE', '');
    const secret = this.configService.get<string>('FONEPAY_SECRET_KEY', '');
    const base = this.configService.get<string>('FONEPAY_BASE_URL', '');
    if (!pid || !secret || !base || pid.startsWith('example_')) {
      throw new BadRequestException({
        message: 'Fonepay gateway credentials are not configured',
        errorCode: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }
    const prn = req.paymentId;
    const dv = createHmac('sha512', secret).update(`${pid},${req.amount},${prn},NPR`).digest('hex');

    return {
      provider: this.provider,
      redirectUrl: `${base}/merchantRequest`,
      providerRef: prn,
      formFields: { PID: pid, AMT: req.amount, PRN: prn, CRN: 'NPR', DV: dv },
    };
  }

  async verify(providerRef: string): Promise<PaymentVerificationResult> {
    const pid = this.configService.get<string>('FONEPAY_MERCHANT_CODE', '');
    const secret = this.configService.get<string>('FONEPAY_SECRET_KEY', '');
    if (!pid || !secret || pid.startsWith('example_')) {
      throw new BadRequestException({
        message: 'Fonepay gateway credentials are not configured',
        errorCode: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }
    throw new BadRequestException({
      message: `Fonepay server verification requires live merchant confirmation for PRN ${providerRef}`,
      errorCode: 'PAYMENT_VERIFICATION_PENDING_GATEWAY',
    });
  }

  verifyWebhookSignature(payload: Record<string, unknown>, signatureHeader?: string): boolean {
    const secret = this.configService.get<string>('FONEPAY_SECRET_KEY', '');
    if (!secret || !signatureHeader) return false;
    const expected = createHmac('sha512', secret)
      .update(`${String(payload.PRN || '')},${String(payload.AMT || '')}`)
      .digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signatureHeader);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  supportsAutomaticRefund(): boolean {
    const refundUrl = this.configService.get<string>('FONEPAY_REFUND_API_URL', '').trim();
    const pid = this.configService.get<string>('FONEPAY_MERCHANT_CODE', '').trim();
    const secret = this.configService.get<string>('FONEPAY_SECRET_KEY', '').trim();
    return Boolean(refundUrl && pid && secret && !pid.startsWith('example_'));
  }

  async initiateRefund(req: GatewayRefundRequest): Promise<GatewayRefundResult> {
    const refundUrl = this.configService.get<string>('FONEPAY_REFUND_API_URL', '').trim();
    const pid = this.configService.get<string>('FONEPAY_MERCHANT_CODE', '').trim();
    const secret = this.configService.get<string>('FONEPAY_SECRET_KEY', '').trim();
    if (!refundUrl || !pid || !secret || pid.startsWith('example_')) {
      throw new BadRequestException({
        message: 'Automatic refunds are not configured for Fonepay; manual refund required.',
        errorCode: 'GATEWAY_MANUAL_REFUND_REQUIRED',
      });
    }
    const dv = createHmac('sha512', secret)
      .update(`${pid},${req.amount},${req.providerRef}`)
      .digest('hex');
    const res = await axios.post<Record<string, unknown>>(
      refundUrl,
      { PID: pid, PRN: req.providerRef, AMT: req.amount, REFUND_ID: req.refundId, DV: dv },
      { timeout: 10000 },
    );
    const st = String(res.data?.status || '').toUpperCase();
    return {
      initiated: st !== 'FAILED' && st !== 'REJECTED',
      status: st === 'FAILED' || st === 'REJECTED' ? 'FAILED' : 'PROCESSING',
      refundRef: String(res.data?.refundRef || res.data?.id || req.refundId),
      rawResponse: res.data,
      failureReason:
        st === 'FAILED' || st === 'REJECTED'
          ? String(res.data?.message || 'Fonepay refund failed')
          : undefined,
    };
  }

  async verifyRefundStatus(req: GatewayRefundStatusRequest): Promise<GatewayRefundResult> {
    const statusUrl = this.configService.get<string>('FONEPAY_REFUND_STATUS_URL', '').trim();
    const pid = this.configService.get<string>('FONEPAY_MERCHANT_CODE', '').trim();
    if (!statusUrl || !pid) {
      return {
        initiated: true,
        status: 'PROCESSING',
        refundRef: req.refundRef,
        rawResponse: { message: 'Fonepay refund status lookup URL not configured' },
      };
    }
    const res = await axios.get<Record<string, unknown>>(
      `${statusUrl}?PID=${encodeURIComponent(pid)}&refundRef=${encodeURIComponent(req.refundRef)}`,
      { timeout: 8000 },
    );
    const st = String(res.data?.status || '').toUpperCase();
    return {
      initiated: true,
      status:
        st === 'COMPLETED' || st === 'REFUNDED' || st === 'SETTLED'
          ? 'COMPLETED'
          : st === 'FAILED' || st === 'REJECTED'
            ? 'FAILED'
            : 'PROCESSING',
      refundRef: String(res.data?.refundRef || req.refundRef),
      rawResponse: res.data,
      failureReason:
        st === 'FAILED' || st === 'REJECTED'
          ? String(res.data?.message || 'Fonepay refund failed verification')
          : undefined,
    };
  }
}

@Injectable()
export class RazorpayPaymentAdapter implements IPaymentProviderAdapter {
  readonly provider = PaymentMethod.RAZORPAY;

  constructor(private readonly configService: ConfigService) {}

  private assertConfigured() {
    const keyId = this.configService.get<string>('RAZORPAY_KEY_ID', '');
    const keySecret = this.configService.get<string>('RAZORPAY_KEY_SECRET', '');
    if (!keyId || !keySecret || keyId.startsWith('example_') || keySecret.startsWith('example_')) {
      throw new BadRequestException({
        message: 'Razorpay payment gateway credentials are not configured',
        errorCode: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }
    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
    return { keyId, keySecret, authHeader };
  }

  async initiate(req: PaymentInitRequest): Promise<PaymentInitResult> {
    const { keyId, authHeader } = this.assertConfigured();
    const res = await axios.post<{ id: string; amount: number; currency: string }>(
      'https://api.razorpay.com/v1/orders',
      {
        amount: Math.round(Number(req.amount) * 100),
        currency: req.currency || 'INR',
        receipt: req.paymentId,
        notes: { orderNumber: req.orderNumber, method: req.preferredMethodLabel || 'ALL' },
      },
      { headers: { Authorization: authHeader }, timeout: 8000 },
    );

    return {
      provider: this.provider,
      providerRef: res.data.id,
      checkoutOptions: {
        key: keyId,
        order_id: res.data.id,
        amount: res.data.amount,
        currency: res.data.currency,
        name: 'Samik Shopping Marketplace',
        preferredMethod: req.preferredMethodLabel,
      },
    };
  }

  async verify(
    providerRef: string,
    amount: string,
    payload?: Record<string, unknown>,
  ): Promise<PaymentVerificationResult> {
    const { keySecret, authHeader } = this.assertConfigured();
    const paymentId = String(payload?.razorpay_payment_id || providerRef);
    const orderId = String(payload?.razorpay_order_id || '');
    const signature = String(payload?.razorpay_signature || '');

    if (orderId && signature) {
      const expected = createHmac('sha256', keySecret)
        .update(`${orderId}|${paymentId}`)
        .digest('hex');
      const a = Buffer.from(expected);
      const b = Buffer.from(signature);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        return {
          verified: false,
          providerRef: paymentId,
          rawResponse: { reason: 'SIGNATURE_MISMATCH' },
        };
      }
    }

    const res = await axios.get<Record<string, unknown>>(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
      { headers: { Authorization: authHeader }, timeout: 8000 },
    );
    const captured =
      String(res.data?.status || '').toLowerCase() === 'captured' &&
      Math.round(Number(amount) * 100) === Number(res.data?.amount || 0);
    return { verified: captured, providerRef: paymentId, rawResponse: res.data };
  }

  verifyWebhookSignature(payload: Record<string, unknown>, signatureHeader?: string): boolean {
    const webhookSecret = this.configService.get<string>('RAZORPAY_WEBHOOK_SECRET', '');
    if (!webhookSecret || !signatureHeader || webhookSecret.startsWith('example_')) return false;
    const expected = createHmac('sha256', webhookSecret)
      .update(JSON.stringify(payload))
      .digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signatureHeader);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  supportsAutomaticRefund(): boolean {
    const keyId = this.configService.get<string>('RAZORPAY_KEY_ID', '');
    const keySecret = this.configService.get<string>('RAZORPAY_KEY_SECRET', '');
    return Boolean(
      keyId && keySecret && !keyId.startsWith('example_') && !keySecret.startsWith('example_'),
    );
  }

  async initiateRefund(req: GatewayRefundRequest): Promise<GatewayRefundResult> {
    const { authHeader } = this.assertConfigured();
    const res = await axios.post<Record<string, unknown>>(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(req.providerRef)}/refund`,
      {
        amount: Math.round(Number(req.amount) * 100),
        notes: { refundId: req.refundId, reason: req.reason },
      },
      { headers: { Authorization: authHeader }, timeout: 8000 },
    );
    const gwStatus = String(res.data?.status || '').toLowerCase();
    return {
      initiated: gwStatus !== 'failed',
      status: gwStatus === 'failed' ? 'FAILED' : 'PROCESSING',
      refundRef: String(res.data?.id || req.refundId),
      rawResponse: res.data,
      failureReason: gwStatus === 'failed' ? 'Razorpay failed to accept refund' : undefined,
    };
  }

  async verifyRefundStatus(req: GatewayRefundStatusRequest): Promise<GatewayRefundResult> {
    const { authHeader } = this.assertConfigured();
    const res = await axios.get<Record<string, unknown>>(
      `https://api.razorpay.com/v1/refunds/${encodeURIComponent(req.refundRef)}`,
      { headers: { Authorization: authHeader }, timeout: 8000 },
    );
    const gwStatus = String(res.data?.status || '').toLowerCase();
    return {
      initiated: true,
      status:
        gwStatus === 'processed'
          ? 'COMPLETED'
          : gwStatus === 'failed'
            ? 'FAILED'
            : 'PROCESSING',
      refundRef: String(res.data?.id || req.refundRef),
      rawResponse: res.data,
      failureReason: gwStatus === 'failed' ? 'Razorpay refund failed' : undefined,
    };
  }
}

@Injectable()
export class CashfreePaymentAdapter implements IPaymentProviderAdapter {
  readonly provider = PaymentMethod.CASHFREE;

  constructor(private readonly configService: ConfigService) {}

  private assertConfigured() {
    const appId = this.configService.get<string>('CASHFREE_APP_ID', '');
    const secretKey = this.configService.get<string>('CASHFREE_SECRET_KEY', '');
    const baseUrl = this.configService.get<string>(
      'CASHFREE_BASE_URL',
      'https://sandbox.cashfree.com/pg',
    );
    if (!appId || !secretKey || appId.startsWith('example_') || secretKey.startsWith('example_')) {
      throw new BadRequestException({
        message: 'Cashfree payment gateway credentials are not configured',
        errorCode: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }
    return { appId, secretKey, baseUrl };
  }

  async initiate(req: PaymentInitRequest): Promise<PaymentInitResult> {
    const { appId, secretKey, baseUrl } = this.assertConfigured();
    const res = await axios.post<{ cf_order_id?: string; payment_session_id?: string }>(
      `${baseUrl}/orders`,
      {
        order_id: req.paymentId,
        order_amount: Number(req.amount),
        order_currency: req.currency || 'INR',
        customer_details: { customer_id: req.orderNumber, customer_phone: '9999999999' },
      },
      {
        headers: {
          'x-client-id': appId,
          'x-client-secret': secretKey,
          'x-api-version': '2023-08-01',
        },
        timeout: 8000,
      },
    );
    return {
      provider: this.provider,
      providerRef: req.paymentId,
      checkoutOptions: {
        paymentSessionId: res.data.payment_session_id,
        cfOrderId: res.data.cf_order_id,
      },
    };
  }

  async verify(providerRef: string, amount: string): Promise<PaymentVerificationResult> {
    const { appId, secretKey, baseUrl } = this.assertConfigured();
    const res = await axios.get<Record<string, unknown>>(
      `${baseUrl}/orders/${encodeURIComponent(providerRef)}`,
      {
        headers: {
          'x-client-id': appId,
          'x-client-secret': secretKey,
          'x-api-version': '2023-08-01',
        },
        timeout: 8000,
      },
    );
    return {
      verified:
        String(res.data?.order_status || '').toUpperCase() === 'PAID' &&
        Math.round(Number(res.data?.order_amount) * 100) === Math.round(Number(amount) * 100),
      providerRef,
      rawResponse: res.data,
    };
  }

  verifyWebhookSignature(payload: Record<string, unknown>, signatureHeader?: string): boolean {
    const secretKey = this.configService.get<string>('CASHFREE_SECRET_KEY', '');
    if (!secretKey || !signatureHeader || secretKey.startsWith('example_')) return false;
    const expected = createHmac('sha256', secretKey)
      .update(JSON.stringify(payload))
      .digest('base64');
    const a = Buffer.from(expected);
    const b = Buffer.from(signatureHeader);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  supportsAutomaticRefund(): boolean {
    return false;
  }
}

@Injectable()
export class PayuPaymentAdapter implements IPaymentProviderAdapter {
  readonly provider = PaymentMethod.PAYU;

  constructor(private readonly configService: ConfigService) {}

  private assertConfigured() {
    const key = this.configService.get<string>('PAYU_MERCHANT_KEY', '');
    const salt = this.configService.get<string>('PAYU_SALT', '');
    const baseUrl = this.configService.get<string>(
      'PAYU_BASE_URL',
      'https://test.payu.in/_payment',
    );
    if (!key || !salt || key.startsWith('example_') || salt.startsWith('example_')) {
      throw new BadRequestException({
        message: 'PayU gateway credentials are not configured',
        errorCode: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
      });
    }
    return { key, salt, baseUrl };
  }

  async initiate(req: PaymentInitRequest): Promise<PaymentInitResult> {
    const { key, salt, baseUrl } = this.assertConfigured();
    const hashInput = `${key}|${req.paymentId}|${req.amount}|${req.orderNumber}|ShopixoCustomer|||||||||||${salt}`;
    const hash = createHash('sha512').update(hashInput).digest('hex');

    return {
      provider: this.provider,
      redirectUrl: baseUrl,
      providerRef: req.paymentId,
      formFields: {
        key,
        txnid: req.paymentId,
        amount: req.amount,
        productinfo: req.orderNumber,
        firstname: 'ShopixoCustomer',
        hash,
      },
    };
  }

  async verify(
    providerRef: string,
    amount: string,
    payload?: Record<string, unknown>,
  ): Promise<PaymentVerificationResult> {
    const { key, salt } = this.assertConfigured();
    const status = String(payload?.status || '');
    const incomingHash = String(payload?.hash || '');
    const expectedInput = `${salt}|${status}|||||||||||ShopixoCustomer|${String(payload?.productinfo || '')}|${String(payload?.amount || '')}|${providerRef}|${key}`;
    const expected = createHash('sha512').update(expectedInput).digest('hex');
    const verified =
      status.toLowerCase() === 'success' &&
      Math.round(Number(payload?.amount) * 100) === Math.round(Number(amount) * 100) &&
      Boolean(incomingHash) &&
      expected.length === incomingHash.length &&
      timingSafeEqual(Buffer.from(expected), Buffer.from(incomingHash));
    return { verified, providerRef, rawResponse: payload || {} };
  }

  verifyWebhookSignature(payload: Record<string, unknown>): boolean {
    const { key, salt } = this.assertConfigured();
    const status = String(payload.status || '');
    const incomingHash = String(payload.hash || '');
    if (!incomingHash) return false;
    const expectedInput = `${salt}|${status}|||||||||||${String(payload.firstname || '')}|${String(payload.productinfo || '')}|${String(payload.amount || '')}|${String(payload.txnid || '')}|${key}`;
    const expected = createHash('sha512').update(expectedInput).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(incomingHash);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}

@Injectable()
export class PaymentAdapterRegistry {
  private readonly adapters: Map<PaymentMethod, IPaymentProviderAdapter>;
  private readonly dummyMode: boolean;

  constructor(
    esewa: EsewaPaymentAdapter,
    khalti: KhaltiPaymentAdapter,
    fonepay: FonepayPaymentAdapter,
    razorpay: RazorpayPaymentAdapter,
    cashfree: CashfreePaymentAdapter,
    payu: PayuPaymentAdapter,
    @Optional() config?: ConfigService,
  ) {
    this.dummyMode = isDummyPaymentMode(config);
    if (this.dummyMode) {
      new Logger(PaymentAdapterRegistry.name).warn(
        'PAYMENT_MODE=dummy: online payments are SIMULATED, no money is collected',
      );
    }
    const real: Array<[PaymentMethod, IPaymentProviderAdapter]> = [
      [PaymentMethod.ESEWA, esewa],
      [PaymentMethod.KHALTI, khalti],
      [PaymentMethod.FONEPAY, fonepay],
      [PaymentMethod.RAZORPAY, razorpay],
      [PaymentMethod.CASHFREE, cashfree],
      [PaymentMethod.PAYU, payu],
      // Virtual payment methods map to configurable active aggregator (Razorpay by default)
      [PaymentMethod.UPI, razorpay],
      [PaymentMethod.CREDIT_CARD, razorpay],
      [PaymentMethod.DEBIT_CARD, razorpay],
      [PaymentMethod.NET_BANKING, razorpay],
      [PaymentMethod.WALLET, esewa],
    ];
    this.adapters = new Map(
      real.map(([method, adapter]) => [method, withDummyPayments(adapter, config)]),
    );
  }

  /** False for a session opened before PAYMENT_MODE was switched to or from dummy. */
  canReuseSession(providerRef?: string | null): boolean {
    return isDummyPaymentRef(providerRef) === this.dummyMode;
  }

  getAdapter(method: PaymentMethod): IPaymentProviderAdapter {
    const adapter = this.adapters.get(method);
    if (!adapter) {
      throw new BadRequestException(`No payment adapter registered for ${method}`);
    }
    return adapter;
  }

  tryGetAdapter(method?: string | null): IPaymentProviderAdapter | null {
    if (!method) return null;
    const upper = String(method).trim().toUpperCase() as PaymentMethod;
    return this.adapters.get(upper) ?? null;
  }

  supportsAutomaticRefund(method?: string | null): boolean {
    const adapter = this.tryGetAdapter(method);
    if (!adapter) return false;
    if (typeof adapter.supportsAutomaticRefund === 'function') {
      return adapter.supportsAutomaticRefund();
    }
    return typeof adapter.initiateRefund === 'function';
  }
}
