import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import {
  Bell,
  Camera,
  MapPin,
  Mic,
  Search,
  ShoppingCart,
  Tag,
  Zap,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { LocationSelectorSheet } from '@/components/common/LocationSelectorSheet';
import { PaginationFooter } from '@/components/common/PaginationFooter';
import { ErrorStateView } from '@/components/common/StateViews';
import { ProductCard } from '@/components/product/ProductCard';
import { ProductCarouselSection } from '@/components/product/ProductCarouselSection';
import { ProductCardSkeleton, ShimmerBox } from '@/components/skeletons/ShimmerBox';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import { flattenCartItems, useGetCartQuery } from '@/features/cart/cartApi';
import {
  useGetPublicBannersQuery,
  useGetPublicCategoriesQuery,
  useGetPublicProductsQuery,
} from '@/features/catalog/catalogApi';
import { useGetMyNotificationsQuery } from '@/features/notifications/notificationApi';
import { resetFilters, updateFilters } from '@/features/search/searchSlice';
import { useDeliveryLocation } from '@/hooks/useDeliveryLocation';
import { usePaginatedProducts } from '@/hooks/usePaginatedProducts';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { CategoryItem, ProductItem } from '@/types/api';
import { getCategoryIcon } from '@/utils/categoryIcons';
import { calcDiscountPercentage, extractApiErrorMessage } from '@/utils/formatters';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const BANNER_GAP = 10;
const BANNER_WIDTH = SCREEN_WIDTH - 46;
const BANNER_INTERVAL = BANNER_WIDTH + BANNER_GAP;

interface PromoSlide {
  id: string;
  eyebrow: string;
  headline: string;
  cta: string;
  gradient: readonly [string, string];
  stripeColor: string;
  bannerImageUrl?: string | null;
  isYellowFirst?: boolean;
  showcaseProducts: ProductItem[];
  onPress: () => void;
}

export default function HomeScreen() {
  const { colors } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const location = useDeliveryLocation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const recentIds = useAppSelector((s) => s.recentlyViewed.productIds);
  const liveNotifications = useAppSelector((s) => s.notificationsLive.liveItems);

  const [locationSheetOpen, setLocationSheetOpen] = useState(false);
  const [bannerIndex, setBannerIndex] = useState(0);
  const bannerListRef = useRef<FlatList<PromoSlide>>(null);

  const categoriesQuery = useGetPublicCategoriesQuery();
  const appBannersQuery = useGetPublicBannersQuery({ platform: 'APP', placement: 'HOME_TOP' });
  const popularQuery = useGetPublicProductsQuery({ page: 1, limit: 24, sort: 'popular' });
  const ratingQuery = useGetPublicProductsQuery({ page: 1, limit: 16, sort: 'rating' });
  const newestQuery = useGetPublicProductsQuery({ page: 1, limit: 16, sort: 'newest' });
  const discoverFeed = usePaginatedProducts({ limit: 10, sort: 'popular' });
  const { cartCount } = useGetCartQuery(undefined, {
    skip: !isAuthenticated,
    selectFromResult: ({ data }) => ({
      cartCount: flattenCartItems(data).reduce((sum, item) => sum + item.quantity, 0),
    }),
  });
  const notifQuery = useGetMyNotificationsQuery(undefined, { skip: !isAuthenticated });

  const rootCategories = useMemo(
    () => (categoriesQuery.data || []).filter((c: CategoryItem) => !c.parentCategoryId && c.isActive !== false),
    [categoriesQuery.data],
  );

  const popularProducts = useMemo(
    () => popularQuery.data?.items || [],
    [popularQuery.data?.items],
  );
  const topRatedProducts = useMemo(
    () => ratingQuery.data?.items || [],
    [ratingQuery.data?.items],
  );
  const newestProducts = useMemo(
    () => newestQuery.data?.items || [],
    [newestQuery.data?.items],
  );

  const topDeals = useMemo(() => {
    const combined = [...popularProducts, ...newestProducts];
    const uniqueMap = new Map<string, ProductItem>();
    for (const p of combined) {
      if (calcDiscountPercentage(p.basePrice, p.discountPrice) > 0) {
        uniqueMap.set(p._id, p);
      }
    }
    return Array.from(uniqueMap.values()).sort(
      (a, b) =>
        calcDiscountPercentage(b.basePrice, b.discountPrice) -
        calcDiscountPercentage(a.basePrice, a.discountPrice),
    );
  }, [popularProducts, newestProducts]);

  const bestSellers = useMemo(
    () => (topRatedProducts.length > 0 ? topRatedProducts : popularProducts),
    [topRatedProducts, popularProducts],
  );

  const bannerShowcaseProducts = useMemo(() => {
    const pool = [...topDeals, ...popularProducts, ...newestProducts];
    const seen = new Set<string>();
    const picked: ProductItem[] = [];
    for (const item of pool) {
      if (item.mainImageUrl && !seen.has(item._id)) {
        seen.add(item._id);
        picked.push(item);
      }
      if (picked.length === 3) break;
    }
    return picked;
  }, [topDeals, popularProducts, newestProducts]);

  const recentlyViewedProducts = useMemo(() => {
    if (recentIds.length === 0) return [];
    const pool = [...popularProducts, ...topRatedProducts, ...newestProducts];
    const map = new Map<string, ProductItem>(pool.map((p) => [p._id, p]));
    return recentIds.map((id) => map.get(id)).filter((x): x is ProductItem => Boolean(x));
  }, [recentIds, popularProducts, topRatedProducts, newestProducts]);

  const unreadNotificationsCount = useMemo(() => {
    const fetched = (notifQuery.data || []).filter((n) => !n.isRead).length;
    const liveOnly = liveNotifications.filter(
      (l) => !l.isRead && !(notifQuery.data || []).some((f) => f._id === l._id),
    ).length;
    return fetched + liveOnly;
  }, [notifQuery.data, liveNotifications]);

  const maxDiscountPct = useMemo(() => {
    if (topDeals.length === 0) return 50;
    return Math.max(...topDeals.map((d) => calcDiscountPercentage(d.basePrice, d.discountPrice)));
  }, [topDeals]);

  const promoSlides: PromoSlide[] = useMemo(() => {
    const serverSlides = appBannersQuery.data || [];
    if (serverSlides.length > 0) {
      return serverSlides.map((b, idx) => {
        const slideProducts =
          b.featuredProducts && b.featuredProducts.length > 0
            ? b.featuredProducts.slice(0, 3)
            : bannerShowcaseProducts;
        return {
          id: b._id,
          eyebrow: b.eyebrow,
          headline: b.headline,
          cta: b.ctaLabel || 'Shop Now',
          gradient: [b.gradientFrom || '#0B4CD4', b.gradientTo || '#1662F0'] as const,
          stripeColor: b.accentColor || '#FFD400',
          bannerImageUrl: b.bannerImageUrl || null,
          isYellowFirst: idx % 2 === 1,
          showcaseProducts: slideProducts,
          onPress: () => {
            if (b.targetType === 'DEALS') {
              router.push('/(tabs)/deals');
            } else if (b.targetType === 'PRODUCT' && (b.targetId || slideProducts[0]?._id)) {
              router.push({
                pathname: '/products/[id]',
                params: { id: b.targetId || slideProducts[0]._id },
              });
            } else if (b.targetType === 'CATEGORY' && b.targetId) {
              dispatch(resetFilters());
              dispatch(updateFilters({ categoryId: b.targetId }));
              router.push('/products');
            } else {
              dispatch(resetFilters());
              router.push('/products');
            }
          },
        };
      });
    }

    const firstCat = rootCategories[0];
    return [
      {
        id: 'savings-event',
        eyebrow: 'BIG SAVINGS EVENT',
        headline: `UP TO ${maxDiscountPct}% OFF`,
        cta: 'Shop Now',
        gradient: ['#0B4CD4', '#1662F0'],
        stripeColor: '#FFD400',
        showcaseProducts: bannerShowcaseProducts,
        onPress: () => router.push('/(tabs)/deals'),
      },
      {
        id: 'flash-spotlight',
        eyebrow: firstCat ? `${firstCat.name.toUpperCase()} DEALS` : 'WEEKLY SPOTLIGHT',
        headline: firstCat ? `TOP ${firstCat.name.toUpperCase()} PICKS` : 'VERIFIED BEST SELLERS',
        cta: 'Explore Now',
        gradient: ['#0A3B9E', '#1253D4'],
        stripeColor: '#FFD400',
        isYellowFirst: true,
        showcaseProducts: bannerShowcaseProducts,
        onPress: () => {
          dispatch(resetFilters());
          if (firstCat) dispatch(updateFilters({ categoryId: firstCat._id }));
          router.push('/products');
        },
      },
    ];
  }, [appBannersQuery.data, bannerShowcaseProducts, dispatch, maxDiscountPct, rootCategories]);

  useEffect(() => {
    if (promoSlides.length <= 1) return;
    const timer = setInterval(() => {
      setBannerIndex((prev) => {
        const next = (prev + 1) % promoSlides.length;
        bannerListRef.current?.scrollToIndex({ index: next, animated: true });
        return next;
      });
    }, 5200);
    return () => clearInterval(timer);
  }, [promoSlides.length]);

  const onRefresh = () => {
    void appBannersQuery.refetch();
    void categoriesQuery.refetch();
    void popularQuery.refetch();
    void ratingQuery.refetch();
    void newestQuery.refetch();
    void discoverFeed.refresh();
  };

  const refreshing =
    popularQuery.isFetching ||
    categoriesQuery.isFetching ||
    newestQuery.isFetching ||
    discoverFeed.isFetching;

  const onBannerScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / BANNER_INTERVAL);
    if (idx >= 0 && idx < promoSlides.length) setBannerIndex(idx);
  };

  const homeHeaderSections = (
    <View>
      {/* Clean Circular Outlined Quick Categories Strip */}
      <View style={[styles.catBand, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catStrip}
          >
            {categoriesQuery.isLoading && rootCategories.length === 0 ? (
              [0, 1, 2, 3, 4, 5].map((idx) => (
                <View key={idx} style={styles.catChip}>
                  <ShimmerBox width={52} height={52} borderRadius={26} />
                  <ShimmerBox width={46} height={11} borderRadius={4} />
                </View>
              ))
            ) : (
              <>
                {rootCategories.map((cat) => {
                  const Icon = getCategoryIcon(cat.name);
                  return (
                    <Pressable
                      key={cat._id}
                      onPress={() => {
                        dispatch(resetFilters());
                        dispatch(updateFilters({ categoryId: cat._id }));
                        router.push('/products');
                      }}
                      style={styles.catChip}
                    >
                      <View
                        style={[
                          styles.catCircle,
                          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                        ]}
                      >
                        <Icon size={21} color={colors.text} strokeWidth={1.55} />
                      </View>
                      <Text style={[styles.catLabel, { color: colors.text }]} numberOfLines={1}>
                        {cat.name}
                      </Text>
                    </Pressable>
                  );
                })}

                <Pressable
                  onPress={() => router.push('/(tabs)/deals')}
                  style={styles.catChip}
                >
                  <View
                    style={[
                      styles.catCircle,
                      { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                    ]}
                  >
                    <Tag size={21} color={colors.text} strokeWidth={1.55} />
                  </View>
                  <Text style={[styles.catLabel, { color: colors.text }]} numberOfLines={1}>
                    Offers
                  </Text>
                </Pressable>
              </>
            )}
          </ScrollView>
        </View>

        {/* Blue & Yellow Geometric Hero Carousel with Next-Card Edge Peek */}
        <View style={styles.bannerSection}>
          <FlatList
            ref={bannerListRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={BANNER_INTERVAL}
            decelerationRate="fast"
            data={promoSlides}
            keyExtractor={(item) => item.id}
            onMomentumScrollEnd={onBannerScroll}
            contentContainerStyle={styles.bannerListContent}
            getItemLayout={(_d, index) => ({
              length: BANNER_INTERVAL,
              offset: BANNER_INTERVAL * index,
              index,
            })}
            initialNumToRender={2}
            maxToRenderPerBatch={2}
            windowSize={3}
            renderItem={({ item }) => (
              <Pressable onPress={item.onPress} style={{ width: BANNER_WIDTH }}>
                <LinearGradient
                  colors={item.gradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.bannerCard, { borderRadius: 16 }]}
                >
                  {item.bannerImageUrl ? (
                    <Image
                      source={{ uri: item.bannerImageUrl }}
                      style={[StyleSheet.absoluteFill, { opacity: 0.24 }]}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : null}
                  {/* Yellow geometric stripes matching screenshot */}
                  {item.isYellowFirst ? (
                    <View style={[styles.yellowLeftPeek, { backgroundColor: item.stripeColor }]} />
                  ) : null}
                  <View style={[styles.yellowStripeLarge, { backgroundColor: item.stripeColor }]} />
                  <View style={[styles.yellowStripeThin, { backgroundColor: item.stripeColor }]} />

                  {/* Top-right lightning bolt badge */}
                  <View style={styles.lightningBadge}>
                    <Zap size={16} color="#FFD400" fill="#FFD400" />
                  </View>

                  {/* Left Promo Text & Yellow Shop Now CTA */}
                  <View style={styles.bannerLeftCol}>
                    <Text style={styles.bannerEyebrow} numberOfLines={1}>
                      {item.eyebrow}
                    </Text>
                    <Text style={styles.bannerHeadline} numberOfLines={2}>
                      {item.headline}
                    </Text>
                    <View style={styles.bannerCta}>
                      <Text style={styles.bannerCtaText}>{item.cta}</Text>
                    </View>
                  </View>

                  {/* Right Showcase Product Previews (Admin/Seller Curated per Banner) */}
                  <View style={styles.bannerArtCol} pointerEvents="none">
                    {item.showcaseProducts[0]?.mainImageUrl ? (
                      <View style={[styles.showcaseCardMain, styles.showcaseShadow]}>
                        <Image
                          source={{ uri: item.showcaseProducts[0].mainImageUrl }}
                          style={styles.showcaseImg}
                          contentFit="contain"
                        />
                      </View>
                    ) : null}
                    {item.showcaseProducts[1]?.mainImageUrl ? (
                      <View style={[styles.showcaseCardTop, styles.showcaseShadow]}>
                        <Image
                          source={{ uri: item.showcaseProducts[1].mainImageUrl }}
                          style={styles.showcaseImg}
                          contentFit="contain"
                        />
                      </View>
                    ) : null}
                    {item.showcaseProducts[2]?.mainImageUrl ? (
                      <View style={[styles.showcaseCardBottom, styles.showcaseShadow]}>
                        <Image
                          source={{ uri: item.showcaseProducts[2].mainImageUrl }}
                          style={styles.showcaseImg}
                          contentFit="contain"
                        />
                      </View>
                    ) : null}
                  </View>

                  {/* Inside-Banner Pill Dots */}
                  <View style={styles.bannerDotsRow} pointerEvents="none">
                    {promoSlides.map((s, idx) => (
                      <View
                        key={s.id}
                        style={[
                          styles.bannerDot,
                          {
                            width: idx === bannerIndex ? 18 : 5,
                            backgroundColor:
                              idx === bannerIndex ? '#FFFFFF' : 'rgba(255,255,255,0.45)',
                          },
                        ]}
                      />
                    ))}
                  </View>
                </LinearGradient>
              </Pressable>
            )}
          />
        </View>

        {popularQuery.isError ? (
          <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
            <ErrorStateView
              title="Could not reach marketplace catalog"
              message={extractApiErrorMessage(popularQuery.error)}
              onRetry={onRefresh}
            />
          </View>
        ) : null}

        <ProductCarouselSection
          title="Trending Products"
          products={popularProducts}
          loading={popularQuery.isLoading}
          onViewAll={() => {
            dispatch(resetFilters());
            dispatch(updateFilters({ sort: 'popular' }));
            router.push('/products');
          }}
        />

        <ProductCarouselSection
          title="Best Sellers"
          products={bestSellers}
          loading={ratingQuery.isLoading && popularQuery.isLoading}
          onViewAll={() => {
            dispatch(resetFilters());
            dispatch(updateFilters({ sort: 'rating' }));
            router.push('/products');
          }}
        />

        <ProductCarouselSection
          title="Top Deals"
          products={topDeals}
          loading={popularQuery.isLoading}
          onViewAll={() => router.push('/(tabs)/deals')}
        />

        <ProductCarouselSection
          title="New Arrivals"
          products={newestProducts}
          loading={newestQuery.isLoading}
          onViewAll={() => {
            dispatch(resetFilters());
            dispatch(updateFilters({ sort: 'newest' }));
            router.push('/products');
          }}
        />

        {recentlyViewedProducts.length > 0 ? (
          <ProductCarouselSection
            title="Recently Viewed"
            products={recentlyViewedProducts}
          />
        ) : null}

      <View style={styles.discoverSectionHeader}>
        <View style={styles.storesHeader}>
          <Text style={[styles.storesTitle, { color: colors.text }]}>
            Explore More Products
          </Text>
          <Pressable
            onPress={() => {
              dispatch(resetFilters());
              router.push('/products');
            }}
            hitSlop={8}
          >
            <Text style={[styles.viewStoresText, { color: colors.primary }]}>See All</Text>
          </Pressable>
        </View>
        {discoverFeed.isLoading && discoverFeed.items.length === 0 ? (
          <View style={styles.discoverSkeletonRow}>
            <ProductCardSkeleton />
            <ProductCardSkeleton />
          </View>
        ) : null}
      </View>
    </View>
  );

  const discoverKeyExtractor = useCallback((item: ProductItem) => item._id, []);
  const renderDiscoverItem = useCallback(
    ({ item }: { item: ProductItem }) => (
      <View style={styles.discoverGridCol}>
        <ProductCard product={item} mode="grid" />
      </View>
    ),
    [],
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {/* Crisp White Brand Header + Right-Aligned Bell/Cart + Deliver-to + Search */}
      <View
        style={[
          styles.headerShell,
          {
            paddingTop: insets.top + 6,
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <View style={styles.brandRow}>
          <Pressable onPress={onRefresh} hitSlop={6}>
            <Image
              source={require('@/assets/images/shopixo-logo.png')}
              style={styles.brandLogo}
              contentFit="contain"
            />
          </Pressable>

          <View style={styles.rightHeaderBlock}>
            <View style={styles.headerIconsRow}>
              <Pressable
                onPress={() => router.push('/notifications')}
                style={styles.iconTouch}
                hitSlop={8}
                accessibilityLabel="Notifications"
              >
                <Bell size={22} color={colors.text} strokeWidth={1.85} />
                {unreadNotificationsCount > 0 ? (
                  <View style={[styles.bellDot, { backgroundColor: colors.primary, borderColor: colors.surface }]} />
                ) : null}
              </Pressable>

              <Pressable
                onPress={() => router.push('/(tabs)/cart')}
                style={styles.iconTouch}
                hitSlop={8}
                accessibilityLabel="Shopping Cart"
              >
                <ShoppingCart size={22} color={colors.text} strokeWidth={1.85} />
                {cartCount > 0 ? (
                  <View style={[styles.cartBadge, { backgroundColor: colors.primary, borderColor: colors.surface }]}>
                    <Text style={styles.cartBadgeText}>
                      {cartCount > 9 ? '9+' : cartCount}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            </View>

            <Pressable
              onPress={() => setLocationSheetOpen(true)}
              style={styles.deliverRow}
              hitSlop={6}
            >
              <MapPin size={13} color={colors.textMuted} />
              <Text style={[styles.deliverPrefix, { color: colors.textSecondary }]} numberOfLines={1}>
                Deliver to{' '}
                <Text style={[styles.deliverCity, { color: colors.text }]}>
                  {location.city}
                </Text>
              </Text>
            </Pressable>
          </View>
        </View>

        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
              borderRadius: 12,
            },
          ]}
        >
          <Pressable
            onPress={() => router.push('/search')}
            style={styles.searchTextTrigger}
          >
            <Search size={18} color={colors.textMuted} />
            <Text style={[styles.searchPlaceholder, { color: colors.textMuted }]} numberOfLines={1}>
              Search for products, brands, more...
            </Text>
          </Pressable>

          <View style={styles.searchTrailingActions}>
            <Pressable
              onPress={() => router.push({ pathname: '/search', params: { mode: 'camera' } })}
              hitSlop={8}
              accessibilityLabel="Visual search with photo"
            >
              <Camera size={18} color={colors.textMuted} strokeWidth={1.8} />
            </Pressable>
            <Pressable
              onPress={() => router.push({ pathname: '/search', params: { mode: 'voice' } })}
              hitSlop={8}
              accessibilityLabel="Voice search"
            >
              <Mic size={18} color={colors.textMuted} strokeWidth={1.8} />
            </Pressable>
          </View>
        </View>
      </View>

      <FlatList
        data={discoverFeed.items}
        keyExtractor={discoverKeyExtractor}
        numColumns={2}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
        updateCellsBatchingPeriod={40}
        removeClippedSubviews={Platform.OS === 'android'}
        columnWrapperStyle={styles.discoverGridRow}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        onEndReachedThreshold={0.35}
        onEndReached={() => void discoverFeed.loadMore()}
        ListHeaderComponent={homeHeaderSections}
        ListFooterComponent={
          <PaginationFooter
            loadingMore={discoverFeed.loadingMore}
            hasMore={discoverFeed.hasMore}
            itemCount={discoverFeed.items.length}
            totalCount={discoverFeed.totalCount}
            error={discoverFeed.loadMoreError}
            onLoadMore={() => void discoverFeed.loadMore()}
            itemLabel="products"
          />
        }
        renderItem={renderDiscoverItem}
      />

      <LocationSelectorSheet
        visible={locationSheetOpen}
        onClose={() => setLocationSheetOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerShell: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 10,
    borderBottomWidth: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandLogo: {
    width: 146,
    height: 44,
  },
  rightHeaderBlock: {
    alignItems: 'flex-end',
    gap: 5,
    flexShrink: 1,
  },
  headerIconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingTop: 2,
  },
  iconTouch: {
    position: 'relative',
    padding: 2,
  },
  bellDot: {
    position: 'absolute',
    top: 1,
    right: 1,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  cartBadge: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 17,
    height: 17,
    borderRadius: 8.5,
    borderWidth: 1.5,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },
  deliverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 185,
  },
  deliverPrefix: {
    fontSize: 12,
    fontWeight: '500',
  },
  deliverCity: {
    fontWeight: '700',
  },
  searchBar: {
    height: 44,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchTextTrigger: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    height: '100%',
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '400',
  },
  searchTrailingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  scrollContent: {
    paddingBottom: 28,
  },
  catBand: {
    borderBottomWidth: 1,
  },
  catStrip: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  catChip: {
    width: 58,
    alignItems: 'center',
    gap: 6,
  },
  catCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catLabel: {
    fontSize: 11.5,
    fontWeight: '500',
    textAlign: 'center',
  },
  bannerSection: {
    marginTop: 14,
  },
  bannerListContent: {
    paddingHorizontal: 16,
    gap: BANNER_GAP,
  },
  bannerCard: {
    height: 158,
    paddingHorizontal: 18,
    paddingVertical: 18,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  yellowLeftPeek: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 16,
  },
  yellowStripeLarge: {
    position: 'absolute',
    right: -28,
    top: -36,
    width: 112,
    height: 230,
    transform: [{ rotate: '16deg' }],
    opacity: 0.94,
  },
  yellowStripeThin: {
    position: 'absolute',
    right: 92,
    top: -30,
    width: 16,
    height: 220,
    transform: [{ rotate: '16deg' }],
    opacity: 0.85,
  },
  lightningBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1049B8',
    borderWidth: 1.5,
    borderColor: '#FFD400',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  bannerLeftCol: {
    width: '58%',
    zIndex: 3,
    gap: 5,
    paddingBottom: 10,
  },
  bannerEyebrow: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  bannerHeadline: {
    color: '#FFD400',
    fontSize: 21,
    fontWeight: '900',
    lineHeight: 25,
  },
  bannerCta: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFD400',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 8,
    marginTop: 4,
  },
  bannerCtaText: {
    color: '#0F172A',
    fontSize: 12,
    fontWeight: '800',
  },
  bannerArtCol: {
    width: '40%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 3,
  },
  showcaseShadow: {
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  showcaseCardMain: {
    position: 'absolute',
    left: 2,
    top: 16,
    width: 66,
    height: 66,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    padding: 6,
  },
  showcaseCardTop: {
    position: 'absolute',
    right: 26,
    top: 4,
    width: 50,
    height: 50,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    padding: 5,
  },
  showcaseCardBottom: {
    position: 'absolute',
    right: 6,
    bottom: 14,
    width: 72,
    height: 50,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    padding: 5,
  },
  showcaseImg: {
    width: '100%',
    height: '100%',
  },
  bannerDotsRow: {
    position: 'absolute',
    bottom: 9,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
    zIndex: 4,
  },
  bannerDot: {
    height: 5,
    borderRadius: 99,
  },
  storesHeader: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  storesTitle: {
    fontSize: 17.5,
    fontWeight: '800',
  },
  viewStoresText: {
    fontSize: 13,
    fontWeight: '700',
  },
  discoverSectionHeader: {
    marginTop: 22,
    marginBottom: 12,
    gap: 12,
  },
  discoverSkeletonRow: {
    paddingHorizontal: 14,
    flexDirection: 'row',
    gap: 12,
  },
  discoverGridRow: {
    paddingHorizontal: 14,
    gap: 10,
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  discoverGridCol: {
    width: '48.5%',
  },
});
