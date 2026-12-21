import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  Minus,
  Package,
  Plus,
  ShoppingCart,
  Tag,
  TicketPercent,
  Trash2,
  Truck,
  X,
} from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { LocationSelectorSheet } from '@/components/common/LocationSelectorSheet';
import { EmptyStateView, ErrorStateView } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import { OrderCardSkeleton } from '@/components/skeletons/ShimmerBox';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import {
  flattenCartItems,
  useAddCartItemMutation,
  useClearCartMutation,
  useGetCartQuery,
  useGetPublicPromotionsQuery,
  useRemoveCartItemMutation,
  useUpdateCartItemQtyMutation,
} from '@/features/cart/cartApi';
import {
  getCartItemKey,
  removeSavedForLater,
  saveItemForLater,
  setAppliedCouponCode,
} from '@/features/cart/cartSlice';
import {
  useGetPublicBrandsQuery,
  useGetPublicProductDetailQuery,
  useGetPublicStoresQuery,
} from '@/features/catalog/catalogApi';
import { useGetCheckoutQuoteMutation } from '@/features/checkout/checkoutApi';
import { useToggleServerWishlistMutation } from '@/features/wishlist/wishlistApi';
import { toggleLocalWishlist } from '@/features/wishlist/wishlistSlice';
import { useDeliveryLocation } from '@/hooks/useDeliveryLocation';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { CartItem, CheckoutQuoteResponse } from '@/types/api';
import { calcDiscountPercentage, extractApiErrorMessage, formatNPR } from '@/utils/formatters';

interface ShoppingCartViewProps {
  showBack?: boolean;
}

