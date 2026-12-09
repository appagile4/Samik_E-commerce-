import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { PaymentMethod } from '@app/common';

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

export interface GatewayRefundResult {
  initiated: boolean;
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED';
  refundRef: string;
  rawResponse: Record<string, unknown>;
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
  initiateRefund?(req: GatewayRefundRequest): Promise<GatewayRefundResult>;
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

  async verify(providerRef: string): Promise<PaymentVerificationResult> {
    const { key, base } = this.assertConfigured();
    const res = await axios.post<Record<string, unknown>>(
      `${base}/epayment/lookup/`,
      { pidx: providerRef },
      { headers: { Authorization: `Key ${key}` }, timeout: 8000 },
    );
    return {
      verified: String(res.data?.status || '') === 'Completed',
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
    return {
      initiated: true,
      status: String(res.data?.status || '') === 'processed' ? 'COMPLETED' : 'PROCESSING',
      refundRef: String(res.data?.id || req.refundId),
      rawResponse: res.data,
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

  async verify(providerRef: string): Promise<PaymentVerificationResult> {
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
      verified: String(res.data?.order_status || '').toUpperCase() === 'PAID',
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
    _amount: string,
    payload?: Record<string, unknown>,
  ): Promise<PaymentVerificationResult> {
    const { key, salt } = this.assertConfigured();
    const status = String(payload?.status || '');
    const incomingHash = String(payload?.hash || '');
    const expectedInput = `${salt}|${status}|||||||||||ShopixoCustomer|${String(payload?.productinfo || '')}|${String(payload?.amount || '')}|${providerRef}|${key}`;
    const expected = createHash('sha512').update(expectedInput).digest('hex');
    const verified =
      status.toLowerCase() === 'success' &&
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

  constructor(
    esewa: EsewaPaymentAdapter,
    khalti: KhaltiPaymentAdapter,
    fonepay: FonepayPaymentAdapter,
    razorpay: RazorpayPaymentAdapter,
    cashfree: CashfreePaymentAdapter,
    payu: PayuPaymentAdapter,
  ) {
    this.adapters = new Map<PaymentMethod, IPaymentProviderAdapter>([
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
    ]);
  }

  getAdapter(method: PaymentMethod): IPaymentProviderAdapter {
    const adapter = this.adapters.get(method);
    if (!adapter) {
      throw new BadRequestException(`No payment adapter registered for ${method}`);
    }
    return adapter;
  }
}
