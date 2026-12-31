'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, CreditCard, MapPin, Truck } from 'lucide-react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import type { CheckoutQuoteResponse, CustomerAddress } from '@/lib/types';
import { openPaymentGateway } from '@/lib/payment-gateway';
import { formatNpr, resolveDeliveryHubFromPinCode } from '@/lib/utils';
import {
  formatAddressTypeLabel,
  normalizeAddressTypeOption,
  SimpleDeliveryAddressFields,
  type SimpleAddressFormValue,
} from '@/components/address/SimpleDeliveryAddressFields';

import {
  useGetActiveGatewaysQuery,
  useInitiatePaymentMutation,
} from '@/store/platformApi';

type CheckoutPaymentOption =
  | 'ESEWA'
  | 'KHALTI'
  | 'FONEPAY'
  | 'RAZORPAY'
  | 'CASHFREE'
  | 'PAYU'
  | 'UPI'
  | 'CREDIT_CARD'
  | 'DEBIT_CARD'
  | 'NET_BANKING'
  | 'COD';

function CheckoutPageContent() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, deliveryZone } = useAppContext();

  const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentOption>('ESEWA');
  const gatewaysQuery = useGetActiveGatewaysQuery();
  const [initiatePayment] = useInitiatePaymentMutation();
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');

  const [addressForm, setAddressForm] = useState<SimpleAddressFormValue>(() => ({
    fullName: user?.fullName || '',
    phone: user?.phone || '',
    street: '',
    pinCode: '',
    landmark: '',
    addressType: 'HOME',
  }));
  const [selectedSavedCoords, setSelectedSavedCoords] = useState<{
    province?: string;
    district?: string;
    municipality?: string;
    wardNumber?: number;
    latitude?: number;
    longitude?: number;
  } | null>(null);

  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  const activeHub = resolveDeliveryHubFromPinCode(addressForm.pinCode, deliveryZone);
  const quoteLat = selectedSavedCoords?.latitude ?? activeHub.lat;
  const quoteLng = selectedSavedCoords?.longitude ?? activeHub.lng;
  const quoteDistrict = selectedSavedCoords?.district ?? activeHub.district;

  const addressesQuery = useQuery({
    queryKey: ['addresses', user?.id],
    queryFn: () => apiRequest<CustomerAddress[]>('/addresses'),
    enabled: Boolean(user),
  });

  const fetchQuote = (method: string) =>
    apiRequest<CheckoutQuoteResponse>('/checkout/quote', {
      method: 'POST',
      body: JSON.stringify({
        customerLat: Number(quoteLat),
        customerLng: Number(quoteLng),
        deliveryZone: quoteDistrict,
        couponCode: appliedCoupon || undefined,
        paymentMethod: method,
      }),
    });
  const quoteKey = ['checkout-quote', user?.id, quoteLat, quoteLng, quoteDistrict, appliedCoupon];

  // The server refuses a COD quote when COD is not allowed, so the first quote is an online one. It
  // says whether COD is possible; only then is the COD price (with its fee) asked for.
  const isCod = paymentMethod === 'COD';
  const onlineQuoteQuery = useQuery({
    queryKey: [...quoteKey, isCod ? 'ESEWA' : paymentMethod],
    queryFn: () => fetchQuote(isCod ? 'ESEWA' : paymentMethod),
    enabled: Boolean(user),
  });
  const codAllowed = onlineQuoteQuery.data?.codEligibility.codEligible ?? false;
  const codQuoteQuery = useQuery({
    queryKey: [...quoteKey, 'COD'],
    queryFn: () => fetchQuote('COD'),
    enabled: Boolean(user) && isCod && codAllowed,
  });
  const quoteQuery = isCod && codAllowed ? codQuoteQuery : onlineQuoteQuery;

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <EmptyState
          title="Sign in required for checkout"
          description="Authenticate with Google or Email before placing your multi-vendor order."
          actionLabel="Sign In"
          onAction={() => router.push('/auth')}
        />
      </div>
    );
  }

  const quote = quoteQuery.data;

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlacing(true);
    setOrderError(null);
    try {
      const order = await apiRequest<{ id: string; orderNumber: string }>('/orders', {
        method: 'POST',
        body: JSON.stringify({
          paymentMethod,
          couponCode: appliedCoupon || undefined,
          shippingAddress: {
            fullName: addressForm.fullName.trim(),
            phone: addressForm.phone.trim(),
            street: addressForm.street.trim(),
            pinCode: addressForm.pinCode.trim(),
            landmark: addressForm.landmark.trim() || undefined,
            addressType: addressForm.addressType,
            label: addressForm.addressType,
            province: selectedSavedCoords?.province || activeHub.province,
            district: selectedSavedCoords?.district || activeHub.district,
            municipality: selectedSavedCoords?.municipality || `PIN ${addressForm.pinCode.trim()}`,
            wardNumber: selectedSavedCoords?.wardNumber ?? 1,
            latitude: Number(quoteLat),
            longitude: Number(quoteLng),
          },
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['cart'] });
      await queryClient.invalidateQueries({ queryKey: ['orders'] });
      if (paymentMethod !== 'COD') {
        try {
          const payInit = await initiatePayment({
            orderId: order.id,
            provider: paymentMethod,
          }).unwrap();
          const pId = payInit.paymentId || payInit.id;
          if (openPaymentGateway({ ...payInit, paymentId: pId })) return;
          if (pId) {
            router.push(`/checkout/payment/${encodeURIComponent(pId)}`);
            return;
          }
        } catch (payErr) {
          const payMsg =
            (payErr as { data?: { message?: string } })?.data?.message ||
            'Order placed; online gateway initiation requires merchant credentials.';
          router.push(
            `/orders?created=${encodeURIComponent(order.orderNumber)}&payment_notice=${encodeURIComponent(payMsg)}`,
          );
          return;
        }
      }
      router.push(`/orders?created=${encodeURIComponent(order.orderNumber)}`);
    } catch (err) {
      setOrderError(err instanceof ApiClientError ? err.message : 'Checkout failed');
    } finally {
      setPlacing(false);
    }
  };

  return (
    <form onSubmit={handlePlaceOrder} className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4">
        <h1 className="text-2xl font-bold">Multi-Vendor Checkout</h1>
        <p className="text-xs text-[var(--ink-secondary)]">
          All amounts and Nepal COD rules (max 10 km / NPR 5,000) are calculated on the backend
        </p>
      </div>

      {orderError && <ErrorState title="Checkout could not complete" message={orderError} />}

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          {/* Saved Addresses Quick Fill */}
          {(addressesQuery.data?.length ?? 0) > 0 && (
            <Card>
              <CardHeader title="Saved Addresses" />
              <CardBody className="grid gap-3 sm:grid-cols-2">
                {addressesQuery.data!.map((addr) => (
                  <button
                    key={addr._id}
                    type="button"
                    onClick={() => {
                      const resolvedPin =
                        addr.pinCode ||
                        addr.houseNumber?.replace(/^PIN\s+/i, '') ||
                        '';
                      setAddressForm({
                        fullName: addr.fullName,
                        phone: addr.phone,
                        street: addr.street,
                        pinCode: resolvedPin,
                        landmark: addr.landmark || '',
                        addressType: normalizeAddressTypeOption(
                          addr.label || addr.addressType,
                        ),
                      });
                      setSelectedSavedCoords(
                        typeof addr.latitude === 'number' && typeof addr.longitude === 'number'
                          ? {
                              province: addr.province,
                              district: addr.district,
                              municipality: addr.municipality,
                              wardNumber: addr.wardNumber,
                              latitude: addr.latitude,
                              longitude: addr.longitude,
                            }
                          : null,
                      );
                    }}
                    className="rounded-md border border-[var(--border-hairline)] p-3 text-left text-xs hover:border-[var(--brand-crimson)]"
                  >
                    <p className="font-bold">
                      {addr.fullName} ({formatAddressTypeLabel(addr.label || addr.addressType)})
                    </p>
                    <p className="mt-1 text-[var(--ink-secondary)]">
                      {addr.street}
                      {addr.pinCode ? ` · Pincode ${addr.pinCode}` : ''}
                      {addr.landmark ? ` (Near ${addr.landmark})` : ''}
                    </p>
                  </button>
                ))}
              </CardBody>
            </Card>
          )}

          {/* Delivery Address Form */}
          <Card>
            <CardHeader
              title="Delivery Address"
              subtitle="Enter your name, mobile number, address, pincode, landmark & address type"
              action={<MapPin className="h-4 w-4 text-[var(--brand-crimson)]" />}
            />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <SimpleDeliveryAddressFields
                value={addressForm}
                onChange={(patch) => {
                  if (patch.pinCode !== undefined) {
                    setSelectedSavedCoords(null);
                  }
                  setAddressForm((prev) => ({ ...prev, ...patch }));
                }}
              />
            </CardBody>
          </Card>

          {/* Payment Method Selection */}
          <Card>
            <CardHeader
              title="Payment Method"
              subtitle="Select an online Nepal gateway or eligible Cash on Delivery"
              action={<CreditCard className="h-4 w-4 text-[var(--ink-secondary)]" />}
            />
            <CardBody className="space-y-4">
              {quote && !codAllowed && (
                <div className="rounded-md border border-[#f3d9a4] bg-[var(--warn-amber-soft)] p-3.5 text-xs text-[#78350f]">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        {quote.codEligibility.userMessage ||
                          'Cash on Delivery is not available for this order. Please select an online payment method.'}
                      </p>
                      <ul className="mt-1 list-disc pl-4 space-y-0.5">
                        {quote.codEligibility.reasons.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                {(() => {
                  const enabledProviders = (gatewaysQuery.data ?? [])
                    .filter((g) => g.isEnabled && g.provider !== 'COD')
                    .map((g) => g.provider as CheckoutPaymentOption);
                  const options: CheckoutPaymentOption[] = Array.from(
                    new Set<CheckoutPaymentOption>([
                      ...(enabledProviders.length > 0
                        ? enabledProviders
                        : (['ESEWA', 'KHALTI', 'FONEPAY', 'RAZORPAY'] as CheckoutPaymentOption[])),
                      'UPI',
                      'CREDIT_CARD',
                      'DEBIT_CARD',
                      'NET_BANKING',
                      'COD',
                    ]),
                  );
                  return options;
                })().map((method) => {
                  const disabled = method === 'COD' && !codAllowed;
                  const active = paymentMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      disabled={disabled}
                      onClick={() => setPaymentMethod(method)}
                      className={`flex items-center justify-between rounded-md border p-3.5 text-left text-sm transition-colors ${
                        active
                          ? 'border-[var(--brand-crimson)] bg-[var(--brand-crimson-soft)]'
                          : 'border-[var(--border-hairline)] bg-white hover:bg-[var(--surface-muted)]'
                      } disabled:opacity-45 disabled:cursor-not-allowed`}
                    >
                      <div>
                        <p className="font-bold text-[var(--ink-primary)]">
                          {method === 'COD' ? 'Cash on Delivery (COD)' : method.replace(/_/g, ' ')}
                        </p>
                        <p className="text-[11px] text-[var(--ink-secondary)]">
                          {method === 'COD'
                            ? codAllowed
                              ? 'Pay cash / UPI at delivery OTP verification'
                              : 'Unavailable for this order'
                            : 'Online gateway & instant server verification'}
                        </p>
                      </div>
                      {active && <CheckCircle2 className="h-4 w-4 text-[var(--brand-crimson)]" />}
                    </button>
                  );
                })}
              </div>
            </CardBody>
          </Card>
        </div>

        {/* Backend Authoritative Pricing Breakdown */}
        <div className="space-y-4">
          <Card>
            <CardHeader title="Coupon & Promotion" />
            <CardBody className="flex gap-2">
              <div className="flex-1">
                <Input
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="Enter coupon code"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAppliedCoupon(couponCode.trim())}
              >
                Apply
              </Button>
              {appliedCoupon && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setCouponCode('');
                    setAppliedCoupon('');
                  }}
                >
                  Remove
                </Button>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Order Pricing Breakdown"
              subtitle="Authoritative server calculation"
              action={<Badge tone="neutral">NPR</Badge>}
            />
            <CardBody className="space-y-3">
              {quoteQuery.isLoading ? (
                <Skeleton className="h-44 w-full" />
              ) : quoteQuery.isError ? (
                <div className="space-y-3">
                  <ErrorState
                    title={appliedCoupon ? `Could not apply ${appliedCoupon}` : 'Quote unavailable'}
                    message={(quoteQuery.error as Error).message}
                    onRetry={() => void quoteQuery.refetch()}
                  />
                  {quoteQuery.error instanceof ApiClientError &&
                    ['CART_ITEM_UNAVAILABLE', 'DELIVERY_TOO_FAR'].includes(
                      quoteQuery.error.errorCode,
                    ) && (
                      <Button
                        type="button"
                        variant="outline"
                        fullWidth
                        onClick={() => router.push('/cart')}
                      >
                        Go to Cart
                      </Button>
                    )}
                </div>
              ) : quote ? (
                <>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-secondary)]">Product Subtotal</span>
                      <span className="font-semibold tabular-nums">
                        {formatNpr(quote.breakdown.productSubtotal)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-secondary)]">Coupon Discount</span>
                      <span className="font-semibold text-[var(--trust-emerald)] tabular-nums">
                        -{formatNpr(quote.breakdown.couponDiscount)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-secondary)]">
                        Delivery Fee ({quote.suborders.length} shipment(s))
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatNpr(quote.breakdown.deliveryFee)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-secondary)]">Packaging Fee</span>
                      <span className="font-semibold tabular-nums">
                        {formatNpr(quote.breakdown.packagingFee)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-secondary)]">Platform Service Fee</span>
                      <span className="font-semibold tabular-nums">
                        {formatNpr(quote.breakdown.platformServiceFee)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-secondary)]">Applicable Tax / VAT</span>
                      <span className="font-semibold tabular-nums">
                        {formatNpr(quote.breakdown.taxAmount)}
                      </span>
                    </div>
                    {paymentMethod === 'COD' && codAllowed && (
                      <div className="flex justify-between">
                        <span className="text-[var(--ink-secondary)]">COD Fee</span>
                        <span className="font-semibold tabular-nums">
                          {formatNpr(quote.breakdown.codFee)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-[var(--border-hairline)] pt-3 flex items-center justify-between">
                    <span className="text-sm font-bold">Total Payable</span>
                    <span className="text-lg font-extrabold tabular-nums text-[#1A46B2]">
                      {formatNpr(quote.breakdown.finalPayableAmount)}
                    </span>
                  </div>

                  <Button
                    variant="accent"
                    type="submit"
                    fullWidth
                    size="lg"
                    loading={placing}
                    disabled={isCod && !codAllowed}
                  >
                    <Truck className="h-4 w-4" />
                    Place Order ({paymentMethod})
                  </Button>
                </>
              ) : null}
            </CardBody>
          </Card>
        </div>
      </div>
    </form>
  );
}

export default function CheckoutPage() {
  return (
    <RoleRouteGuard
      portal="CUSTOMER"
      portalLabel="Customer"
      loginHref="/customer/login"
      registerHref="/customer/register"
      registerLabel="Create Customer Account"
    >
      <CheckoutPageContent />
    </RoleRouteGuard>
  );
}