export function ShoppingCartView({ showBack = true }: ShoppingCartViewProps) {
  const { colors, radii, shadows } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const { showToast } = useToast();
  const location = useDeliveryLocation();

  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { deselectedItemKeys, savedForLater, appliedCouponCode } = useAppSelector((s) => s.cartUi);
  const [couponInput, setCouponInput] = useState(appliedCouponCode || '');
  const [locationSheetVisible, setLocationSheetVisible] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [rawQuote, setQuoteData] = useState<CheckoutQuoteResponse | null>(null);
  const [quotedSignature, setQuotedSignature] = useState('');
  const [rawQuoteError, setQuoteError] = useState<string | null>(null);
  const hasQuotedRef = useRef(false);

  const cartQuery = useGetCartQuery(undefined, { skip: !isAuthenticated });
  const storesQuery = useGetPublicStoresQuery({ page: 1, limit: 50 });
  const brandsQuery = useGetPublicBrandsQuery();
  const promotionsQuery = useGetPublicPromotionsQuery();
  const [updateCartQty] = useUpdateCartItemQtyMutation();
  const [removeCartItem] = useRemoveCartItemMutation();
  const [addToCart] = useAddCartItemMutation();
  const [clearCart, { isLoading: clearing }] = useClearCartMutation();
  const [toggleWishlist] = useToggleServerWishlistMutation();
  const [getQuote, { isLoading: quoting }] = useGetCheckoutQuoteMutation();

  const allItems = useMemo(() => flattenCartItems(cartQuery.data), [cartQuery.data]);
  const totalUnitsCount = useMemo(
    () => allItems.reduce((sum, item) => sum + item.quantity, 0),
    [allItems],
  );
  const cartSignature = useMemo(
    () => allItems.map((item) => `${getCartItemKey(item)}:${item.quantity}`).join('|'),
    [allItems],
  );

  const storeNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of storesQuery.data?.items || []) {
      map.set(s._id, s.shopName);
      map.set(s.vendorId, s.shopName);
    }
    return map;
  }, [storesQuery.data]);

  const brandNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of brandsQuery.data || []) {
      map.set(b._id, b.name);
    }
    return map;
  }, [brandsQuery.data]);

  useEffect(() => {
    if (!isAuthenticated || !cartSignature) {
      hasQuotedRef.current = false;
      return;
    }
    let active = true;
    const delayMs = hasQuotedRef.current ? 260 : 0;
    const timer = setTimeout(() => {
      void getQuote({
        customerLat: location.lat,
        customerLng: location.lng,
        deliveryZone: location.city,
        couponCode: appliedCouponCode || undefined,
        paymentMethod: 'ESEWA',
      })
        .unwrap()
        .then((res) => {
          if (active) {
            hasQuotedRef.current = true;
            setQuoteError(null);
            setQuoteData(res);
            setQuotedSignature(cartSignature);
          }
        })
        .catch((err) => {
          if (active) setQuoteError(extractApiErrorMessage(err, 'Could not calculate live quote.'));
        });
    }, delayMs);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isAuthenticated, cartSignature, location.lat, location.lng, location.city, appliedCouponCode, getQuote]);

  const quoteData = isAuthenticated && allItems.length > 0 ? rawQuote : null;
  const quoteError = isAuthenticated && allItems.length > 0 ? rawQuoteError : null;

  const locationDisplay =
    [location.city, location.pinCode].filter(Boolean).join(', ') ||
    location.label ||
    'Select location';

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const confirmClearCart = () => {
    if (allItems.length === 0 || clearing) return;
    Alert.alert('Clear Cart', 'Remove all items from your shopping cart?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear All',
        style: 'destructive',
        onPress: () => {
          void clearCart()
            .unwrap()
            .catch((err) => showToast(extractApiErrorMessage(err, 'Could not clear cart.'), 'error'));
        },
      },
    ]);
  };

  const adjustQuantity = useCallback(
    async (item: CartItem, nextQty: number) => {
      try {
        if (nextQty <= 0) {
          await removeCartItem({ variantId: item.variantId, storeId: item.storeId }).unwrap();
        } else {
          await updateCartQty({
            variantId: item.variantId,
            storeId: item.storeId,
            quantity: nextQty,
          }).unwrap();
        }
      } catch (err) {
        showToast(extractApiErrorMessage(err, 'Could not update cart quantity.'), 'error');
      }
    },
    [removeCartItem, showToast, updateCartQty],
  );

  const handleRemoveItem = useCallback(
    (item: CartItem) => {
      void adjustQuantity(item, 0);
    },
    [adjustQuantity],
  );

  const handleAdjustItemQty = useCallback(
    (item: CartItem, nextQty: number) => {
      void adjustQuantity(item, nextQty);
    },
    [adjustQuantity],
  );

  const handleSaveForLater = useCallback(
    async (item: CartItem) => {
      dispatch(saveItemForLater(item));
      try {
        await removeCartItem({ variantId: item.variantId, storeId: item.storeId }).unwrap();
      } catch (err) {
        showToast(extractApiErrorMessage(err, 'Failed to move item.'), 'error');
      }
    },
    [dispatch, removeCartItem, showToast],
  );

  const handleMoveToWishlist = useCallback(
    async (item: CartItem) => {
      dispatch(toggleLocalWishlist({ productId: item.productId, variantId: item.variantId }));
      try {
        await toggleWishlist({ productId: item.productId, variantId: item.variantId }).unwrap();
        await removeCartItem({ variantId: item.variantId, storeId: item.storeId }).unwrap();
      } catch (err) {
        showToast(extractApiErrorMessage(err, 'Could not move item to wishlist.'), 'error');
      }
    },
    [dispatch, removeCartItem, showToast, toggleWishlist],
  );

  const handleRestoreSaved = useCallback(
    async (item: CartItem) => {
      try {
        await addToCart(item).unwrap();
        dispatch(removeSavedForLater(getCartItemKey(item)));
      } catch (err) {
        showToast(extractApiErrorMessage(err, 'Could not add item back to cart.'), 'error');
      }
    },
    [addToCart, dispatch, showToast],
  );

  const handleManualRefresh = useCallback(async () => {
    setManualRefreshing(true);
    try {
      await cartQuery.refetch();
    } finally {
      setManualRefreshing(false);
    }
  }, [cartQuery]);

  const handleApplyCoupon = () => {
    const trimmed = couponInput.trim().toUpperCase();
    dispatch(setAppliedCouponCode(trimmed));
    setCouponInput(trimmed);
    showToast(trimmed ? `Checking promo code ${trimmed}...` : 'Promo code cleared', 'info');
  };

  const handleClearCoupon = () => {
    setCouponInput('');
    dispatch(setAppliedCouponCode(''));
    showToast('Promo code removed', 'info');
  };

  const renderCartHeader = () => (
    <View
      style={[
        styles.headerWrap,
        {
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
          paddingTop: insets.top + 6,
        },
      ]}
    >
      <View style={styles.brandRow}>
        <Image
          source={require('@/assets/images/shopixo-logo.png')}
          style={styles.brandLogo}
          contentFit="contain"
        />
      </View>

      <View style={styles.titleRow}>
        <View style={styles.titleLeft}>
          {showBack ? (
            <Pressable
              onPress={handleBack}
              hitSlop={10}
              accessibilityLabel="Go back"
              style={styles.backBtn}
            >
              <ChevronLeft size={24} color={colors.text} strokeWidth={2.2} />
            </Pressable>
          ) : null}
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            My Cart
            {isAuthenticated && totalUnitsCount > 0 ? (
              <Text style={[styles.headerCount, { color: colors.textMuted }]}>
                {` (${totalUnitsCount})`}
              </Text>
            ) : null}
          </Text>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => router.push('/wishlist')}
            hitSlop={10}
            accessibilityLabel="Wishlist"
            style={styles.headerIconBtn}
          >
            <Heart size={21} color={colors.text} strokeWidth={1.9} />
          </Pressable>
          {isAuthenticated && allItems.length > 0 ? (
            <Pressable
              onPress={confirmClearCart}
              disabled={clearing}
              hitSlop={10}
              accessibilityLabel="Clear cart"
              style={styles.headerIconBtn}
            >
              <Trash2 size={20} color={colors.text} strokeWidth={1.9} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <Pressable
        onPress={() => setLocationSheetVisible(true)}
        style={[
          styles.locationBar,
          { backgroundColor: colors.surfaceMuted, borderRadius: radii.md },
        ]}
        accessibilityLabel="Change delivery location"
      >
        <View style={styles.locationLeft}>
          <MapPin size={14} color={colors.textMuted} strokeWidth={2} />
          <Text style={[styles.locationPrefix, { color: colors.textSecondary }]} numberOfLines={1}>
            {'Deliver to '}
            <Text style={{ color: colors.text, fontWeight: '800' }}>{locationDisplay}</Text>
          </Text>
        </View>
        <Text style={[styles.locationChange, { color: colors.primary }]}>• Change</Text>
      </Pressable>
    </View>
  );

  if (!isAuthenticated) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        {renderCartHeader()}
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<ShoppingCart size={26} color={colors.primary} />}
            title="Sign in to view your cart"
            message="Samik syncs your multi-seller cart and live checkout quote securely with your account."
            actionLabel="Sign In"
            onAction={() => router.push({ pathname: '/auth/login', params: { redirect: '/cart' } })}
          />
        </View>
        <LocationSelectorSheet
          visible={locationSheetVisible}
          onClose={() => setLocationSheetVisible(false)}
        />
      </View>
    );
  }

  const fallbackSubtotal = allItems.reduce(
    (sum, item) => sum + item.unitSellingPrice * item.quantity,
    0,
  );
  const deliveryFee = quoteData ? Number(quoteData.breakdown.deliveryFee || 0) : null;
  const feesAndTax = quoteData
    ? Number(quoteData.breakdown.packagingFee || 0) +
      Number(quoteData.breakdown.platformServiceFee || 0) +
      Number(quoteData.breakdown.taxAmount || 0)
    : 0;
  const productDiscount = quoteData ? Number(quoteData.breakdown.productDiscount || 0) : 0;
  const couponDiscount = quoteData ? Number(quoteData.breakdown.couponDiscount || 0) : 0;
  const quoteMatchesCurrentCart = Boolean(quoteData && quotedSignature === cartSignature);
  const quoteDelta = quoteData
    ? fallbackSubtotal - Number(quoteData.breakdown.productSubtotal || 0)
    : 0;
  const displaySubtotal = fallbackSubtotal;
  const checkoutDisplayTotal = quoteData
    ? Math.max(0, Number(quoteData.breakdown.finalPayableAmount) + (quoteMatchesCurrentCart ? 0 : quoteDelta))
    : fallbackSubtotal;

  const shippingHeadline = quoteError
    ? quoteError
    : quoting && !quoteData
      ? 'Calculating live delivery & route quote...'
      : deliveryFee === 0
        ? 'You unlocked Free Express Delivery!'
        : quoteData?.codEligibility.codEligible
          ? `Delivery & COD Ready for ${location.city}`
          : `Live Route Shipping Quoted for ${location.city}`;

  const shippingRightBadge = quoteError
    ? 'Retry'
    : quoting && !quoteData
      ? '...'
      : deliveryFee === 0
        ? '100%'
        : deliveryFee !== null
          ? formatNPR(deliveryFee)
          : '';

  const progressFillPercent: `${number}%` = quoteError
    ? '30%'
    : quoting && !quoteData
      ? '60%'
      : '100%';

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {renderCartHeader()}

      {cartQuery.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}>
          <OrderCardSkeleton />
          <OrderCardSkeleton />
        </View>
      ) : cartQuery.isError ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            message={extractApiErrorMessage(cartQuery.error)}
            onRetry={() => void cartQuery.refetch()}
          />
        </View>
      ) : allItems.length === 0 ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
          <EmptyStateView
            icon={<ShoppingCart size={26} color={colors.primary} />}
            title="Your cart is empty"
            message="Discover products across Nepal and check out seamlessly with verified sellers."
            actionLabel="Browse Catalog"
            onAction={() => router.push('/products')}
          />

          {savedForLater.length > 0 ? (
            <SavedForLaterSection
              items={savedForLater}
              onRestore={(item) => void handleRestoreSaved(item)}
            />
          ) : null}
        </ScrollView>
      ) : (
        <>
          <ScrollView
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={manualRefreshing}
                onRefresh={() => void handleManualRefresh()}
                tintColor={colors.primary}
              />
            }
            contentContainerStyle={styles.scrollContent}
          >
            {/* Live Shipping Status Card */}
            <View
              style={[
                styles.cardShell,
                shadows.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.lg,
                },
              ]}
            >
              <View style={styles.shippingRow}>
                <Truck size={22} color={colors.text} strokeWidth={1.8} />
                <View style={styles.shippingContent}>
                  <Text
                    style={[
                      styles.shippingText,
                      { color: quoteError ? colors.danger : colors.text },
                    ]}
                    numberOfLines={1}
                  >
                    {shippingHeadline}
                  </Text>
                  <View style={styles.progressTrackRow}>
                    <View style={[styles.progressTrack, { backgroundColor: '#E2E8F0' }]}>
                      <LinearGradient
                        colors={quoteError ? ['#DC2626', '#F97316'] : ['#1253D4', '#16A34A']}
                        start={{ x: 0, y: 0.5 }}
                        end={{ x: 1, y: 0.5 }}
                        style={[styles.progressFill, { width: progressFillPercent }]}
                      />
                    </View>
                    {shippingRightBadge ? (
                      <Text
                        style={[
                          styles.progressLabel,
                          {
                            color: quoteError
                              ? colors.danger
                              : deliveryFee === 0
                                ? '#16A34A'
                                : colors.primary,
                          },
                        ]}
                      >
                        {shippingRightBadge}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </View>
            </View>

            {/* Cart Items */}
            {allItems.map((item) => {
              const storeName = storeNameMap.get(item.storeId) || storeNameMap.get(item.vendorId);
              return (
                <CartItemCard
                  key={getCartItemKey(item)}
                  item={item}
                  storeName={storeName}
                  brandNameMap={brandNameMap}
                  onAdjustQty={handleAdjustItemQty}
                  onRemove={handleRemoveItem}
                  onSaveForLater={handleSaveForLater}
                  onMoveToWishlist={handleMoveToWishlist}
                />
              );
            })}

            {/* Promo Code Card */}
            <View
              style={[
                styles.cardShell,
                shadows.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.lg,
                  gap: 10,
                },
              ]}
            >
              <View style={styles.promoInputRow}>
                <View
                  style={[
                    styles.promoInputBox,
                    {
                      borderColor: colors.borderStrong,
                      borderRadius: radii.md,
                      backgroundColor: colors.surface,
                    },
                  ]}
                >
                  <TicketPercent size={18} color={colors.textMuted} strokeWidth={1.8} />
                  <TextInput
                    value={couponInput}
                    onChangeText={setCouponInput}
                    placeholder="Enter promo code"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="characters"
                    returnKeyType="done"
                    onSubmitEditing={handleApplyCoupon}
                    style={[styles.promoTextInput, { color: colors.text }]}
                  />
                  {couponInput.trim().length > 0 ? (
                    <Pressable onPress={handleClearCoupon} hitSlop={8} accessibilityLabel="Clear promo code">
                      <X size={16} color={colors.textMuted} />
                    </Pressable>
                  ) : null}
                </View>

                <Pressable
                  onPress={handleApplyCoupon}
                  disabled={quoting}
                  style={[
                    styles.applyBtn,
                    { backgroundColor: colors.primary, borderRadius: radii.md },
                  ]}
                >
                  {quoting && appliedCouponCode ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.applyBtnText}>Apply</Text>
                  )}
                </Pressable>
              </View>

              {quoteData?.breakdown.couponCode ? (
                <View style={styles.appliedTagRow}>
                  <View style={styles.appliedTagLeft}>
                    <Tag size={14} color="#16A34A" strokeWidth={2} />
                    <Text style={styles.appliedTagText}>
                      {`${quoteData.breakdown.couponCode} applied (-${formatNPR(quoteData.breakdown.couponDiscount)})`}
                    </Text>
                  </View>
                  <Pressable onPress={handleClearCoupon} hitSlop={8}>
                    <Text style={[styles.removeCouponText, { color: colors.textMuted }]}>Remove</Text>
                  </Pressable>
                </View>
              ) : appliedCouponCode && quoteError ? (
                <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>
                  {quoteError}
                </Text>
              ) : null}

              {(promotionsQuery.data || []).length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.promoChipsScroll}
                >
                  {(promotionsQuery.data || []).map((promo) => {
                    const isActive =
                      appliedCouponCode?.toUpperCase() === promo.code.toUpperCase();
                    return (
                      <Pressable
                        key={promo._id}
                        onPress={() => {
                          setCouponInput(promo.code);
                          dispatch(setAppliedCouponCode(promo.code));
                          showToast(`Applying promo code ${promo.code}...`, 'info');
                        }}
                        style={[
                          styles.promoChip,
                          {
                            borderColor: isActive ? '#16A34A' : colors.primary,
                            backgroundColor: isActive ? '#ECFDF5' : colors.primarySoft,
                            borderRadius: radii.sm,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: isActive ? '#15803D' : colors.primary,
                            fontSize: 11.5,
                            fontWeight: '800',
                          }}
                        >
                          {promo.code} (
                          {promo.discountType === 'PERCENTAGE'
                            ? `${promo.value}% OFF`
                            : `${formatNPR(promo.value)} OFF`}
                          )
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>

            {/* Order Summary Card */}
            <View
              style={[
                styles.cardShell,
                shadows.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.lg,
                  gap: 9,
                },
              ]}
            >
              <Text style={[styles.summaryHeading, { color: colors.text }]}>Order Summary</Text>

              {quoteData ? (
                <>
                  <QuoteLine
                    label="Subtotal"
                    value={formatNPR(displaySubtotal)}
                  />
                  {productDiscount > 0 ? (
                    <QuoteLine
                      label="Product Discount"
                      value={`-${formatNPR(productDiscount)}`}
                      valueColor="#16A34A"
                    />
                  ) : null}
                  <QuoteLine
                    label="Delivery"
                    value={deliveryFee === 0 ? 'Free' : formatNPR(deliveryFee || 0)}
                    valueColor={deliveryFee === 0 ? '#16A34A' : colors.text}
                  />
                  {feesAndTax > 0 ? (
                    <QuoteLine label="Fees & Tax" value={formatNPR(feesAndTax)} />
                  ) : null}
                  {couponDiscount > 0 ? (
                    <QuoteLine
                      label={`Discount (${quoteData.breakdown.couponCode || appliedCouponCode})`}
                      value={`-${formatNPR(couponDiscount)}`}
                      valueColor="#DC2626"
                    />
                  ) : null}

                  <View style={[styles.summaryDivider, { backgroundColor: colors.border }]} />

                  <View style={styles.totalRow}>
                    <Text style={[styles.totalLabel, { color: colors.text }]}>Total</Text>
                    <Text style={[styles.totalValue, { color: colors.text }]}>
                      {formatNPR(checkoutDisplayTotal)}
                    </Text>
                  </View>

                  <Text style={[styles.codHintText, { color: colors.textMuted }]}>
                    {quoteData.codEligibility.codEligible
                      ? 'Eligible for Cash on Delivery (+Rs. 20 COD fee at checkout)'
                      : quoteData.codEligibility.userMessage ||
                        'Online payment required for this order'}
                  </Text>
                </>
              ) : quoteError ? (
                <>
                  <QuoteLine label="Items Subtotal" value={formatNPR(fallbackSubtotal)} />
                  <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>
                    {quoteError}
                  </Text>
                </>
              ) : (
                <>
                  <QuoteLine label="Items Subtotal" value={formatNPR(fallbackSubtotal)} />
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    Calculating live quote from backend...
                  </Text>
                </>
              )}
            </View>

            {savedForLater.length > 0 ? (
              <SavedForLaterSection items={savedForLater} onRestore={handleRestoreSaved} />
            ) : null}
          </ScrollView>

          {/* Sticky Bottom Proceed CTA */}
          <View
            style={[
              styles.bottomCheckoutBar,
              shadows.floating,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.border,
                paddingBottom: showBack ? Math.max(insets.bottom, 12) : 10,
              },
            ]}
          >
            <Pressable
              onPress={() => {
                if (deselectedItemKeys.length > 0) {
                  showToast(
                    'Note: Backend checkout processes all items currently in your cart. Move unwanted items to Save for Later first.',
                    'info',
                  );
                }
                router.push('/checkout');
              }}
              disabled={allItems.length === 0}
              style={({ pressed }) => [
                styles.checkoutCta,
                {
                  backgroundColor: pressed ? colors.primaryDark : colors.primary,
                  borderRadius: radii.md,
                },
              ]}
            >
              <View style={styles.checkoutCtaCenter}>
                <Text style={styles.checkoutCtaText}>
                  {`Proceed to Checkout (${formatNPR(checkoutDisplayTotal)})`}
                </Text>
                <Image
                  source={require('@/assets/images/shopixo-icon.png')}
                  style={styles.checkoutBagIcon}
                  contentFit="contain"
                />
              </View>
              <View style={styles.checkoutChevronWrap}>
                <ChevronRight size={18} color="#FFFFFF" strokeWidth={2.4} />
              </View>
            </Pressable>
          </View>
        </>
      )}

      <LocationSelectorSheet
        visible={locationSheetVisible}
        onClose={() => setLocationSheetVisible(false)}
      />
    </View>
  );
}

