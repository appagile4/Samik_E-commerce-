const ACTIVE_PAYMENT_KEY = 'shopixo_active_payment';

export interface GatewaySession {
  paymentId?: string;
  providerRef?: string;
  redirectUrl?: string;
  formFields?: Record<string, string>;
}

/**
 * Sends the shopper to the payment provider. eSewa and Fonepay only accept a posted form, Khalti a
 * plain link. Returns false when the provider gave no page to open.
 */
export function openPaymentGateway(session: GatewaySession): boolean {
  if (!session.redirectUrl || !/^https?:\/\//i.test(session.redirectUrl)) return false;
  // eSewa's failure page does not say which payment it was for
  if (session.paymentId) window.sessionStorage.setItem(ACTIVE_PAYMENT_KEY, session.paymentId);

  if (session.providerRef?.startsWith('DUMMY-')) {
    // Our own test page: stay on this site even if the server has another address configured
    const { pathname, search } = new URL(session.redirectUrl);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`${pathname}${search}`);
    return true;
  }

  const fields = Object.entries(session.formFields ?? {});
  if (fields.length === 0) {
    window.location.assign(session.redirectUrl);
    return true;
  }
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = session.redirectUrl;
  form.hidden = true;
  for (const [name, value] of fields) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = String(value);
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
  return true;
}

/** Reads which payment the provider is returning from, and everything it sent along. */
export function readGatewayReturn(search: string): {
  paymentId: string | null;
  payload: Record<string, unknown>;
} {
  const payload: Record<string, unknown> = Object.fromEntries(new URLSearchParams(search));
  if (typeof payload.data === 'string') {
    try {
      // "+" in the base64 text arrives as a space
      const base64 = payload.data.replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/');
      Object.assign(payload, JSON.parse(window.atob(base64)) as Record<string, unknown>);
    } catch {
      // not eSewa's format; the server asks the provider itself anyway
    }
  }
  const fromUrl = payload.transaction_uuid || payload.purchase_order_id || payload.PRN;
  return {
    paymentId: fromUrl ? String(fromUrl) : window.sessionStorage.getItem(ACTIVE_PAYMENT_KEY),
    payload,
  };
}
