import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Heart, Minus, Plus, ShoppingBag, Star } from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { useToast } from '@/components/common/ToastHost';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import {
  flattenCartItems,
  useAddCartItemMutation,
  useGetCartQuery,
  useRemoveCartItemMutation,
  useUpdateCartItemQtyMutation,
} from '@/features/cart/cartApi';
import {
  useGetPublicBrandsQuery,
  useLazyGetPublicProductDetailQuery,
  useLazyGetPublicStoresQuery,
} from '@/features/catalog/catalogApi';
import { useToggleServerWishlistMutation } from '@/features/wishlist/wishlistApi';
import { toggleLocalWishlist } from '@/features/wishlist/wishlistSlice';
import { useDeliveryLocation } from '@/hooks/useDeliveryLocation';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { ProductItem } from '@/types/api';
import { calcDiscountPercentage, extractApiErrorMessage, formatNPR } from '@/utils/formatters';

interface ProductCardProps {
  product: ProductItem;
  mode?: 'carousel' | 'grid' | 'deal-grid' | 'list';
  cardWidth?: number;
  brandLabel?: string;
  isSponsored?: boolean;
  onPressOverride?: () => void;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function ProductCardBase({
  product,
  mode = 'carousel',
  cardWidth = 154,
  brandLabel,
  isSponsored = false,
  onPressOverride,
}: ProductCardProps) {
  const { colors, radii, reducedMotion } = useThemeTokens();
  const dispatch = useAppDispatch();
  const { showToast } = useToast();
  const location = useDeliveryLocation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const wishlisted = useAppSelector((s) => s.wishlist.productIds.includes(product._id));

  const { brandName: catalogBrandName } = useGetPublicBrandsQuery(undefined, {
    selectFromResult: ({ data }) => ({
      brandName: product.brandId
        ? data?.find((x) => x._id === product.brandId)?.name
        : undefined,
    }),
  });
  const [fetchStores] = useLazyGetPublicStoresQuery();
  const [fetchDetail] = useLazyGetPublicProductDetailQuery();
  const [addToCart] = useAddCartItemMutation();
  const [updateCartQty] = useUpdateCartItemQtyMutation();
  const [removeCartItem] = useRemoveCartItemMutation();
  const [toggleServerWishlist] = useToggleServerWishlistMutation();

  const { cartItem, cartQty } = useGetCartQuery(undefined, {
    skip: !isAuthenticated,
    selectFromResult: ({ data }) => {
      const matching = flattenCartItems(data).filter((item) => item.productId === product._id);
      return {
        cartItem: matching[0],
        cartQty: matching.reduce((sum, item) => sum + item.quantity, 0),
      };
    },
  });

  const [quickAdding, setQuickAdding] = useState(false);
  const cartQtyRef = useRef(0);
  useEffect(() => {
    cartQtyRef.current = cartItem?.quantity ?? 0;
  }, [cartItem?.quantity]);

  const cardScale = useSharedValue(1);
  const heartScale = useSharedValue(1);

  const cardAnim = useAnimatedStyle(() => ({
    transform: [{ scale: cardScale.value }],
  }));

  const heartAnim = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }],
  }));

  const resolvedBrandName = useMemo(() => {
    if (brandLabel) return brandLabel;
    if (catalogBrandName) return catalogBrandName;
    return 'Samik Verified';
  }, [brandLabel, catalogBrandName]);

  const sellingPrice =
    product.discountPrice && product.discountPrice > 0 && product.discountPrice < product.basePrice
      ? product.discountPrice
      : product.basePrice;
  const discountPct = calcDiscountPercentage(product.basePrice, product.discountPrice);
  const imageUri = product.mainImageUrl || product.galleryImageUrls?.[0];
  const ratingScore = Number(product.ratingAvg ?? 0);
  const reviewOrSalesCount = Number(product.salesCount ?? 0);

  const handleOpenProduct = () => {
    if (onPressOverride) {
      onPressOverride();
      return;
    }
    router.push({ pathname: '/products/[id]', params: { id: product._id } });
  };

  const handleToggleWishlist = async () => {
    if (!reducedMotion) {
      heartScale.set(
        withSequence(
          withSpring(1.3, { damping: 10, stiffness: 320 }),
          withSpring(1, { damping: 14, stiffness: 260 }),
        ),
      );
    }
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    dispatch(toggleLocalWishlist({ productId: product._id }));

    if (isAuthenticated) {
      try {
        await toggleServerWishlist({ productId: product._id }).unwrap();
      } catch {
        // Non-blocking UI feedback
      }
    }
  };

  const handleQuickAdd = useCallback(async () => {
    if (quickAdding) return;
    if (!isAuthenticated) {
      router.push({ pathname: '/auth/login', params: { redirect: `/products/${product._id}` } });
      return;
    }

    setQuickAdding(true);
    try {
      const detail = await fetchDetail(product._id, true).unwrap();
      const activeVariants = (detail.variants || []).filter(
        (v) => v.status === 'ACTIVE' && v.isAvailable,
      );

      if (activeVariants.length === 0) {
        showToast('This product is currently out of stock.', 'error');
        return;
      }

      const variant = activeVariants[0];
      const storesResult = await fetchStores({ page: 1, limit: 50 }, true).unwrap().catch(() => undefined);
      const store = (storesResult?.items || []).find(
        (s) => s._id === detail.product.storeId || s.vendorId === detail.product.vendorId,
      );
      const unitSelling =
        variant.discountPrice && variant.discountPrice > 0
          ? variant.discountPrice
          : variant.sellingPrice || sellingPrice;
      const unitMrp = variant.originalPrice || detail.product.basePrice || product.basePrice;

      await addToCart({
        productId: detail.product._id,
        variantId: variant._id,
        vendorId: detail.product.vendorId,
        storeId: detail.product.storeId,
        categoryId: detail.product.categoryId,
        productTitle: detail.product.name,
        variantLabel: variant.variantName || 'Default',
        sku: variant.sku || detail.product.sku || detail.product._id,
        quantity: Math.max(1, detail.product.minPurchaseQty || 1),
        unitMrp,
        unitSellingPrice: unitSelling,
        taxRatePct: detail.product.taxClassification === 'EXEMPT' ? 0 : 13,
        storeLat: store?.latitude ?? location.lat,
        storeLng: store?.longitude ?? location.lng,
      }).unwrap();

      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Could not add item to cart.'), 'error');
    } finally {
      setQuickAdding(false);
    }
  }, [
    addToCart,
    fetchDetail,
    fetchStores,
    isAuthenticated,
    location.lat,
    location.lng,
    product._id,
    product.basePrice,
    quickAdding,
    sellingPrice,
    showToast,
  ]);

  const handleStepQuantity = useCallback(
    async (delta: -1 | 1) => {
      if (!cartItem || quickAdding) return;
      const nextQty = cartQtyRef.current + delta;
      cartQtyRef.current = Math.max(0, nextQty);
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
      try {
        if (nextQty <= 0) {
          await removeCartItem({
            variantId: cartItem.variantId,
            storeId: cartItem.storeId,
          }).unwrap();
        } else {
          await updateCartQty({
            variantId: cartItem.variantId,
            storeId: cartItem.storeId,
            quantity: nextQty,
          }).unwrap();
        }
      } catch (err) {
        showToast(extractApiErrorMessage(err, 'Could not update cart quantity.'), 'error');
      }
    },
    [cartItem, quickAdding, removeCartItem, showToast, updateCartQty],
  );

  const renderCartControl = () => {
    if (cartQty > 0 && cartItem) {
      return (
        <View style={[styles.stepperPill, { backgroundColor: colors.primary }]}>
          <Pressable
            onPress={(e) => {
              e?.stopPropagation?.();
              void handleStepQuantity(-1);
            }}
            style={styles.stepperSideBtn}
            hitSlop={6}
            accessibilityLabel={`Decrease ${product.name} quantity`}
          >
            <Minus size={12} color="#FFFFFF" strokeWidth={2.8} />
          </Pressable>
          <Text style={styles.stepperQtyText}>{cartQty}</Text>
          <Pressable
            onPress={(e) => {
              e?.stopPropagation?.();
              void handleStepQuantity(1);
            }}
            style={styles.stepperSideBtn}
            hitSlop={6}
            accessibilityLabel={`Increase ${product.name} quantity`}
          >
            <Plus size={12} color="#FFFFFF" strokeWidth={2.8} />
          </Pressable>
        </View>
      );
    }

    return (
      <Pressable
        onPress={(e) => {
          e?.stopPropagation?.();
          void handleQuickAdd();
        }}
        disabled={quickAdding}
        style={[styles.addBtn, { backgroundColor: colors.primary }]}
        hitSlop={6}
        accessibilityLabel={`Add ${product.name} to cart`}
      >
        {quickAdding ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <Text style={styles.addBtnText}>+ Add</Text>
        )}
      </Pressable>
    );
  };

  if (mode === 'list') {
    return (
      <AnimatedPressable
        onPressIn={() => {
          if (!reducedMotion) cardScale.set(withSpring(0.985));
        }}
        onPressOut={() => {
          if (!reducedMotion) cardScale.set(withSpring(1));
        }}
        onPress={handleOpenProduct}
        style={[
          cardAnim,
          styles.listCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radii.md,
          },
        ]}
      >
        <View style={[styles.listImgWrap, { backgroundColor: colors.surfaceMuted, borderRadius: radii.sm }]}>
          {imageUri ? (
            <Image
              source={{ uri: imageUri }}
              style={styles.fillImg}
              contentFit="contain"
              cachePolicy="memory-disk"
              recyclingKey={product._id}
              transition={200}
            />
          ) : (
            <ShoppingBag size={28} color={colors.textMuted} />
          )}
        </View>

        <View style={styles.listBody}>
          <View style={styles.listTopRow}>
            <Text style={[styles.brandText, { color: colors.textMuted }]} numberOfLines={1}>
              {resolvedBrandName}
              {isSponsored ? ' · Sponsored' : ''}
            </Text>
            <Pressable
              onPress={(e) => {
                e?.stopPropagation?.();
                void handleToggleWishlist();
              }}
              hitSlop={8}
            >
              <Animated.View style={heartAnim}>
                <Heart
                  size={17}
                  color={wishlisted ? colors.deal : colors.textMuted}
                  fill={wishlisted ? colors.deal : 'transparent'}
                />
              </Animated.View>
            </Pressable>
          </View>

          <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
            {product.name}
          </Text>

          <View style={styles.ratingRow}>
            <Star size={12} color="#F59E0B" fill="#F59E0B" />
            <Text style={[styles.ratingNum, { color: colors.text }]}>
              {ratingScore > 0 ? ratingScore.toFixed(1) : 'New'}
            </Text>
            {reviewOrSalesCount > 0 ? (
              <Text style={[styles.countText, { color: colors.textMuted }]}>
                ({reviewOrSalesCount.toLocaleString('en-US')})
              </Text>
            ) : null}
          </View>

          <View style={styles.bottomActionRow}>
            <View style={styles.priceCluster}>
              <Text style={[styles.price, { color: colors.text }]} numberOfLines={1}>
                {formatNPR(sellingPrice)}
              </Text>
              {discountPct > 0 ? (
                <Text style={[styles.mrp, { color: colors.textMuted }]} numberOfLines={1}>
                  {formatNPR(product.basePrice)}
                </Text>
              ) : null}
            </View>

            {renderCartControl()}
          </View>
        </View>
      </AnimatedPressable>
    );
  }

  const isDealGrid = mode === 'deal-grid';
  const progressPct = Math.min(94, Math.max(24, Math.round((reviewOrSalesCount / (reviewOrSalesCount + 40)) * 100)));

  return (
    <AnimatedPressable
      onPressIn={() => {
        if (!reducedMotion) cardScale.set(withSpring(0.975));
      }}
      onPressOut={() => {
        if (!reducedMotion) cardScale.set(withSpring(1));
      }}
      onPress={handleOpenProduct}
      style={[
        cardAnim,
        styles.card,
        {
          width: mode === 'grid' || isDealGrid ? '100%' : cardWidth,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.md,
        },
      ]}
    >
      {isDealGrid ? (
        <View style={styles.dealTopRow}>
          <View style={[styles.dealBadge, { backgroundColor: discountPct > 0 ? colors.deal : colors.primary }]}>
            <Text style={styles.dealBadgeText}>
              {discountPct > 0 ? `${discountPct}% OFF` : 'DEAL'}
            </Text>
          </View>
          <View style={styles.dealTopRating}>
            <Star size={11} color="#F59E0B" fill="#F59E0B" />
            <Text style={[styles.ratingNum, { color: colors.text }]}>
              {ratingScore > 0 ? ratingScore.toFixed(1) : 'New'}
            </Text>
            {reviewOrSalesCount > 0 ? (
              <Text style={[styles.countText, { color: colors.textMuted }]} numberOfLines={1}>
                ({reviewOrSalesCount.toLocaleString('en-US')})
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      <View
        style={[
          styles.imageWrap,
          isDealGrid && styles.dealImageWrap,
          { backgroundColor: colors.surfaceMuted, borderRadius: radii.sm },
        ]}
      >
        {imageUri ? (
          <Image
            source={{ uri: imageUri }}
            style={styles.studioImg}
            contentFit="contain"
            cachePolicy="memory-disk"
            recyclingKey={product._id}
            transition={200}
          />
        ) : (
          <ShoppingBag size={28} color={colors.textMuted} />
        )}

        <Pressable
          onPress={(e) => {
            e?.stopPropagation?.();
            void handleToggleWishlist();
          }}
          style={[styles.heartBtn, isDealGrid && styles.dealHeartPos]}
          hitSlop={8}
          accessibilityLabel="Toggle Wishlist"
        >
          <Animated.View style={heartAnim}>
            <Heart
              size={14}
              color={wishlisted ? colors.deal : colors.textMuted}
              fill={wishlisted ? colors.deal : 'transparent'}
            />
          </Animated.View>
        </Pressable>
      </View>

      <View style={styles.content}>
        <Text style={[styles.brandText, { color: colors.textMuted }]} numberOfLines={1}>
          {resolvedBrandName}
          {isSponsored ? ' · Ad' : ''}
        </Text>

        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
          {product.name}
        </Text>

        {!isDealGrid ? (
          <View style={styles.ratingRow}>
            <Star size={12} color="#F59E0B" fill="#F59E0B" />
            <Text style={[styles.ratingNum, { color: colors.text }]}>
              {ratingScore > 0 ? ratingScore.toFixed(1) : 'New'}
            </Text>
            {reviewOrSalesCount > 0 ? (
              <Text style={[styles.countText, { color: colors.textMuted }]} numberOfLines={1}>
                ({reviewOrSalesCount.toLocaleString('en-US')})
              </Text>
            ) : null}
          </View>
        ) : (
          <View style={styles.priceCluster}>
            <Text
              style={[styles.price, { color: colors.deal, flex: 0 }]}
              numberOfLines={1}
            >
              {formatNPR(sellingPrice)}
            </Text>
            {discountPct > 0 ? (
              <Text style={[styles.mrp, { color: colors.textMuted }]} numberOfLines={1}>
                {formatNPR(product.basePrice)}
              </Text>
            ) : null}
          </View>
        )}

        <View style={styles.bottomActionRow}>
          {isDealGrid ? (
            <View style={styles.dealProgressCol}>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
              </View>
              <Text style={[styles.claimedText, { color: colors.textSecondary }]} numberOfLines={1}>
                {reviewOrSalesCount > 0
                  ? `${reviewOrSalesCount.toLocaleString('en-US')} sold`
                  : `${progressPct}% Popular`}
              </Text>
            </View>
          ) : (
            <Text
              style={[styles.price, { color: colors.text }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {formatNPR(sellingPrice)}
            </Text>
          )}

          {renderCartControl()}
        </View>
      </View>
    </AnimatedPressable>
  );
}

export const ProductCard = memo(ProductCardBase);

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 9,
    gap: 8,
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  imageWrap: {
    width: '100%',
    height: 112,
    padding: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioImg: {
    width: '100%',
    height: '100%',
  },
  fillImg: {
    width: '100%',
    height: '100%',
  },
  heartBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dealTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  dealBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  dealBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },
  dealTopRating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 1,
  },
  dealImageWrap: {
    height: 98,
  },
  dealHeartPos: {
    top: undefined,
    bottom: 5,
    right: 5,
  },
  dealProgressCol: {
    flex: 1,
    gap: 3,
  },
  progressTrack: {
    width: '100%',
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FDE68A',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#EA580C',
  },
  claimedText: {
    fontSize: 10,
    fontWeight: '500',
  },
  content: {
    gap: 4,
    paddingHorizontal: 1,
  },
  brandText: {
    fontSize: 11,
    fontWeight: '500',
  },
  title: {
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 16.5,
    minHeight: 33,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  ratingNum: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  countText: {
    fontSize: 11,
    fontWeight: '500',
  },
  bottomActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 4,
  },
  priceCluster: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    flex: 1,
  },
  price: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
  },
  mrp: {
    fontSize: 11,
    textDecorationLine: 'line-through',
  },
  addBtn: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    minWidth: 54,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  stepperPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 999,
    height: 26,
    minWidth: 74,
    paddingHorizontal: 3,
  },
  stepperSideBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperQtyText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    minWidth: 18,
    textAlign: 'center',
  },
  listCard: {
    flexDirection: 'row',
    borderWidth: 1,
    padding: 10,
    gap: 12,
    marginBottom: 10,
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  listImgWrap: {
    width: 102,
    height: 104,
    padding: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  listBody: {
    flex: 1,
    justifyContent: 'space-between',
    gap: 5,
  },
  listTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
