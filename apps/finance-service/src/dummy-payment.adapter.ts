import { randomBytes } from 'crypto';
import type { ConfigService } from '@nestjs/config';
import type { IPaymentProviderAdapter } from './payment-adapters.service';

const DUMMY_REF_PREFIX = 'DUMMY-';

export const isDummyPaymentRef = (ref?: string | null) =>
  Boolean(ref?.startsWith(DUMMY_REF_PREFIX));

export const isDummyPaymentMode = (config?: ConfigService) =>
  config?.get<string>('PAYMENT_MODE', '').trim().toLowerCase() === 'dummy';

/** The test page adds this marker to its return link; the apps send that link's data back to us. */
function wasApproved(payload?: Record<string, unknown>): boolean {
  if (payload?.dummy_status === 'PAID') return true;
  try {
    return new URL(String(payload?.callbackUrl ?? '')).searchParams.get('dummy_status') === 'PAID';
  } catch {
    return false;
  }
}

/**
 * Stand-in for a payment gateway while there is no merchant account: with PAYMENT_MODE=dummy every
 * online method opens a test page on our own website and no money moves. ANYONE can then "pay" for
 * an order, so this must be off before real sales.
 *
 * Payments started on a real gateway keep using it, and dummy payments never reach a real gateway.
 */
export function withDummyPayments(
  real: IPaymentProviderAdapter,
  config?: ConfigService,
): IPaymentProviderAdapter {
  const dummyMode = isDummyPaymentMode(config);
  const refunded = (refundRef: string) =>
    Promise.resolve({
      initiated: true,
      status: 'COMPLETED' as const,
      refundRef,
      rawResponse: { dummy: true },
    });
  const { initiateRefund, verifyRefundStatus, supportsAutomaticRefund } = real;

  return {
    provider: real.provider,
    async initiate(req) {
      if (!dummyMode) return real.initiate(req);
      const providerRef = `${DUMMY_REF_PREFIX}${req.paymentId}-${randomBytes(3).toString('hex')}`;
      const query = new URLSearchParams({
        ref: providerRef,
        payment: req.paymentId,
        order: req.orderNumber,
        amount: req.amount,
        method: req.preferredMethodLabel || real.provider,
      });
      const site = config!.get<string>('PUBLIC_APP_URL', 'http://localhost:3100');
      return {
        provider: real.provider,
        providerRef,
        redirectUrl: `${site.trim().replace(/\/+$/, '')}/test-payment?${query.toString()}`,
      };
    },
    async verify(ref, amount, payload) {
      if (!isDummyPaymentRef(ref)) return real.verify(ref, amount, payload);
      return {
        verified: dummyMode && wasApproved(payload),
        providerRef: ref,
        rawResponse: { dummy: true },
      };
    },
    verifyWebhookSignature: (payload, signature) => real.verifyWebhookSignature(payload, signature),
    supportsAutomaticRefund: () =>
      dummyMode ||
      (supportsAutomaticRefund ? supportsAutomaticRefund.call(real) : Boolean(initiateRefund)),
    initiateRefund:
      dummyMode || initiateRefund
        ? async (req) => {
            if (isDummyPaymentRef(req.providerRef)) {
              return refunded(`${DUMMY_REF_PREFIX}RF-${randomBytes(6).toString('hex')}`);
            }
            if (!initiateRefund) throw new Error('This gateway has no automatic refunds');
            return initiateRefund.call(real, req);
          }
        : undefined,
    verifyRefundStatus:
      dummyMode || verifyRefundStatus
        ? async (req) => {
            if (isDummyPaymentRef(req.refundRef)) return refunded(req.refundRef);
            if (!verifyRefundStatus) throw new Error('This gateway has no refund status check');
            return verifyRefundStatus.call(real, req);
          }
        : undefined,
  };
}
