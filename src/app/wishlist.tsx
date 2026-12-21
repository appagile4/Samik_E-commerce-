import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Heart, ShoppingBag, ShoppingCart, Trash2 } from 'lucide-react-native';
import React, { memo, useCallback } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { BadgePill, EmptyStateView } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import { ShimmerBox } from '@/components/skeletons/ShimmerBox';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import { useAddCartItemMutation } from '@/features/cart/cartApi';
import { useGetPublicProductDetailQuery, useLazyGetPublicStoresQuery } from '@/features/catalog/catalogApi';
import { useRemoveWishlistItemMutation } from '@/features/wishlist/wishlistApi';
import { removeLocalWishlistItem } from '@/features/wishlist/wishlistSlice';
import { useDeliveryLocation } from '@/hooks/useDeliveryLocation';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { calcDiscountPercentage, extractApiErrorMessage, formatNPR } from '@/utils/formatters';

const WishlistRow = memo(function WishlistRow({
  productId,
  preferredVariantId,
}: {
  productId: string;
  preferredVariantId?: string;
}) {
  const { colors, radii, shadows } = useThemeTokens();
  const dispatch = useAppDispatch();
  const { showToast } = useToast();
  const location = useDeliveryLocation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);

  const detailQuery = useGetPublicProductDetailQuery(productId);
  const [fetchStores] = useLazyGetPublicStoresQuery();
  const [addToCart, { isLoading: adding }] = useAddCartItemMutation();
  const [removeWishlistItem] = useRemoveWishlistItemMutation();

  const handleRemove = async () => {
    dispatch(removeLocalWishlistItem(productId));
    if (isAuthenticated) {
      try {
        await removeWishlistItem(productId).unwrap();
      } catch {
        // non-blocking
      }
    }
  };

  if (detailQuery.isLoading) {
    return (
      <View
        style={[
          styles.rowCard,
          { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
        ]}
      >
        <ShimmerBox width={86} height={86} borderRadius={radii.sm} />
        <View style={{ flex: 1, gap: 8 }}>
          <ShimmerBox width="85%" height={15} />
          <ShimmerBox width="45%" height={13} />
          <ShimmerBox width="60%" height={32} />
        </View>
      </View>
    );
  }

  const detail = detailQuery.data;
  if (!detail?.product) {
    return (
      <View
        style={[
          styles.rowCard,
          { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
        ]}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[styles.title, { color: colors.text }]}>Product no longer available</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            This item was removed or unpublished by the seller.
          </Text>
        </View>
        <Pressable onPress={() => void handleRemove()} hitSlop={8}>
          <Trash2 size={18} color={colors.danger} />
        </Pressable>
      </View>
    );
  }

  const { product, variants } = detail;
  const activeVariants = variants.filter((v) => v.status === 'ACTIVE' && v.isAvailable);
  const chosenVariant =
    activeVariants.find((v) => v._id === preferredVariantId) ||
    activeVariants[0] ||
    variants[0];

  const isUnavailable = product.isPublished === false || activeVariants.length === 0;
  const selling =
    chosenVariant?.discountPrice && chosenVariant.discountPrice > 0
      ? chosenVariant.discountPrice
      : chosenVariant?.sellingPrice ||
        (product.discountPrice && product.discountPrice > 0
          ? product.discountPrice
          : product.basePrice);
  const original = chosenVariant?.originalPrice || product.basePrice;
  const discount = calcDiscountPercentage(original, selling);

  const handleMoveToCart = async () => {
    if (!isAuthenticated) {
      router.push({ pathname: '/auth/login', params: { redirect: '/wishlist' } });
      return;
    }
    if (isUnavailable || !chosenVariant) {
      showToast('This product is currently out of stock.', 'error');
      return;
    }
    try {
      const storesRes = await fetchStores({ page: 1, limit: 50 }, true).unwrap().catch(() => undefined);
      const matchingStore = (storesRes?.items || []).find(
        (s) => s._id === product.storeId || s.vendorId === product.vendorId,
      );
      await addToCart({
        productId: product._id,
        variantId: chosenVariant._id,
        vendorId: product.vendorId,
        storeId: product.storeId,
        categoryId: product.categoryId,
        productTitle: product.name,
        variantLabel: chosenVariant.variantName || 'Default',
        sku: chosenVariant.sku || product.sku || product._id,
        quantity: 1,
        unitMrp: original,
        unitSellingPrice: selling,
        taxRatePct: product.taxClassification === 'EXEMPT' ? 0 : 13,
        storeLat: matchingStore?.latitude ?? location.lat,
        storeLng: matchingStore?.longitude ?? location.lng,
      }).unwrap();
      dispatch(removeLocalWishlistItem(product._id));
      await removeWishlistItem(product._id).catch(() => undefined);
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Could not add item to cart.'), 'error');
    }
  };

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/products/[id]', params: { id: product._id } })}
      style={[
        styles.rowCard,
        shadows.card,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
      ]}
    >
      <View style={[styles.thumbBox, { backgroundColor: colors.surfaceMuted, borderRadius: radii.sm }]}>
        {product.mainImageUrl ? (
          <Image
            source={{ uri: product.mainImageUrl }}
            style={styles.thumbImg}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={product._id}
          />
        ) : (
          <ShoppingBag size={26} color={colors.textMuted} />
        )}
      </View>

      <View style={styles.infoCol}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
          {product.name}
        </Text>

        <View style={styles.priceLine}>
          <Text style={[styles.price, { color: colors.text }]}>{formatNPR(selling)}</Text>
          {discount > 0 ? (
            <>
              <Text style={[styles.mrp, { color: colors.textMuted }]}>{formatNPR(original)}</Text>
              <BadgePill label={`${discount}% OFF`} tone="deal" />
            </>
          ) : null}
        </View>

        {isUnavailable ? (
          <BadgePill label="Currently Out of Stock" tone="danger" />
        ) : chosenVariant?.variantName ? (
          <Text style={{ color: colors.textMuted, fontSize: 11.5 }} numberOfLines={1}>
            Variant: {chosenVariant.variantName}
          </Text>
        ) : null}

        <View style={styles.btnRow}>
          <ShopixoButton
            title="Move to Cart"
            size="sm"
            disabled={isUnavailable}
            loading={adding}
            onPress={() => void handleMoveToCart()}
            icon={<ShoppingCart size={14} color="#FFFFFF" />}
            style={{ flex: 1 }}
          />
          <Pressable
            onPress={() => void handleRemove()}
            style={[
              styles.trashBtn,
              { backgroundColor: colors.dangerSoft, borderRadius: radii.sm },
            ]}
            hitSlop={8}
          >
            <Trash2 size={16} color={colors.danger} />
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
});

