import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import {
  Camera,
  CheckCircle2,
  Heart,
  ImageIcon,
  MapPin,
  MessageCircleQuestion,
  Minus,
  Play,
  Plus,
  Share2,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Star,
  Trash2,
  Truck,
  X,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Dimensions,
  FlatList,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { LocationSelectorSheet } from '@/components/common/LocationSelectorSheet';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { BadgePill, ErrorStateView } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import { AnimatedBottomSheet } from '@/components/modals/AnimatedBottomSheet';
import { ShimmerBox } from '@/components/skeletons/ShimmerBox';
import { selectCurrentUser, selectIsAuthenticated } from '@/features/auth/authSelectors';
import {
  flattenCartItems,
  useAddCartItemMutation,
  useGetCartQuery,
  useRemoveCartItemMutation,
  useUpdateCartItemQtyMutation,
} from '@/features/cart/cartApi';
import {
  useCreateProductQuestionMutation,
  useCreateProductReviewMutation,
  useDeleteProductReviewMutation,
  useGetProductQuestionsQuery,
  useGetProductReviewsQuery,
  useGetPublicBrandsQuery,
  useGetPublicProductDetailQuery,
  useGetPublicStoresQuery,
} from '@/features/catalog/catalogApi';
import { useGetPublicSettingsQuery } from '@/features/checkout/checkoutApi';
import { useGetMyOrdersQuery } from '@/features/orders/orderApi';
import { recordProductViewed } from '@/features/products/recentlyViewedSlice';
import {
  uploadFileWithSignedParams,
  useGetReturnPoliciesQuery,
  useGetSignedUploadParamsMutation,
} from '@/features/returns/returnApi';
import { useToggleServerWishlistMutation } from '@/features/wishlist/wishlistApi';
import { toggleLocalWishlist } from '@/features/wishlist/wishlistSlice';
import { useDeliveryLocation } from '@/hooks/useDeliveryLocation';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { ProductVariantItem } from '@/types/api';
import {
  calcDiscountPercentage,
  extractApiErrorMessage,
  formatNPR,
  formatShortDate,
} from '@/utils/formatters';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

function ProductVideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
  });
  return <VideoView player={player} style={styles.videoBox} nativeControls contentFit="contain" />;
}

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = String(id || '');
  const { colors, radii, shadows, reducedMotion } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const { showToast } = useToast();
  const location = useDeliveryLocation();

  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const currentUser = useAppSelector(selectCurrentUser);
  const wishlisted = useAppSelector((s) => s.wishlist.productIds.includes(productId));

  const detailQuery = useGetPublicProductDetailQuery(productId, { skip: !productId });
  const storesQuery = useGetPublicStoresQuery({ page: 1, limit: 50 });
  const brandsQuery = useGetPublicBrandsQuery();
  const reviewsQuery = useGetProductReviewsQuery(productId, { skip: !productId });
  const questionsQuery = useGetProductQuestionsQuery(productId, { skip: !productId });
  const settingsQuery = useGetPublicSettingsQuery();
  const returnPoliciesQuery = useGetReturnPoliciesQuery();
  const ordersQuery = useGetMyOrdersQuery(undefined, { skip: !isAuthenticated });

  const [addToCart, { isLoading: addingToCart }] = useAddCartItemMutation();
  const [toggleServerWishlist] = useToggleServerWishlistMutation();
  const [createReview, { isLoading: submittingReview }] = useCreateProductReviewMutation();
  const [deleteReview] = useDeleteProductReviewMutation();
  const [getSignedUpload] = useGetSignedUploadParamsMutation();
  const [createQuestion, { isLoading: submittingQuestion }] = useCreateProductQuestionMutation();

  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string>>({});
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [zoomUri, setZoomUri] = useState<string | null>(null);
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [locationSheetOpen, setLocationSheetOpen] = useState(false);
  const [reviewSheetOpen, setReviewSheetOpen] = useState(false);
  const [questionSheetOpen, setQuestionSheetOpen] = useState(false);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewImages, setReviewImages] = useState<string[]>([]);
  const [uploadingReviewPhoto, setUploadingReviewPhoto] = useState(false);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const [reviewOrderId] = useState('');
  const [questionText, setQuestionText] = useState('');

  const isAdminUser = Boolean(
    currentUser &&
      [
        'SUPER_ADMIN',
        'OPERATIONS_ADMIN',
        'PRODUCT_MODERATION_ADMIN',
        'SUPPORT_MANAGER',
        'SUPPORT_AGENT',
        'MARKETING_ADMIN',
      ].includes(currentUser.role),
  );

  const myExistingReview = useMemo(
    () =>
      currentUser
        ? (reviewsQuery.data || []).find((r) => r.customerId === currentUser.id)
        : undefined,
    [reviewsQuery.data, currentUser],
  );

  const addBtnScale = useSharedValue(1);
  const addAnim = useAnimatedStyle(() => ({
    transform: [{ scale: addBtnScale.value }],
  }));

  useEffect(() => {
    if (productId) {
      dispatch(recordProductViewed(productId));
    }
  }, [productId, dispatch]);

  const product = detailQuery.data?.product;
  const variants = useMemo(() => detailQuery.data?.variants || [], [detailQuery.data?.variants]);
  const activeVariants = useMemo(
    () => variants.filter((v) => v.status === 'ACTIVE'),
    [variants],
  );

  const selectedVariant: ProductVariantItem | undefined = useMemo(
    () =>
      activeVariants.find((v) => v._id === selectedVariantId) ||
      activeVariants.find((v) => v.isAvailable) ||
      activeVariants[0] ||
      variants[0],
    [activeVariants, variants, selectedVariantId],
  );

  const effectiveAttributes = useMemo(
    () =>
      Object.keys(selectedAttributes).length > 0
        ? selectedAttributes
        : selectedVariant?.attributes || {},
    [selectedAttributes, selectedVariant],
  );

  const attributeGroups = useMemo(() => {
    const groups: Record<string, Set<string>> = {};
    for (const v of activeVariants) {
      for (const [key, val] of Object.entries(v.attributes || {})) {
        if (!val) continue;
        if (!groups[key]) groups[key] = new Set();
        groups[key].add(val);
      }
    }
    return Object.entries(groups).map(([name, set]) => ({
      name,
      values: Array.from(set),
    }));
  }, [activeVariants]);

  const handleSelectAttribute = (attrName: string, attrVal: string) => {
    const nextAttrs = { ...effectiveAttributes, [attrName]: attrVal };
    const exact = activeVariants.find((v) =>
      Object.entries(nextAttrs).every(([k, val]) => v.attributes?.[k] === val),
    );
    const partial =
      exact || activeVariants.find((v) => v.attributes?.[attrName] === attrVal);
    if (partial) {
      setSelectedVariantId(partial._id);
      setSelectedAttributes(partial.attributes || nextAttrs);
      setGalleryIndex(0);
    } else {
      setSelectedAttributes(nextAttrs);
    }
  };

  const images = useMemo(() => {
    const list: string[] = [];
    if (selectedVariant?.images?.length) {
      list.push(...selectedVariant.images);
    }
    if (product?.mainImageUrl && !list.includes(product.mainImageUrl)) {
      list.push(product.mainImageUrl);
    }
    for (const img of product?.galleryImageUrls || []) {
      if (img && !list.includes(img)) list.push(img);
    }
    return list;
  }, [product, selectedVariant]);

  const sellerStore = useMemo(
    () =>
      (storesQuery.data?.items || []).find(
        (s) => s._id === product?.storeId || s.vendorId === product?.vendorId,
      ),
    [storesQuery.data, product],
  );

  const brand = useMemo(
    () => (brandsQuery.data || []).find((b) => b._id === product?.brandId),
    [brandsQuery.data, product],
  );

  const applicablePolicy = useMemo(() => {
    const list = returnPoliciesQuery.data || [];
    return (
      list.find((p) => p.isActive && p.scopeType === 'CATEGORY' && p.scopeId === product?.categoryId) ||
      list.find((p) => p.isActive && p.scopeType === 'GLOBAL') ||
      list.find((p) => p.isActive)
    );
  }, [returnPoliciesQuery.data, product]);

  const eligibleReviewOrders = useMemo(() => {
    return (ordersQuery.data || []).filter((o) =>
      o.suborders?.some((s) =>
        s.items?.some((it) => it.productId === productId),
      ),
    );
  }, [ordersQuery.data, productId]);

  const effectiveReviewOrderId = reviewOrderId || eligibleReviewOrders[0]?.id || '';

  const sellingPrice =
    selectedVariant?.discountPrice && selectedVariant.discountPrice > 0
      ? selectedVariant.discountPrice
      : selectedVariant?.sellingPrice ||
        (product?.discountPrice && product.discountPrice > 0
          ? product.discountPrice
          : product?.basePrice || 0);

  const originalPrice = selectedVariant?.originalPrice || product?.basePrice || sellingPrice;
  const discountPct = calcDiscountPercentage(originalPrice, sellingPrice);
  const inStock = Boolean(
    product?.isPublished !== false &&
      (selectedVariant ? selectedVariant.isAvailable && selectedVariant.status === 'ACTIVE' : true),
  );

  const { cartItem } = useGetCartQuery(undefined, {
    skip: !isAuthenticated,
    selectFromResult: ({ data }) => ({
      cartItem: flattenCartItems(data).find(
        (item) =>
          item.productId === productId &&
          (!selectedVariant?._id || item.variantId === selectedVariant._id),
      ),
    }),
  });
  const [updateCartQty, { isLoading: updatingQty }] = useUpdateCartItemQtyMutation();
  const [removeCartItem, { isLoading: removingCart }] = useRemoveCartItemMutation();

  const handleCartAction = async (buyNow: boolean) => {
    if (!product) return;
    if (!isAuthenticated) {
      router.push({ pathname: '/auth/login', params: { redirect: `/products/${product._id}` } });
      return;
    }
    if (!inStock || !selectedVariant) {
      showToast('Selected variant is currently unavailable.', 'error');
      return;
    }
    if (!reducedMotion) {
      addBtnScale.set(withSequence(withSpring(0.94), withSpring(1)));
    }

    try {
      await addToCart({
        productId: product._id,
        variantId: selectedVariant._id,
        vendorId: product.vendorId,
        storeId: product.storeId,
        categoryId: product.categoryId,
        productTitle: product.name,
        variantLabel: selectedVariant.variantName || 'Default',
        sku: selectedVariant.sku || product.sku || product._id,
        quantity: Math.max(1, product.minPurchaseQty || 1),
        unitMrp: originalPrice,
        unitSellingPrice: sellingPrice,
        taxRatePct: product.taxClassification === 'EXEMPT' ? 0 : 13,
        storeLat: sellerStore?.latitude ?? location.lat,
        storeLng: sellerStore?.longitude ?? location.lng,
      }).unwrap();

      if (buyNow) {
        router.push('/checkout');
      }
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Could not add product to cart.'), 'error');
    }
  };

  const handleDetailStepQty = async (delta: -1 | 1) => {
    if (!cartItem || updatingQty || removingCart) return;
    const nextQty = cartItem.quantity + delta;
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
  };

  const handleToggleWishlist = async () => {
    if (!product) return;
    dispatch(toggleLocalWishlist({ productId: product._id, variantId: selectedVariant?._id }));
    if (isAuthenticated) {
      try {
        await toggleServerWishlist({
          productId: product._id,
          variantId: selectedVariant?._id,
        }).unwrap();
      } catch {
        // non-blocking
      }
    }
  };

  const handleShare = async () => {
    if (!product) return;
    try {
      await Share.share({
        message: `${product.name} — ${formatNPR(sellingPrice)} on Shopixo`,
      });
    } catch {
      // cancelled
    }
  };

  const handlePickReviewPhoto = async (fromCamera: boolean) => {
    if (reviewImages.length >= 6) {
      showToast('Maximum 6 photos can be attached to a review.', 'info');
      return;
    }
    try {
      const perm = fromCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast(
          fromCamera
            ? 'Camera permission is needed to snap a product photo.'
            : 'Photo library permission is needed to attach a review photo.',
          'error',
        );
        return;
      }

      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setUploadingReviewPhoto(true);

      const rawMime = (asset.mimeType || 'image/jpeg').toLowerCase();
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      const fileSize = asset.fileSize && asset.fileSize > 0 ? asset.fileSize : 512000;
      const signed = await getSignedUpload({
        subFolder: 'product-reviews',
        visibility: 'PUBLIC',
        mimeType,
        sizeBytes: fileSize,
      }).unwrap();

      const uploadedUrl = await uploadFileWithSignedParams(signed, {
        uri: asset.uri,
        name: asset.fileName || `review-${Date.now()}.jpg`,
        mimeType,
      });

      setReviewImages((prev) =>
        prev.includes(uploadedUrl) || prev.length >= 6 ? prev : [...prev, uploadedUrl],
      );
      showToast('Photo attached to your review!', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Could not upload review photo.'), 'error');
    } finally {
      setUploadingReviewPhoto(false);
    }
  };

  const handleSubmitReview = async () => {
    if (!product) return;
    if (reviewComment.trim().length < 3) {
      showToast('Write at least 3 characters for your review.', 'error');
      return;
    }
    try {
      await createReview({
        productId: product._id,
        vendorId: product.vendorId,
        orderId: effectiveReviewOrderId || undefined,
        rating: reviewRating,
        comment: reviewComment.trim(),
        imageUrls: reviewImages,
      }).unwrap();
      setReviewSheetOpen(false);
      setReviewRating(5);
      setReviewComment('');
      setReviewImages([]);
      showToast('Review published!', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Failed to submit review.'), 'error');
    }
  };

  const handleDeleteReview = (reviewId: string) => {
    const runDelete = () => {
      setDeletingReviewId(reviewId);
      void deleteReview({ reviewId, productId })
        .unwrap()
        .then(() => {
          showToast('Review deleted.', 'success');
        })
        .catch((err) => {
          showToast(extractApiErrorMessage(err, 'Unable to delete review.'), 'error');
        })
        .finally(() => {
          setDeletingReviewId(null);
        });
    };

    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || window.confirm('Remove this product review permanently?')) {
        runDelete();
      }
      return;
    }

    Alert.alert('Delete Review', 'Remove this product review permanently?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: runDelete },
    ]);
  };

  const handleSubmitQuestion = async () => {
    if (!product) return;
    if (questionText.trim().length < 5) {
      showToast('Enter a valid product question.', 'error');
      return;
    }
    try {
      await createQuestion({
        productId: product._id,
        vendorId: product.vendorId,
        question: questionText.trim(),
      }).unwrap();
      setQuestionSheetOpen(false);
      setQuestionText('');
      showToast('Question posted to seller!', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Could not post question.'), 'error');
    }
  };

  if (detailQuery.isLoading) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <ScreenHeader title="Product Details" showCart />
        <View style={{ padding: 16, gap: 12 }}>
          <ShimmerBox height={310} borderRadius={16} />
          <ShimmerBox width="85%" height={22} />
          <ShimmerBox width="45%" height={26} />
          <ShimmerBox height={90} borderRadius={12} />
        </View>
      </View>
    );
  }

  if (detailQuery.isError || !product) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <ScreenHeader title="Product Details" showCart />
        <View style={{ padding: 18 }}>
          <ErrorStateView
            message={extractApiErrorMessage(detailQuery.error, 'Product could not be loaded.')}
            onRetry={() => void detailQuery.refetch()}
          />
        </View>
      </View>
    );
  }

  const codLimitAmount = settingsQuery.data?.cod?.maxOrderAmount;
  const codLimitKm = settingsQuery.data?.cod?.maxDistanceKm;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title={brand?.name || 'Product Details'}
        showCart
        rightAction={
          <Pressable
            onPress={() => void handleShare()}
            style={[styles.iconBtn, { backgroundColor: colors.surfaceMuted }]}
            hitSlop={8}
          >
            <Share2 size={17} color={colors.text} />
          </Pressable>
        }
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {/* Image Gallery + Video Button */}
        <View style={[styles.galleryWrap, { backgroundColor: colors.surface }]}>
          {images.length > 0 ? (
            <FlatList
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              data={images}
              keyExtractor={(uri, idx) => `${uri}-${idx}`}
              getItemLayout={(_data, index) => ({
                length: SCREEN_WIDTH,
                offset: SCREEN_WIDTH * index,
                index,
              })}
              initialNumToRender={2}
              maxToRenderPerBatch={2}
              windowSize={3}
              onMomentumScrollEnd={(e) => {
                const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
                setGalleryIndex(idx);
              }}
              renderItem={({ item: uri }) => (
                <Pressable onPress={() => setZoomUri(uri)} style={{ width: SCREEN_WIDTH, height: 330 }}>
                  <Image
                    source={{ uri }}
                    style={styles.galleryImg}
                    contentFit="contain"
                    cachePolicy="memory-disk"
                    transition={220}
                  />
                </Pressable>
              )}
            />
          ) : (
            <View style={[styles.galleryFallback, { height: 300 }]}>
              <ShoppingBag size={52} color={colors.textMuted} />
            </View>
          )}

          {images.length > 1 ? (
            <View style={styles.dotsOverlay}>
              {images.map((_, idx) => (
                <View
                  key={idx}
                  style={[
                    styles.dot,
                    {
                      width: idx === galleryIndex ? 20 : 7,
                      backgroundColor: idx === galleryIndex ? colors.primary : colors.borderStrong,
                    },
                  ]}
                />
              ))}
            </View>
          ) : null}

          {product.videoUrl ? (
            <Pressable
              onPress={() => setShowVideoModal(true)}
              style={[styles.videoBadge, { backgroundColor: colors.primaryDark }]}
            >
              <Play size={13} color="#FFFFFF" fill="#FFFFFF" />
              <Text style={styles.videoBadgeText}>Watch Product Video</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Title, Rating & Pricing */}
        <View style={[styles.blockCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.metaTop}>
            {brand ? <BadgePill label={brand.name} tone="primary" /> : null}
            <BadgePill label={inStock ? 'In Stock' : 'Out of Stock'} tone={inStock ? 'success' : 'danger'} />
          </View>

          <Text style={[styles.productTitle, { color: colors.text }]}>{product.name}</Text>
          {product.shortDescription ? (
            <Text style={[styles.shortDesc, { color: colors.textSecondary }]}>
              {product.shortDescription}
            </Text>
          ) : null}

          <View style={styles.ratingBar}>
            <View style={[styles.ratingPill, { backgroundColor: colors.success }]}>
              <Text style={styles.ratingNum}>
                {(product.ratingAvg ?? 0) > 0 ? Number(product.ratingAvg).toFixed(1) : 'New'}
              </Text>
              {(product.ratingAvg ?? 0) > 0 ? <Star size={11} color="#FFFFFF" fill="#FFFFFF" /> : null}
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 12.5, fontWeight: '600' }}>
              {(reviewsQuery.data || []).length} Reviews · {product.salesCount || 0} Sold
            </Text>
          </View>

          <View style={styles.priceRow}>
            <Text style={[styles.priceBig, { color: colors.text }]}>{formatNPR(sellingPrice)}</Text>
            {discountPct > 0 ? (
              <>
                <Text style={[styles.mrpBig, { color: colors.textMuted }]}>
                  {formatNPR(originalPrice)}
                </Text>
                <BadgePill label={`${discountPct}% OFF`} tone="deal" />
              </>
            ) : null}
          </View>

          <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
            Tax status: {product.taxClassification || 'STANDARD_VAT'} · SKU:{' '}
            {selectedVariant?.sku || product.sku || '—'}
          </Text>
        </View>

        {/* Live Variant Selector */}
        {activeVariants.length > 0 ? (
          <View style={[styles.blockCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.blockTitle, { color: colors.text }]}>
              Select Variant ({selectedVariant?.variantName || 'Default'})
            </Text>

            {attributeGroups.length > 0 ? (
              attributeGroups.map((grp) => (
                <View key={grp.name} style={styles.attrGroup}>
                  <Text style={[styles.attrName, { color: colors.textSecondary }]}>
                    {grp.name.toUpperCase()}
                  </Text>
                  <View style={styles.attrChips}>
                    {grp.values.map((val) => {
                      const active = effectiveAttributes[grp.name] === val;
                      return (
                        <Pressable
                          key={val}
                          onPress={() => handleSelectAttribute(grp.name, val)}
                          style={[
                            styles.attrChip,
                            {
                              borderColor: active ? colors.primary : colors.borderStrong,
                              backgroundColor: active ? colors.primarySoft : colors.surface,
                              borderRadius: radii.sm,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: active ? colors.primary : colors.text,
                              fontSize: 12.5,
                              fontWeight: active ? '800' : '600',
                            }}
                          >
                            {val}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))
            ) : (
              <View style={styles.attrChips}>
                {activeVariants.map((v) => {
                  const active = v._id === selectedVariant?._id;
                  return (
                    <Pressable
                      key={v._id}
                      onPress={() => {
                        setSelectedVariantId(v._id);
                        setSelectedAttributes(v.attributes || {});
                      }}
                      style={[
                        styles.attrChip,
                        {
                          borderColor: active ? colors.primary : colors.borderStrong,
                          backgroundColor: active ? colors.primarySoft : colors.surface,
                          borderRadius: radii.sm,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? colors.primary : colors.text,
                          fontSize: 12.5,
                          fontWeight: active ? '800' : '600',
                        }}
                      >
                        {v.variantName} {!v.isAvailable ? '(Out of Stock)' : ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}

        {/* Delivery Serviceability & COD Rule Disclosure */}
        <View style={[styles.blockCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.rowBetween}>
            <View style={styles.iconRow}>
              <Truck size={18} color={colors.primary} />
              <Text style={[styles.blockTitle, { color: colors.text }]}>Delivery &amp; COD Info</Text>
            </View>
            <Pressable onPress={() => setLocationSheetOpen(true)}>
              <Text style={{ color: colors.primary, fontSize: 12.5, fontWeight: '800' }}>
                Change PIN
              </Text>
            </Pressable>
          </View>

          <View style={[styles.deliveryLine, { backgroundColor: colors.surfaceMuted, borderRadius: radii.sm }]}>
            <MapPin size={15} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
                Delivering to {location.city}, {location.province} ({location.pinCode})
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 11.5, marginTop: 2 }}>
                Exact road-distance shipping fee and COD eligibility are calculated live by the
                checkout quote engine for your cart
                {codLimitAmount ? ` (COD up to ${formatNPR(codLimitAmount)}` : ''}
                {codLimitKm ? ` within ${codLimitKm} km)` : codLimitAmount ? ')' : '.'}
              </Text>
            </View>
          </View>
        </View>

        {/* Return & Replacement Policy Summary */}
        <View style={[styles.blockCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.iconRow}>
            <ShieldCheck size={18} color={colors.success} />
            <Text style={[styles.blockTitle, { color: colors.text }]}>
              Return, Replacement &amp; Policy
            </Text>
          </View>
          {applicablePolicy ? (
            <View style={styles.policyGrid}>
              <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>
                • {applicablePolicy.isReturnable ? `${applicablePolicy.returnWindowDays}-day return window` : 'Non-returnable item'}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>
                • Replacement: {applicablePolicy.replacementAllowed ? 'Eligible' : 'Not available'} ·
                Exchange: {applicablePolicy.exchangeAllowed ? 'Eligible' : 'Not available'}
              </Text>
              {applicablePolicy.exclusionsNote ? (
                <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                  Note: {applicablePolicy.exclusionsNote}
                </Text>
              ) : null}
            </View>
          ) : (
            <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>
              Standard marketplace return and replacement terms apply.
            </Text>
          )}
        </View>

        {/* Description & Specifications */}
        {product.description || Object.keys(product.specifications || {}).length > 0 ? (
          <View style={[styles.blockCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.blockTitle, { color: colors.text }]}>Product Details</Text>
            {product.description ? (
              <Text style={[styles.descBody, { color: colors.textSecondary }]}>
                {product.description}
              </Text>
            ) : null}
            {Object.entries(product.specifications || {}).length > 0 ? (
              <View style={styles.specsTable}>
                {Object.entries(product.specifications || {}).map(([k, v]) => (
                  <View
                    key={k}
                    style={[styles.specRow, { borderBottomColor: colors.border }]}
                  >
                    <Text style={[styles.specKey, { color: colors.textMuted }]}>{k}</Text>
                    <Text style={[styles.specVal, { color: colors.text }]}>{v}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Customer Reviews */}
        <View style={[styles.blockCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.rowBetween}>
            <Text style={[styles.blockTitle, { color: colors.text }]}>
              Ratings &amp; Reviews ({(reviewsQuery.data || []).length})
            </Text>
            {!myExistingReview ? (
              <ShopixoButton
                title="Write Review"
                size="sm"
                variant="soft"
                onPress={() => {
                  if (!isAuthenticated) {
                    router.push({ pathname: '/auth/login', params: { redirect: `/products/${productId}` } });
                    return;
                  }
                  setReviewSheetOpen(true);
                }}
              />
            ) : null}
          </View>

          {(reviewsQuery.data || []).length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 12.5 }}>
              No reviews yet for this product. Be the first to rate &amp; upload a photo!
            </Text>
          ) : (
            (reviewsQuery.data || []).map((rev) => {
              const canDelete = Boolean(
                currentUser && (rev.customerId === currentUser.id || isAdminUser),
              );
              return (
                <View
                  key={rev._id}
                  style={[styles.qaItem, { borderTopColor: colors.border }]}
                >
                  <View style={styles.rowBetween}>
                    <View style={[styles.iconRow, { flexWrap: 'wrap', flex: 1 }]}>
                      <View style={[styles.ratingPill, { backgroundColor: colors.success }]}>
                        <Text style={styles.ratingNum}>{rev.rating}</Text>
                        <Star size={10} color="#FFFFFF" fill="#FFFFFF" />
                      </View>
                      <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
                        {rev.customerName || 'Samik Buyer'}
                      </Text>
                      {rev.verifiedPurchase ? (
                        <View style={styles.iconRow}>
                          <CheckCircle2 size={13} color={colors.success} />
                          <Text style={{ color: colors.success, fontSize: 11, fontWeight: '700' }}>
                            Verified Buyer
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.iconRow}>
                      <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                        {formatShortDate(rev.createdAt)}
                      </Text>
                      {canDelete ? (
                        <Pressable
                          onPress={() => handleDeleteReview(rev._id)}
                          disabled={deletingReviewId === rev._id}
                          hitSlop={8}
                          style={{ padding: 4, opacity: deletingReviewId === rev._id ? 0.5 : 1 }}
                          accessibilityLabel="Delete review"
                        >
                          <Trash2 size={15} color={colors.danger} />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                  <Text style={{ color: colors.text, fontSize: 13, lineHeight: 19 }}>{rev.comment}</Text>
                  {Array.isArray(rev.imageUrls) && rev.imageUrls.length > 0 ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reviewPhotosRow}>
                      {rev.imageUrls.map((imgUrl, idx) => (
                        <Pressable key={`${rev._id}-img-${idx}`} onPress={() => setZoomUri(imgUrl)}>
                          <Image
                            source={{ uri: imgUrl }}
                            style={[styles.reviewThumb, { borderColor: colors.border, borderRadius: radii.sm }]}
                            contentFit="cover"
                          />
                        </Pressable>
                      ))}
                    </ScrollView>
                  ) : null}
                  {rev.vendorReply ? (
                    <View style={[styles.replyBox, { backgroundColor: colors.surfaceMuted, borderRadius: radii.sm }]}>
                      <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>
                        Seller Reply
                      </Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{rev.vendorReply}</Text>
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </View>

        {/* Customer Questions & Answers */}
        <View style={[styles.blockCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.rowBetween}>
            <View style={styles.iconRow}>
              <MessageCircleQuestion size={17} color={colors.primary} />
              <Text style={[styles.blockTitle, { color: colors.text }]}>
                Questions &amp; Answers ({(questionsQuery.data || []).length})
              </Text>
            </View>
            <ShopixoButton
              title="Ask Question"
              size="sm"
              variant="outline"
              onPress={() => {
                if (!isAuthenticated) {
                  router.push({ pathname: '/auth/login', params: { redirect: `/products/${productId}` } });
                  return;
                }
                setQuestionSheetOpen(true);
              }}
            />
          </View>

          {(questionsQuery.data || []).length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 12.5 }}>
              No answered questions yet. Ask the seller anything about specifications or warranty.
            </Text>
          ) : (
            (questionsQuery.data || []).slice(0, 6).map((q) => (
              <View key={q._id} style={[styles.qaItem, { borderTopColor: colors.border }]}>
                <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
                  Q: {q.question}
                </Text>
                {q.answer ? (
                  <Text style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 }}>
                    A: {q.answer}
                  </Text>
                ) : null}
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* Sticky Bottom Action Bar */}
      <View
        style={[
          styles.stickyBar,
          shadows.floating,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        <Pressable
          onPress={() => void handleToggleWishlist()}
          style={[
            styles.wishBtn,
            {
              borderColor: wishlisted ? colors.deal : colors.borderStrong,
              backgroundColor: wishlisted ? colors.dealSoft : colors.surface,
              borderRadius: radii.md,
            },
          ]}
        >
          <Heart
            size={20}
            color={wishlisted ? colors.deal : colors.text}
            fill={wishlisted ? colors.deal : 'transparent'}
          />
        </Pressable>

        <Animated.View style={[addAnim, { flex: 1 }]}>
          {inStock && cartItem && cartItem.quantity > 0 ? (
            <View
              style={[
                styles.detailStepperBar,
                {
                  backgroundColor: colors.primarySoft,
                  borderColor: colors.primary,
                  borderRadius: radii.md,
                },
              ]}
            >
              <Pressable
                onPress={() => void handleDetailStepQty(-1)}
                disabled={updatingQty || removingCart}
                style={[styles.detailStepBtn, { backgroundColor: colors.primary }]}
                hitSlop={6}
                accessibilityLabel="Decrease quantity"
              >
                <Minus size={16} color="#FFFFFF" strokeWidth={2.6} />
              </Pressable>
              <Text style={[styles.detailStepCount, { color: colors.primary }]}>
                {cartItem.quantity}
              </Text>
              <Pressable
                onPress={() => void handleDetailStepQty(1)}
                disabled={updatingQty || removingCart}
                style={[styles.detailStepBtn, { backgroundColor: colors.primary }]}
                hitSlop={6}
                accessibilityLabel="Increase quantity"
              >
                <Plus size={16} color="#FFFFFF" strokeWidth={2.6} />
              </Pressable>
            </View>
          ) : (
            <ShopixoButton
              title={inStock ? 'Add to Cart' : 'Unavailable'}
              variant="soft"
              size="lg"
              disabled={!inStock}
              loading={addingToCart}
              icon={<ShoppingCart size={16} color={colors.primary} />}
              onPress={() => void handleCartAction(false)}
            />
          )}
        </Animated.View>

        <View style={{ flex: 1 }}>
          <ShopixoButton
            title="Buy Now"
            variant="primary"
            size="lg"
            disabled={!inStock}
            onPress={() => void handleCartAction(true)}
          />
        </View>
      </View>

      {/* Zoom Modal */}
      <Modal visible={Boolean(zoomUri)} transparent animationType="fade" onRequestClose={() => setZoomUri(null)}>
        <View style={styles.zoomOverlay}>
          <Pressable
            onPress={() => setZoomUri(null)}
            style={[styles.zoomClose, { top: insets.top + 12 }]}
          >
            <X size={24} color="#FFFFFF" />
          </Pressable>
          {zoomUri ? (
            <Image source={{ uri: zoomUri }} style={styles.zoomImage} contentFit="contain" />
          ) : null}
        </View>
      </Modal>

      {/* Video Preview Modal */}
      <Modal
        visible={showVideoModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowVideoModal(false)}
      >
        <View style={styles.zoomOverlay}>
          <Pressable
            onPress={() => setShowVideoModal(false)}
            style={[styles.zoomClose, { top: insets.top + 12 }]}
          >
            <X size={24} color="#FFFFFF" />
          </Pressable>
          {product.videoUrl ? <ProductVideoPreview uri={product.videoUrl} /> : null}
        </View>
      </Modal>

      <LocationSelectorSheet
        visible={locationSheetOpen}
        onClose={() => setLocationSheetOpen(false)}
      />

      {/* Customer Review Modal with Photo Upload & Rating */}
      <AnimatedBottomSheet
        visible={reviewSheetOpen}
        onClose={() => setReviewSheetOpen(false)}
        title="Write Product Review"
        subtitle={
          eligibleReviewOrders.length > 0
            ? 'Verified buyer order matched automatically'
            : 'Rate this product and attach photos'
        }
      >
        {myExistingReview ? (
          <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
            You already reviewed this product. Delete your existing review below if you want to submit a new one.
          </Text>
        ) : (
          <>
            <View style={styles.ratingPickerRow}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Pressable key={star} onPress={() => setReviewRating(star)} hitSlop={6}>
                  <Star
                    size={28}
                    color={colors.warning}
                    fill={star <= reviewRating ? colors.warning : 'transparent'}
                  />
                </Pressable>
              ))}
            </View>
            <ShopixoInput
              label="Your Review"
              value={reviewComment}
              onChangeText={setReviewComment}
              placeholder="Share build quality, sizing, and delivery experience..."
              multiline
              numberOfLines={4}
              style={{ minHeight: 84, textAlignVertical: 'top' }}
            />
            <View style={{ gap: 8 }}>
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
                Add Photos ({reviewImages.length}/6)
              </Text>
              <View style={styles.iconRow}>
                <ShopixoButton
                  title="Camera"
                  size="sm"
                  variant="outline"
                  loading={uploadingReviewPhoto}
                  icon={<Camera size={14} color={colors.text} />}
                  onPress={() => void handlePickReviewPhoto(true)}
                />
                <ShopixoButton
                  title="Gallery"
                  size="sm"
                  variant="outline"
                  loading={uploadingReviewPhoto}
                  icon={<ImageIcon size={14} color={colors.text} />}
                  onPress={() => void handlePickReviewPhoto(false)}
                />
              </View>
              {reviewImages.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.reviewPhotosRow}
                >
                  {reviewImages.map((imgUrl, idx) => (
                    <View key={`${imgUrl}-${idx}`} style={styles.reviewDraftThumbWrap}>
                      <Image
                        source={{ uri: imgUrl }}
                        style={[styles.reviewThumb, { borderColor: colors.border, borderRadius: radii.sm }]}
                        contentFit="cover"
                      />
                      <Pressable
                        onPress={() =>
                          setReviewImages((prev) => prev.filter((_, i) => i !== idx))
                        }
                        style={[styles.reviewThumbRemove, { backgroundColor: colors.danger }]}
                        hitSlop={6}
                      >
                        <X size={11} color="#FFFFFF" />
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              ) : null}
            </View>
            <ShopixoButton
              title="Submit Review"
              size="lg"
              fullWidth
              loading={submittingReview}
              disabled={uploadingReviewPhoto}
              onPress={() => void handleSubmitReview()}
            />
          </>
        )}
      </AnimatedBottomSheet>

      {/* Question Modal */}
      <AnimatedBottomSheet
        visible={questionSheetOpen}
        onClose={() => setQuestionSheetOpen(false)}
        title="Ask Seller a Question"
      >
        <ShopixoInput
          label="Your Question"
          value={questionText}
          onChangeText={setQuestionText}
          placeholder="Ask about warranty, included accessories, or dimensions..."
          multiline
          numberOfLines={3}
          style={{ minHeight: 74, textAlignVertical: 'top' }}
        />
        <ShopixoButton
          title="Post Question"
          size="lg"
          fullWidth
          loading={submittingQuestion}
          onPress={() => void handleSubmitQuestion()}
        />
      </AnimatedBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { paddingBottom: 34, gap: 10 },
  galleryWrap: { width: '100%' },
  galleryImg: { width: '100%', height: '100%' },
  galleryFallback: { alignItems: 'center', justifyContent: 'center' },
  dotsOverlay: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  dot: { height: 7, borderRadius: 99 },
  videoBadge: {
    position: 'absolute',
    bottom: 24,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  videoBadgeText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  blockCard: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  metaTop: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  productTitle: { fontSize: 18, fontWeight: '800', lineHeight: 24 },
  shortDesc: { fontSize: 13, lineHeight: 19 },
  ratingBar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  ratingNum: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  priceBig: { fontSize: 23, fontWeight: '900' },
  mrpBig: { fontSize: 14, textDecorationLine: 'line-through' },
  blockTitle: { fontSize: 15, fontWeight: '800' },
  attrGroup: { gap: 6 },
  attrName: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  attrChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  attrChip: { borderWidth: 1.3, paddingHorizontal: 13, paddingVertical: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  deliveryLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12 },
  policyGrid: { gap: 4 },
  descBody: { fontSize: 13.5, lineHeight: 21 },
  specsTable: { marginTop: 4 },
  specRow: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  specKey: { width: '42%', fontSize: 12.5, fontWeight: '600' },
  specVal: { flex: 1, fontSize: 12.5, fontWeight: '700' },
  qaItem: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 6 },
  replyBox: { padding: 10, gap: 3 },
  stickyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  wishBtn: {
    width: 50,
    height: 50,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailStepperBar: {
    height: 50,
    borderWidth: 1.3,
    paddingHorizontal: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  detailStepBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailStepCount: {
    fontSize: 16,
    fontWeight: '800',
    minWidth: 28,
    textAlign: 'center',
  },
  zoomOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomClose: { position: 'absolute', right: 18, zIndex: 20, padding: 8 },
  zoomImage: { width: SCREEN_WIDTH, height: '80%' },
  videoBox: { width: SCREEN_WIDTH, height: 280 },
  ratingPickerRow: { flexDirection: 'row', gap: 10, justifyContent: 'center', paddingVertical: 6 },
  reviewPhotosRow: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  reviewThumb: { width: 64, height: 64, borderWidth: 1 },
  reviewDraftThumbWrap: { position: 'relative' },
  reviewThumbRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