interface CartItemCardProps {
  item: CartItem;
  storeName?: string;
  brandNameMap: Map<string, string>;
  onAdjustQty: (item: CartItem, nextQty: number) => void;
  onRemove: (item: CartItem) => void;
  onSaveForLater: (item: CartItem) => void;
  onMoveToWishlist: (item: CartItem) => void;
}

const CartItemCard = memo(function CartItemCard({
  item,
  storeName,
  brandNameMap,
  onAdjustQty,
  onRemove,
  onSaveForLater,
  onMoveToWishlist,
}: CartItemCardProps) {
  const { colors, radii, shadows } = useThemeTokens();
  const qtyRef = useRef(item.quantity);
  useEffect(() => {
    qtyRef.current = item.quantity;
  }, [item.quantity]);

  const detailQuery = useGetPublicProductDetailQuery(item.productId);

  const product = detailQuery.data?.product;
  const matchedVariant = detailQuery.data?.variants?.find((v) => v._id === item.variantId);
  const imageUrl = matchedVariant?.images?.[0] || product?.mainImageUrl || null;
  const resolvedBrand =
    (product?.brandId && brandNameMap.get(product.brandId)) || storeName || 'Verified Seller';
  const discountPct =
    item.unitMrp > item.unitSellingPrice
      ? calcDiscountPercentage(item.unitMrp, item.unitSellingPrice)
      : 0;
  const subtitleParts = [item.variantLabel, storeName].filter(Boolean).join(' • ');

  return (
    <View
      style={[
        styles.cardShell,
        shadows.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.lg,
        },
      ]}
    >
      <Pressable
        onPress={() => router.push({ pathname: '/products/[id]', params: { id: item.productId } })}
        style={styles.itemTopRow}
      >
        <View style={[styles.thumbBox, { backgroundColor: colors.surfaceMuted, borderRadius: radii.md }]}>
          {imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.thumbImage}
              contentFit="contain"
              cachePolicy="memory-disk"
              recyclingKey={item.variantId}
              transition={0}
            />
          ) : (
            <Package size={26} color={colors.textMuted} strokeWidth={1.6} />
          )}
        </View>

        <View style={styles.itemInfoCol}>
          <Text style={[styles.itemBrand, { color: colors.textMuted }]} numberOfLines={1}>
            {resolvedBrand}
          </Text>
          <Text style={[styles.itemTitle, { color: colors.text }]} numberOfLines={2}>
            {item.productTitle}
          </Text>
          {subtitleParts ? (
            <Text style={[styles.itemVariant, { color: colors.textMuted }]} numberOfLines={1}>
              {subtitleParts}
            </Text>
          ) : null}

          <View style={styles.priceRow}>
            <Text style={[styles.itemPrice, { color: colors.text }]}>
              {formatNPR(item.unitSellingPrice)}
            </Text>
            {discountPct > 0 ? (
              <>
                <Text style={[styles.itemMrp, { color: colors.textMuted }]}>
                  {formatNPR(item.unitMrp)}
                </Text>
                <Text style={styles.itemDiscount}>{`${discountPct}% OFF`}</Text>
              </>
            ) : null}
          </View>
        </View>
      </Pressable>

      <View style={styles.itemActionsRow}>
        <View style={styles.squareActionCluster}>
          <Pressable
            onPress={() => onRemove(item)}
            hitSlop={6}
            accessibilityLabel={`Remove ${item.productTitle}`}
            style={[
              styles.squareActionBtn,
              { borderColor: colors.border, borderRadius: radii.sm, backgroundColor: colors.surface },
            ]}
          >
            <Trash2 size={15} color={colors.textSecondary} strokeWidth={1.85} />
          </Pressable>
          <Pressable
            onPress={() => onSaveForLater(item)}
            hitSlop={6}
            accessibilityLabel={`Save ${item.productTitle} for later`}
            style={[
              styles.squareActionBtn,
              { borderColor: colors.border, borderRadius: radii.sm, backgroundColor: colors.surface },
            ]}
          >
            <Bookmark size={15} color={colors.textSecondary} strokeWidth={1.85} />
          </Pressable>
          <Pressable
            onPress={() => onMoveToWishlist(item)}
            hitSlop={6}
            accessibilityLabel={`Move ${item.productTitle} to wishlist`}
            style={[
              styles.squareActionBtn,
              { borderColor: colors.border, borderRadius: radii.sm, backgroundColor: colors.surface },
            ]}
          >
            <Heart size={15} color={colors.textSecondary} strokeWidth={1.85} />
          </Pressable>
        </View>

        <View
          style={[
            styles.stepperShell,
            {
              borderColor: colors.border,
              borderRadius: radii.sm,
              backgroundColor: colors.surface,
            },
          ]}
        >
          <Pressable
            onPress={() => {
              const nextQty = Math.max(0, qtyRef.current - 1);
              qtyRef.current = nextQty;
              onAdjustQty(item, nextQty);
            }}
            hitSlop={6}
            accessibilityLabel="Decrease quantity"
            style={styles.stepperBtn}
          >
            <Minus size={14} color={colors.textMuted} strokeWidth={2.2} />
          </Pressable>
          <View style={[styles.stepperValueBox, { borderColor: colors.border }]}>
            <Text style={[styles.stepperValueText, { color: colors.text }]}>{item.quantity}</Text>
          </View>
          <Pressable
            onPress={() => {
              const nextQty = qtyRef.current + 1;
              qtyRef.current = nextQty;
              onAdjustQty(item, nextQty);
            }}
            hitSlop={6}
            accessibilityLabel="Increase quantity"
            style={styles.stepperBtn}
          >
            <Plus size={14} color={colors.primary} strokeWidth={2.4} />
          </Pressable>
        </View>
      </View>
    </View>
  );
});

