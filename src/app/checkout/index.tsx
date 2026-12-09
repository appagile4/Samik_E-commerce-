import { router } from 'expo-router';
import {
  Check,
  CheckCircle2,
  CreditCard,
  MapPin,
  Plus,
  ShieldCheck,
  Store,
  Truck,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { BadgePill, EmptyStateView, ErrorStateView } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import { useGetAddressesQuery } from '@/features/addresses/addressApi';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import { flattenCartItems, useGetCartQuery } from '@/features/cart/cartApi';
import {
  useGetActivePaymentGatewaysQuery,
  useGetCheckoutQuoteMutation,
  useInitiatePaymentMutation,
  usePlaceOrderMutation,
} from '@/features/checkout/checkoutApi';
import {
  CheckoutStep,
  resetCheckout,
  setCheckoutCouponCode,
  setCheckoutStep,
  setPendingPaymentSession,
  setSelectedPaymentMethod,
} from '@/features/checkout/checkoutSlice';
import { setSelectedAddressId } from '@/features/customer/customerSlice';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { BackendPaymentMethod, CheckoutQuoteResponse } from '@/types/api';
import { extractApiErrorMessage, formatNPR } from '@/utils/formatters';

const STEPS: { step: CheckoutStep; label: string }[] = [
  { step: 1, label: 'Address' },
  { step: 2, label: 'Summary' },
  { step: 3, label: 'Payment' },
  { step: 4, label: 'Review' },
];

const SUPPORTED_BACKEND_METHODS = new Set<BackendPaymentMethod>([
  'ESEWA',
  'KHALTI',
  'FONEPAY',
  'RAZORPAY',
  'COD',
]);

export default function CheckoutScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const { showToast } = useToast();

  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const selectedAddressId = useAppSelector((s) => s.customer.selectedAddressId);
  const { step, selectedPaymentMethod, couponCode } = useAppSelector((s) => s.checkout);
  const [couponDraft, setCouponDraft] = useState(couponCode || '');
  const [rawQuote, setQuote] = useState<CheckoutQuoteResponse | null>(null);
  const [rawQuoteError, setQuoteError] = useState<string | null>(null);

  const addressesQuery = useGetAddressesQuery(undefined, { skip: !isAuthenticated });
  const cartQuery = useGetCartQuery(undefined, { skip: !isAuthenticated });
  const gatewaysQuery = useGetActivePaymentGatewaysQuery();

  const [getQuote, { isLoading: quoting }] = useGetCheckoutQuoteMutation();
  const [placeOrder, { isLoading: placingOrder }] = usePlaceOrderMutation();
  const [initiatePayment, { isLoading: initiatingPayment }] = useInitiatePaymentMutation();

  const addresses = useMemo(() => addressesQuery.data || [], [addressesQuery.data]);
  const activeAddress = useMemo(
    () =>
      addresses.find((a) => a._id === selectedAddressId) ||
      addresses.find((a) => a.isDefault) ||
      addresses[0],
    [addresses, selectedAddressId],
  );

  const cartItems = flattenCartItems(cartQuery.data);
  const quote = isAuthenticated && activeAddress && cartItems.length > 0 ? rawQuote : null;
  const quoteError =
    isAuthenticated && activeAddress && cartItems.length > 0 ? rawQuoteError : null;

  // Sync live checkout quote cleanly against selected address & payment method
  useEffect(() => {
    if (!isAuthenticated || !activeAddress || cartItems.length === 0) {
      return;
    }

    let cancelled = false;
    // Avoid passing COD until quote confirms eligibility; query online provider first if unknown
    const safeMethod: BackendPaymentMethod =
      selectedPaymentMethod === 'COD' && !quote?.codEligibility?.codEligible
        ? 'ESEWA'
        : selectedPaymentMethod;

    void getQuote({
      customerLat: activeAddress.latitude,
      customerLng: activeAddress.longitude,
      deliveryZone: activeAddress.municipality,
      couponCode: couponCode || undefined,
      paymentMethod: safeMethod,
    })
      .unwrap()
      .then((res) => {
        if (cancelled) return;
        setQuoteError(null);
        setQuote(res);
        if (selectedPaymentMethod === 'COD' && !res.codEligibility.codEligible) {
          dispatch(setSelectedPaymentMethod(res.availablePaymentMethods[0] || 'ESEWA'));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQuoteError(extractApiErrorMessage(err, 'Checkout quote failed.'));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    isAuthenticated,
    activeAddress,
    cartItems.length,
    couponCode,
    selectedPaymentMethod,
    dispatch,
    getQuote,
    quote?.codEligibility?.codEligible,
  ]);

  const paymentOptions = useMemo(() => {
    const enabledGateways = (gatewaysQuery.data || [])
      .filter((g) => g.isEnabled && SUPPORTED_BACKEND_METHODS.has(g.provider as BackendPaymentMethod))
      .map((g) => ({
        method: g.provider as BackendPaymentMethod,
        title: g.displayName || g.provider,
        subtitle:
          g.mode === 'SANDBOX'
            ? 'Instant online payment (Sandbox mode)'
            : 'Verified instant online payment',
        eligible: true,
        reason: null as string | null,
      }));

    if (enabledGateways.length === 0) {
      for (const fallback of quote?.availablePaymentMethods || []) {
        if (fallback !== 'COD') {
          enabledGateways.push({
            method: fallback,
            title: fallback,
            subtitle: 'Verified marketplace online payment',
            eligible: true,
            reason: null,
          });
        }
      }
    }

    const codEligible = Boolean(quote?.codEligibility?.codEligible);
    enabledGateways.push({
      method: 'COD',
      title: 'Cash on Delivery (COD)',
      subtitle: codEligible
        ? 'Pay in cash or QR to rider upon handover (+Rs. 20 COD fee)'
        : 'Not eligible for this order',
      eligible: codEligible,
      reason: quote?.codEligibility?.userMessage || null,
    });

    return enabledGateways;
  }, [gatewaysQuery.data, quote]);

  if (!isAuthenticated) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <ScreenHeader title="Checkout" />
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<ShieldCheck size={26} color={colors.primary} />}
            title="Sign in to checkout"
            message="Customer orders and payment verification require an authenticated Samik_App account."
            actionLabel="Sign In"
            onAction={() => router.push({ pathname: '/auth/login', params: { redirect: '/checkout' } })}
          />
        </View>
      </View>
    );
  }

  if (!cartQuery.isLoading && cartItems.length === 0) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <ScreenHeader title="Checkout" />
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<Truck size={26} color={colors.primary} />}
            title="No items ready for checkout"
            message="Add items to your cart first before placing an order."
            actionLabel="Browse Products"
            onAction={() => router.replace('/products')}
          />
        </View>
      </View>
    );
  }

  const handlePlaceOrder = async () => {
    if (!activeAddress) {
      showToast('Please select or add a delivery address first.', 'error');
      dispatch(setCheckoutStep(1));
      return;
    }
    if (selectedPaymentMethod === 'COD' && !quote?.codEligibility?.codEligible) {
      showToast('Cash on Delivery is unavailable for this order. Pick an online method.', 'error');
      dispatch(setCheckoutStep(3));
      return;
    }

    try {
      const order = await placeOrder({
        paymentMethod: selectedPaymentMethod,
        couponCode: couponCode || undefined,
        shippingAddress: {
          fullName: activeAddress.fullName,
          phone: activeAddress.phone,
          province: activeAddress.province,
          district: activeAddress.district,
          municipality: activeAddress.municipality,
          wardNumber: activeAddress.wardNumber,
          street: activeAddress.street,
          houseNumber: activeAddress.houseNumber,
          landmark: activeAddress.landmark,
          latitude: activeAddress.latitude,
          longitude: activeAddress.longitude,
          deliveryInstructions: activeAddress.deliveryInstructions,
        },
      }).unwrap();

      if (selectedPaymentMethod === 'COD') {
        await initiatePayment({ orderId: order.id, provider: 'COD' }).catch(() => undefined);
        dispatch(resetCheckout());
        showToast('Order placed with Cash on Delivery!', 'success');
        router.replace({
          pathname: '/orders/success',
          params: { orderId: order.id },
        });
        return;
      }

      const init = await initiatePayment({
        orderId: order.id,
        provider: selectedPaymentMethod,
      }).unwrap();

      dispatch(
        setPendingPaymentSession({
          orderId: order.id,
          paymentId: init.paymentId,
        }),
      );
      router.replace({
        pathname: '/checkout/payment',
        params: {
          orderId: order.id,
          paymentId: init.paymentId,
          provider: init.provider || selectedPaymentMethod,
          redirectUrl: init.redirectUrl || '',
          providerRef: init.providerRef || '',
          formFieldsJson: init.formFields ? JSON.stringify(init.formFields) : '',
        },
      });
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Order placement failed.'), 'error');
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Secure Checkout" subtitle="Verified prices, shipping & payment" />

      {/* 4-Step Progress Bar */}
      <View
        style={[
          styles.stepperBar,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        {STEPS.map((s) => {
          const active = step === s.step;
          const completed = step > s.step;
          return (
            <Pressable
              key={s.step}
              onPress={() => {
                if (s.step <= step) dispatch(setCheckoutStep(s.step));
              }}
              style={styles.stepSlot}
            >
              <View
                style={[
                  styles.stepCircle,
                  {
                    backgroundColor: active
                      ? colors.primary
                      : completed
                        ? colors.success
                        : colors.surfaceMuted,
                  },
                ]}
              >
                {completed ? (
                  <Check size={12} color="#FFFFFF" />
                ) : (
                  <Text
                    style={{
                      color: active ? '#FFFFFF' : colors.textSecondary,
                      fontSize: 11,
                      fontWeight: '800',
                    }}
                  >
                    {s.step}
                  </Text>
                )}
              </View>
              <Text
                style={{
                  color: active ? colors.primary : completed ? colors.success : colors.textMuted,
                  fontSize: 11,
                  fontWeight: active ? '800' : '600',
                }}
              >
                {s.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {quoteError ? <ErrorStateView title="Quote Validation" message={quoteError} /> : null}

        {/* STEP 1: DELIVERY ADDRESS */}
        {step === 1 ? (
          <View style={styles.stepPane}>
            <View style={styles.rowBetween}>
              <Text style={[styles.paneTitle, { color: colors.text }]}>Select Delivery Address</Text>
              <ShopixoButton
                title="Add Address"
                size="sm"
                variant="soft"
                icon={<Plus size={14} color={colors.primary} />}
                onPress={() => router.push('/addresses/form')}
              />
            </View>

            {addresses.length === 0 ? (
              <EmptyStateView
                icon={<MapPin size={24} color={colors.primary} />}
                title="No saved delivery address"
                message="Add a recipient address so backend can calculate exact delivery fee and COD availability."
                actionLabel="Add Address Now"
                onAction={() => router.push('/addresses/form')}
              />
            ) : (
              addresses.map((addr) => {
                const chosen = activeAddress?._id === addr._id;
                return (
                  <Pressable
                    key={addr._id}
                    onPress={() => dispatch(setSelectedAddressId(addr._id))}
                    style={[
                      styles.selectCard,
                      shadows.card,
                      {
                        backgroundColor: colors.surface,
                        borderColor: chosen ? colors.primary : colors.border,
                        borderWidth: chosen ? 1.8 : 1,
                        borderRadius: radii.md,
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <View style={styles.inline}>
                        <MapPin size={16} color={chosen ? colors.primary : colors.textMuted} />
                        <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '800' }}>
                          {addr.fullName}
                        </Text>
                        <BadgePill label={addr.label} tone="neutral" />
                      </View>
                      {chosen ? <CheckCircle2 size={18} color={colors.primary} /> : null}
                    </View>
                    <Text style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 }}>
                      {addr.street}, Ward {addr.wardNumber}, {addr.municipality}, {addr.district},{' '}
                      {addr.province}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>{addr.phone}</Text>
                  </Pressable>
                );
              })
            )}
          </View>
        ) : null}

        {/* STEP 2: ORDER SUMMARY & SELLER BREAKDOWN */}
        {step === 2 ? (
          <View style={styles.stepPane}>
            <Text style={[styles.paneTitle, { color: colors.text }]}>
              Seller-Wise Order Summary
            </Text>

            {(quote?.suborders || []).map((sub, idx) => (
              <View
                key={`${sub.vendorId}-${sub.storeId}`}
                style={[
                  styles.selectCard,
                  { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1 },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.inline}>
                    <Store size={15} color={colors.primary} />
                    <Text style={{ color: colors.text, fontWeight: '800', fontSize: 13.5 }}>
                      Shipment #{idx + 1}
                    </Text>
                  </View>
                  <BadgePill label={`${sub.distanceKm.toFixed(1)} km road`} tone="primary" />
                </View>

                {sub.items.map((item) => (
                  <View key={`${item.variantId}-${item.storeId}`} style={styles.rowBetween}>
                    <Text style={{ color: colors.textSecondary, fontSize: 12.5, flex: 1 }} numberOfLines={1}>
                      {item.quantity} × {item.productTitle} ({item.variantLabel})
                    </Text>
                    <Text style={{ color: colors.text, fontSize: 12.5, fontWeight: '700' }}>
                      {formatNPR(item.unitSellingPrice * item.quantity)}
                    </Text>
                  </View>
                ))}

                <View style={[styles.subFeeLine, { borderTopColor: colors.border }]}>
                  <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                    Delivery: {formatNPR(sub.deliveryFee)} · Packing: {formatNPR(sub.packagingFee)}
                  </Text>
                  <Text style={{ color: colors.text, fontSize: 12.5, fontWeight: '800' }}>
                    Sub: {formatNPR(sub.subtotalAmount)}
                  </Text>
                </View>
              </View>
            ))}

            <View
              style={[
                styles.selectCard,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1 },
              ]}
            >
              <Text style={{ color: colors.text, fontSize: 14, fontWeight: '800' }}>
                Promo Coupon
              </Text>
              <View style={styles.inline}>
                <ShopixoInput
                  value={couponDraft}
                  onChangeText={setCouponDraft}
                  placeholder="Enter code"
                  autoCapitalize="characters"
                  containerStyle={{ flex: 1 }}
                />
                <ShopixoButton
                  title="Apply"
                  size="md"
                  loading={quoting}
                  onPress={() => dispatch(setCheckoutCouponCode(couponDraft))}
                />
              </View>
            </View>
          </View>
        ) : null}

        {/* STEP 3: PAYMENT METHOD */}
        {step === 3 ? (
          <View style={styles.stepPane}>
            <Text style={[styles.paneTitle, { color: colors.text }]}>Choose Payment Method</Text>
            {paymentOptions.map((opt) => {
              const selected = selectedPaymentMethod === opt.method;
              return (
                <Pressable
                  key={opt.method}
                  disabled={!opt.eligible}
                  onPress={() => dispatch(setSelectedPaymentMethod(opt.method))}
                  style={[
                    styles.selectCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: selected ? colors.primary : colors.border,
                      borderWidth: selected ? 1.8 : 1,
                      borderRadius: radii.md,
                      opacity: opt.eligible ? 1 : 0.55,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <View style={styles.inline}>
                      <CreditCard size={17} color={selected ? colors.primary : colors.textSecondary} />
                      <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '800' }}>
                        {opt.title}
                      </Text>
                    </View>
                    {selected ? <CheckCircle2 size={18} color={colors.primary} /> : null}
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{opt.subtitle}</Text>
                  {opt.reason ? (
                    <Text style={{ color: colors.warning, fontSize: 11.5, fontWeight: '700' }}>
                      {opt.reason}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* STEP 4: REVIEW & PLACE ORDER */}
        {step === 4 && quote ? (
          <View style={styles.stepPane}>
            <Text style={[styles.paneTitle, { color: colors.text }]}>
              Review &amp; Confirm Order
            </Text>

            {activeAddress ? (
              <View
                style={[
                  styles.selectCard,
                  { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1 },
                ]}
              >
                <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '800' }}>
                  DELIVERING TO
                </Text>
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: '800' }}>
                  {activeAddress.fullName} · {activeAddress.phone}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>
                  {activeAddress.street}, Ward {activeAddress.wardNumber}, {activeAddress.municipality},{' '}
                  {activeAddress.province}
                </Text>
              </View>
            ) : null}

            <View
              style={[
                styles.selectCard,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1 },
              ]}
            >
              <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '800', marginBottom: 4 }}>
                Final Amount Breakdown ({quote.currency})
              </Text>
              <PriceLine label="Items Subtotal" value={formatNPR(quote.breakdown.productSubtotal)} />
              <PriceLine label="Product Discount" value={`-${formatNPR(quote.breakdown.productDiscount)}`} accent={colors.success} />
              {Number(quote.breakdown.couponDiscount) > 0 ? (
                <PriceLine label={`Coupon (${quote.breakdown.couponCode})`} value={`-${formatNPR(quote.breakdown.couponDiscount)}`} accent={colors.success} />
              ) : null}
              <PriceLine label="Delivery Charges" value={formatNPR(quote.breakdown.deliveryFee)} />
              <PriceLine label="Packaging Fee" value={formatNPR(quote.breakdown.packagingFee)} />
              <PriceLine label="Platform Service Fee" value={formatNPR(quote.breakdown.platformServiceFee)} />
              <PriceLine label="Tax Amount" value={formatNPR(quote.breakdown.taxAmount)} />
              {Number(quote.breakdown.codFee) > 0 ? (
                <PriceLine label="COD Handling Fee" value={formatNPR(quote.breakdown.codFee)} />
              ) : null}
              <View style={[styles.totalDivider, { borderTopColor: colors.border }]}>
                <Text style={{ color: colors.text, fontSize: 15.5, fontWeight: '900' }}>
                  Total Payable ({selectedPaymentMethod})
                </Text>
                <Text style={{ color: colors.primary, fontSize: 18, fontWeight: '900' }}>
                  {formatNPR(quote.breakdown.finalPayableAmount)}
                </Text>
              </View>
            </View>
          </View>
        ) : null}
      </ScrollView>

      {/* Bottom Navigation Bar */}
      <View
        style={[
          styles.footer,
          shadows.floating,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        {step > 1 ? (
          <ShopixoButton
            title="Back"
            variant="outline"
            size="lg"
            style={{ flex: 1 }}
            onPress={() => dispatch(setCheckoutStep((step - 1) as CheckoutStep))}
          />
        ) : null}

        {step < 4 ? (
          <ShopixoButton
            title={
              step === 1
                ? 'Continue to Summary'
                : step === 2
                  ? 'Choose Payment'
                  : 'Review Order'
            }
            size="lg"
            disabled={step === 1 && !activeAddress}
            loading={quoting}
            style={{ flex: 2 }}
            onPress={() => dispatch(setCheckoutStep((step + 1) as CheckoutStep))}
          />
        ) : (
          <ShopixoButton
            title={
              selectedPaymentMethod === 'COD'
                ? 'Place COD Order'
                : `Pay via ${selectedPaymentMethod}`
            }
            variant="accent"
            size="lg"
            loading={placingOrder || initiatingPayment}
            disabled={!quote}
            style={{ flex: 2 }}
            onPress={() => void handlePlaceOrder()}
          />
        )}
      </View>
    </View>
  );
}

function PriceLine({ label, value, accent }: { label: string; value: string; accent?: string }) {
  const { colors } = useThemeTokens();
  return (
    <View style={styles.rowBetween}>
      <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: accent || colors.text, fontSize: 13, fontWeight: '700' }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  stepperBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  stepSlot: { flex: 1, alignItems: 'center', gap: 4 },
  stepCircle: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 16, gap: 14, paddingBottom: 30 },
  stepPane: { gap: 12 },
  paneTitle: { fontSize: 16.5, fontWeight: '800' },
  selectCard: { padding: 14, gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  subFeeLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    marginTop: 4,
  },
  totalDivider: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 4,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
});
