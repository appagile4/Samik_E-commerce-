import { ConfigService } from '@nestjs/config';
import { PaymentMethod } from '@app/common';
import {
  CashfreePaymentAdapter,
  EsewaPaymentAdapter,
  FonepayPaymentAdapter,
  KhaltiPaymentAdapter,
  PaymentAdapterRegistry,
  PayuPaymentAdapter,
  RazorpayPaymentAdapter,
} from './payment-adapters.service';

function registry(env: Record<string, string>) {
  const config = { get: (k: string, d?: string) => env[k] ?? d } as unknown as ConfigService;
  return new PaymentAdapterRegistry(
    new EsewaPaymentAdapter(config),
    new KhaltiPaymentAdapter(config),
    new FonepayPaymentAdapter(config),
    new RazorpayPaymentAdapter(config),
    new CashfreePaymentAdapter(config),
    new PayuPaymentAdapter(config),
    config,
  );
}
const request = { paymentId: 'pay-1', orderNumber: 'SHP-1', amount: '1555.00', currency: 'NPR' };

describe('dummy payments', () => {
  const dummy = registry({ PAYMENT_MODE: 'dummy', PUBLIC_APP_URL: 'https://shop.test/' });
  const live = registry({ PAYMENT_MODE: 'sandbox' });
  const online = Object.values(PaymentMethod).filter(
    (m) => m !== PaymentMethod.COD && m !== PaymentMethod.GIFT_CARD,
  );

  it.each(online)('%s opens the test page and is paid only after approval', async (method) => {
    const adapter = dummy.getAdapter(method);
    const { redirectUrl, providerRef } = await adapter.initiate(request);
    expect(redirectUrl).toMatch(/^https:\/\/shop\.test\/test-payment\?/);
    // The customer app would close the page at once if the link looked like a gateway's answer
    expect(redirectUrl).not.toMatch(/checkout\/payment|success|pidx=|data=|fail|cancel/);

    // Abandoned: this is what the unpaid-order check sees
    expect((await adapter.verify(providerRef, '1555.00')).verified).toBe(false);
    const paid = [
      { dummy_status: 'PAID' },
      { callbackUrl: 'https://shop.test/checkout/payment/khalti/callback?dummy_status=PAID' },
    ];
    for (const payload of paid) {
      expect((await adapter.verify(providerRef, '1555.00', payload)).verified).toBe(true);
    }
    const refund = await adapter.initiateRefund!({
      providerRef,
      amount: '10.00',
      refundId: 'r',
      reason: 'x',
    });
    expect(refund.status).toBe('COMPLETED');
  });

  it('cannot be used once dummy mode is off', async () => {
    const { providerRef } = await dummy.getAdapter(PaymentMethod.ESEWA).initiate(request);
    const adapter = live.getAdapter(PaymentMethod.ESEWA);
    const res = await adapter.verify(providerRef, '1555.00', { dummy_status: 'PAID' });
    expect(res.verified).toBe(false);
    expect(live.canReuseSession(providerRef)).toBe(false);
    expect(dummy.canReuseSession(providerRef)).toBe(true);
    await expect(adapter.initiate(request)).rejects.toThrow('not configured');
  });

  it('never approves a real gateway reference', async () => {
    await expect(
      dummy.getAdapter(PaymentMethod.ESEWA).verify('real-ref', '1.00', { dummy_status: 'PAID' }),
    ).rejects.toThrow('not configured');
  });
});