const SavedForLaterSection = memo(function SavedForLaterSection({
  items,
  onRestore,
}: {
  items: CartItem[];
  onRestore: (item: CartItem) => void;
}) {
  const { colors, radii } = useThemeTokens();
  return (
    <View style={{ gap: 8 }}>
      <Text style={[styles.savedHeading, { color: colors.text }]}>
        {`Saved for Later (${items.length})`}
      </Text>
      {items.map((item) => (
        <View
          key={getCartItemKey(item)}
          style={[
            styles.savedRow,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.md,
            },
          ]}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13.5 }} numberOfLines={1}>
              {item.productTitle}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              {formatNPR(item.unitSellingPrice)}
            </Text>
          </View>
          <ShopixoButton
            title="Move to Cart"
            size="sm"
            variant="soft"
            onPress={() => onRestore(item)}
          />
        </View>
      ))}
    </View>
  );
});

const QuoteLine = memo(function QuoteLine({
  label,
  value,
  valueColor,
}: {
  label: string;
  value: string;
  valueColor?: string;
}) {
  const { colors } = useThemeTokens();
  return (
    <View style={styles.quoteRow}>
      <Text style={{ color: colors.textSecondary, fontSize: 13.5, fontWeight: '500' }}>{label}</Text>
      <Text style={{ color: valueColor || colors.text, fontSize: 13.5, fontWeight: '600' }}>
        {value}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerWrap: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandLogo: {
    width: 140,
    height: 36,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  titleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  backBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -6,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerCount: {
    fontSize: 21,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerIconBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  locationLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    paddingRight: 8,
  },
  locationPrefix: {
    fontSize: 12.5,
  },
  locationChange: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  scrollContent: {
    padding: 14,
    paddingBottom: 26,
    gap: 12,
  },
  cardShell: {
    borderWidth: 1,
    padding: 13,
  },
  shippingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  shippingContent: {
    flex: 1,
    gap: 7,
  },
  shippingText: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  progressTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressLabel: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  thumbBox: {
    width: 78,
    height: 78,
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  itemInfoCol: {
    flex: 1,
    gap: 2,
  },
  itemBrand: {
    fontSize: 12,
    fontWeight: '500',
  },
  itemTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    lineHeight: 19,
  },
  itemVariant: {
    fontSize: 12,
    marginTop: 1,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 5,
  },
  itemPrice: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  itemMrp: {
    fontSize: 12,
    fontWeight: '500',
    textDecorationLine: 'line-through',
  },
  itemDiscount: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '700',
  },
  itemActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  squareActionCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  squareActionBtn: {
    width: 34,
    height: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperShell: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 34,
    borderWidth: 1,
    overflow: 'hidden',
  },
  stepperBtn: {
    width: 34,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValueBox: {
    minWidth: 34,
    height: '100%',
    paddingHorizontal: 6,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValueText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  promoInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  promoInputBox: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  promoTextInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    paddingVertical: 0,
  },
  applyBtn: {
    height: 44,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  appliedTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  appliedTagLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  appliedTagText: {
    color: '#16A34A',
    fontSize: 12.5,
    fontWeight: '700',
  },
  removeCouponText: {
    fontSize: 12,
    fontWeight: '600',
  },
  promoChipsScroll: {
    gap: 8,
    paddingTop: 2,
  },
  promoChip: {
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  summaryHeading: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 2,
  },
  quoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryDivider: {
    height: 1,
    marginVertical: 3,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '800',
  },
  totalValue: {
    fontSize: 17,
    fontWeight: '800',
  },
  codHintText: {
    fontSize: 11.5,
    marginTop: 2,
  },
  savedHeading: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  savedRow: {
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bottomCheckoutBar: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  checkoutCta: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  checkoutCtaCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  checkoutCtaText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '800',
  },
  checkoutBagIcon: {
    width: 22,
    height: 22,
  },
  checkoutChevronWrap: {
    position: 'absolute',
    right: 16,
  },
});