export default function WishlistScreen() {
  const { colors } = useThemeTokens();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { productIds, variantMap } = useAppSelector((s) => s.wishlist);

  const keyExtractor = useCallback((id: string) => id, []);
  const renderWishlistItem = useCallback(
    ({ item }: { item: string }) => (
      <WishlistRow productId={item} preferredVariantId={variantMap[item]} />
    ),
    [variantMap],
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Wishlist"
        subtitle={
          isAuthenticated
            ? `${productIds.length} saved items · Live availability`
            : `${productIds.length} saved items · Sign in to sync`
        }
        showBack
        showCart
      />

      {productIds.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyStateView
            icon={<Heart size={26} color={colors.deal} />}
            title="Your Wishlist is Empty"
            message="Tap the heart icon on any product to track price drops and save favorites for later."
            actionLabel="Explore Products"
            onAction={() => router.push('/products')}
          />
        </View>
      ) : (
        <FlatList
          data={productIds}
          keyExtractor={keyExtractor}
          renderItem={renderWishlistItem}
          initialNumToRender={8}
          maxToRenderPerBatch={6}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          contentContainerStyle={styles.listContent}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  emptyWrap: { padding: 18 },
  listContent: { padding: 16, gap: 12, paddingBottom: 28 },
  rowCard: {
    flexDirection: 'row',
    borderWidth: 1,
    padding: 12,
    gap: 12,
    alignItems: 'flex-start',
  },
  thumbBox: {
    width: 92,
    height: 98,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImg: { width: '100%', height: '100%' },
  infoCol: { flex: 1, gap: 6 },
  title: { fontSize: 13.5, fontWeight: '700', lineHeight: 18 },
  priceLine: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  price: { fontSize: 15, fontWeight: '800' },
  mrp: { fontSize: 11.5, textDecorationLine: 'line-through' },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  trashBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
