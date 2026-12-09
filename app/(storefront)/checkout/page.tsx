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
import { formatNpr, NEPAL_PROVINCES } from '@/lib/utils';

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

  // Nepal shipping address fields (pre-populated with selected hub GPS coordinates)
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '+9779801234567');
  const [province, setProvince] = useState<string>('Bagmati');
  const [district, setDistrict] = useState<string>(deliveryZone.district);
  const [municipality, setMunicipality] = useState('Kathmandu Metropolitan City');
  const [wardNumber, setWardNumber] = useState(10);
  const [street, setStreet] = useState('New Baneshwor Marg');
  const [landmark, setLandmark] = useState('');
  const [latitude, setLatitude] = useState(deliveryZone.lat);
  const [longitude, setLongitude] = useState(deliveryZone.lng);

  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  const addressesQuery = useQuery({
    queryKey: ['addresses', user?.id],
    queryFn: () => apiRequest<CustomerAddress[]>('/addresses'),
    enabled: Boolean(user),
  });

  const quoteQuery = useQuery({
    queryKey: ['checkout-quote', user?.id, latitude, longitude, district, appliedCoupon, paymentMethod],
    queryFn: () =>
      apiRequest<CheckoutQuoteResponse>('/checkout/quote', {
        method: 'POST',
        body: JSON.stringify({
          customerLat: Number(latitude),
          customerLng: Number(longitude),
          deliveryZone: district,
          couponCode: appliedCoupon || undefined,
          paymentMethod: paymentMethod === 'COD' ? 'ESEWA' : paymentMethod,
        }),
      }),
    enabled: Boolean(user),
  });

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
  const codAllowed = quote?.codEligibility.codEligible ?? false;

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
            fullName,
            phone,
            province,
            district,
            municipality,
            wardNumber: Number(wardNumber),
            street,
            landmark: landmark || undefined,
            latitude: Number(latitude),
            longitude: Number(longitude),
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
              <CardHeader title="Saved Nepal Addresses" />
              <CardBody className="grid gap-3 sm:grid-cols-2">
                {addressesQuery.data!.map((addr) => (
                  <button
                    key={addr._id}
                    type="button"
                    onClick={() => {
                      setFullName(addr.fullName);
                      setPhone(addr.phone);
                      setProvince(addr.province);
                      setDistrict(addr.district);
                      setMunicipality(addr.municipality);
                      setWardNumber(addr.wardNumber);
                      setStreet(addr.street);
                      setLandmark(addr.landmark || '');
                      setLatitude(addr.latitude);
                      setLongitude(addr.longitude);
                    }}
                    className="rounded-md border border-[var(--border-hairline)] p-3 text-left text-xs hover:border-[var(--brand-crimson)]"
                  >
                    <p className="font-bold">{addr.fullName} ({addr.label})</p>
                    <p className="mt-1 text-[var(--ink-secondary)]">
                      {addr.street}, Ward {addr.wardNumber}, {addr.municipality}, {addr.district}
                    </p>
                  </button>
                ))}
              </CardBody>
            </Card>
          )}

          {/* Nepal Delivery Address Form */}
          <Card>
            <CardHeader
              title="Delivery Address (Nepal)"
              subtitle="Used for road-distance calculation and hyperlocal dispatch"
              action={<MapPin className="h-4 w-4 text-[var(--brand-crimson)]" />}
            />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Recipient Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
              <Input
                label="Nepal Phone (+977)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                  Province
                </label>
                <select
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="h-10 w-full rounded-md border border-[var(--border-hairline)] bg-white px-3 text-sm"
                >
                  {NEPAL_PROVINCES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <Input
                label="District"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                required
              />
              <Input
                label="Municipality / Rural Municipality"
                value={municipality}
                onChange={(e) => setMunicipality(e.target.value)}
                required
              />
              <Input
                label="Ward Number"
                type="number"
                min={1}
                max={35}
                value={wardNumber}
                onChange={(e) => setWardNumber(Number(e.target.value))}
                required
              />
              <Input
                label="Street / Tole"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                required
              />
              <Input
                label="Landmark (Optional)"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
              />
              <Input
                label="GPS Latitude"
                type="number"
                step="0.0001"
                value={latitude}
                onChange={(e) => setLatitude(Number(e.target.value))}
                required
              />
              <Input
                label="GPS Longitude"
                type="number"
                step="0.0001"
                value={longitude}
                onChange={(e) => setLongitude(Number(e.target.value))}
                required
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
                <ErrorState
                  title="Quote unavailable"
                  message={(quoteQuery.error as Error).message}
                  onRetry={() => void quoteQuery.refetch()}
                />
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

                  <Button variant="accent" type="submit" fullWidth size="lg" loading={placing}>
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
