import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import {
  ArrowRight,
  Bell,
  Camera,
  Flame,
  MapPin,
  Mic,
  Search,
  ShoppingCart,
  Tag,
  X,
  Zap,
} from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { LocationSelectorSheet } from '@/components/common/LocationSelectorSheet';
import { PaginationFooter } from '@/components/common/PaginationFooter';
import { EmptyStateView, ErrorStateView } from '@/components/common/StateViews';
import { ProductCard } from '@/components/product/ProductCard';
import { ProductCardSkeleton } from '@/components/skeletons/ShimmerBox';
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
import type { CategoryItem } from '@/types/api';
import { calcDiscountPercentage, extractApiErrorMessage } from '@/utils/formatters';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const BANNER_GAP = 10;
const DEAL_BANNER_WIDTH = SCREEN_WIDTH - 46;
const DEAL_BANNER_INTERVAL = DEAL_BANNER_WIDTH + BANNER_GAP;

type DealQuickFilter = 'ALL' | 'FLASH' | 'UNDER_3000';

function getMidnightCountdown() {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(23, 59, 59, 999);
  const diffSec = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
  const hrs = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const mins = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const secs = String(diffSec % 60).padStart(2, '0');
  return { hrs, mins, secs };
}

function getShortCatLabel(name: string): string {
  if (name.includes('&')) {
    const first = name.split('&')[0]?.trim();
    if (first === 'Clothing') return 'Fashion';
    if (first) return first;
  }
  return name;
}

const DealCountdownRow = memo(function DealCountdownRow({
  accentColor,
}: {
  accentColor: string;
}) {
  const [countdown, setCountdown] = useState(() => getMidnightCountdown());

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown(getMidnightCountdown());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <View style={styles.countdownRow}>
      <Text style={styles.endsInLabel}>Ends in</Text>
      <View style={[styles.timeBox, { backgroundColor: accentColor }]}>
        <Text style={styles.timeBoxText}>{countdown.hrs}h</Text>
      </View>
      <Text style={styles.timeColon}>:</Text>
      <View style={[styles.timeBox, { backgroundColor: accentColor }]}>
        <Text style={styles.timeBoxText}>{countdown.mins}m</Text>
      </View>
      <Text style={styles.timeColon}>:</Text>
      <View style={[styles.timeBox, { backgroundColor: accentColor }]}>
        <Text style={styles.timeBoxText}>{countdown.secs}s</Text>
      </View>
    </View>
  );
});

export default function DealsTabScreen() {
  const { colors, radii } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const location = useDeliveryLocation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const liveNotifications = useAppSelector((s) => s.notificationsLive.liveItems);

  const [locationSheetOpen, setLocationSheetOpen] = useState(false);
  const [dealSearch, setDealSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<DealQuickFilter>('ALL');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  const categoriesQuery = useGetPublicCategoriesQuery();
  const dealsBannersQuery = useGetPublicBannersQuery({ platform: 'APP', placement: 'DEALS_BANNER' });
  const popularFeed = usePaginatedProducts({
    limit: 12,
    categoryId: selectedCategoryId || undefined,
    q: dealSearch.trim() || undefined,
    sort: 'popular',
  });
  const newestQuery = useGetPublicProductsQuery({
    page: 1,
    limit: 20,
    categoryId: selectedCategoryId || undefined,
    q: dealSearch.trim() || undefined,
    sort: 'newest',
  });
  const { cartCount } = useGetCartQuery(undefined, {
    skip: !isAuthenticated,
    selectFromResult: ({ data }) => ({
      cartCount: flattenCartItems(data).reduce((sum, item) => sum + item.quantity, 0),
    }),
  });
  const notifQuery = useGetMyNotificationsQuery(undefined, { skip: !isAuthenticated });

  const unreadCount = useMemo(() => {
    const fetched = (notifQuery.data || []).filter((n) => !n.isRead).length;
    const liveOnly = liveNotifications.filter(
      (l) => !l.isRead && !(notifQuery.data || []).some((f) => f._id === l._id),
    ).length;
    return fetched + liveOnly;
  }, [notifQuery.data, liveNotifications]);

  const discountedProducts = useMemo(() => {
    const merged = [...popularFeed.items, ...(newestQuery.data?.items || [])];
    const map = new Map<string, (typeof merged)[number]>();
    const minPct = quickFilter === 'FLASH' ? 18 : 1;

    for (const item of merged) {
      const pct = calcDiscountPercentage(item.basePrice, item.discountPrice);
      const effectivePrice =
        item.discountPrice && item.discountPrice > 0 && item.discountPrice < item.basePrice
          ? item.discountPrice
          : item.basePrice;
      if (pct >= minPct && (quickFilter !== 'UNDER_3000' || effectivePrice <= 3000)) {
        map.set(item._id, item);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        calcDiscountPercentage(b.basePrice, b.discountPrice) -
        calcDiscountPercentage(a.basePrice, a.discountPrice),
    );
  }, [popularFeed.items, newestQuery.data?.items, quickFilter]);

  const maxDiscountPct = useMemo(() => {
    if (discountedProducts.length === 0) return 50;
    return Math.max(
      ...discountedProducts.map((p) => calcDiscountPercentage(p.basePrice, p.discountPrice)),
    );
  }, [discountedProducts]);

  const leadDealProduct = discountedProducts[0];
  const rootCategories = useMemo(
    () => (categoriesQuery.data || []).filter((c: CategoryItem) => !c.parentCategoryId && c.isActive !== false),
    [categoriesQuery.data],
  );

  const isLoading = popularFeed.isLoading && discountedProducts.length === 0;
  const isFetching = popularFeed.isFetching || newestQuery.isFetching;

  const onRefresh = () => {
    void dealsBannersQuery.refetch();
    void popularFeed.refresh();
    void newestQuery.refetch();
    void categoriesQuery.refetch();
  };

  const openFilteredCatalog = useCallback(() => {
    dispatch(resetFilters());
    dispatch(
      updateFilters({
        categoryId: selectedCategoryId || null,
        q: dealSearch.trim(),
        maxPrice: quickFilter === 'UNDER_3000' ? 3000 : null,
        minDiscountPct: quickFilter === 'FLASH' ? 18 : 5,
        sort: 'discount_desc',
      }),
    );
    router.push('/products');
  }, [dispatch, selectedCategoryId, dealSearch, quickFilter]);

  const bannerSlides = useMemo(() => {
    const serverDealsBanners = dealsBannersQuery.data || [];
    if (serverDealsBanners.length > 0) {
      return serverDealsBanners.map((b, idx) => {
        const leadProd = b.featuredProducts?.[0] || leadDealProduct;
        return {
          id: b._id,
          eyebrow: b.eyebrow,
          headline: b.headline,
          ctaLabel: b.ctaLabel || 'Shop Now',
          bannerImageUrl: b.bannerImageUrl || null,
          imgUri: leadProd?.mainImageUrl || b.bannerImageUrl || undefined,
          soldCount: leadProd?.salesCount ?? 0,
          gradient: [b.gradientFrom || '#0B4CD4', b.gradientTo || '#1662F0'] as const,
          accentColor: b.accentColor || '#FFD400',
          yellowLeft: idx % 2 === 1,
          targetProductId: b.targetType === 'PRODUCT' ? b.targetId || leadProd?._id : undefined,
        };
      });
    }

    const activeCat = rootCategories.find((c) => c._id === selectedCategoryId);
    const focusLabel = activeCat ? getShortCatLabel(activeCat.name).toUpperCase() : 'TOP CATEGORIES';
    return [
      {
        id: 'flash-sale',
        eyebrow: 'FLASH SALE · LIMITED TIME',
        headline: `UP TO ${maxDiscountPct}% OFF ON ${focusLabel}`,
        ctaLabel: 'Shop Now',
        imgUri: leadDealProduct?.mainImageUrl,
        soldCount: leadDealProduct?.salesCount ?? 0,
        gradient: ['#0B4CD4', '#1662F0'] as const,
        accentColor: '#FFD400',
        bannerImageUrl: null,
        yellowLeft: false,
        targetProductId: undefined,
      },
      {
        id: 'mega-drops',
        eyebrow: 'VERIFIED PRICE DROPS',
        headline: 'SAVE MORE ACROSS TOP DEALS',
        ctaLabel: 'Shop Now',
        imgUri: discountedProducts[1]?.mainImageUrl || leadDealProduct?.mainImageUrl,
        soldCount: discountedProducts[1]?.salesCount ?? 0,
        gradient: ['#0A3B9E', '#1253D4'] as const,
        accentColor: '#FFD400',
        bannerImageUrl: null,
        yellowLeft: true,
        targetProductId: undefined,
      },
    ];
  }, [
    dealsBannersQuery.data,
    rootCategories,
    selectedCategoryId,
    maxDiscountPct,
    leadDealProduct,
    discountedProducts,
  ]);

  const renderDealBannerItem = useCallback(
    ({ item }: { item: (typeof bannerSlides)[number] }) => (
      <Pressable
        onPress={() => {
          if (item.targetProductId) {
            router.push({ pathname: '/products/[id]', params: { id: item.targetProductId } });
          } else {
            openFilteredCatalog();
          }
        }}
        style={{ width: DEAL_BANNER_WIDTH }}
      >
        <LinearGradient
          colors={item.gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.heroCard, { borderRadius: 16 }]}
        >
          {item.bannerImageUrl ? (
            <Image
              source={{ uri: item.bannerImageUrl }}
              style={[StyleSheet.absoluteFill, { opacity: 0.24 }]}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : null}
          {item.yellowLeft ? (
            <View style={[styles.yellowLeftPeek, { backgroundColor: item.accentColor }]} />
          ) : null}
          <View style={[styles.accentStripeLarge, { backgroundColor: item.accentColor }]} />
          <View style={[styles.accentStripeThin, { backgroundColor: item.accentColor }]} />

          <View style={styles.heroLeft}>
            <View style={styles.eyebrowRow}>
              <Zap size={12} color={item.accentColor} fill={item.accentColor} />
              <Text style={styles.heroEyebrow} numberOfLines={1}>
                {item.eyebrow}
              </Text>
            </View>

            <DealCountdownRow accentColor={item.accentColor} />

            <Text style={styles.heroHeadline} numberOfLines={1} adjustsFontSizeToFit>
              {item.headline}
            </Text>

            <View style={[styles.heroCta, { backgroundColor: item.accentColor }]}>
              <Text style={styles.heroCtaText}>{item.ctaLabel}</Text>
              <ArrowRight size={13} color="#0F172A" />
            </View>
          </View>

          <View style={styles.heroRightCol} pointerEvents="none">
            {item.imgUri ? (
              <View style={styles.heroThumbCard}>
                <Image
                  source={{ uri: item.imgUri }}
                  style={styles.heroThumbImg}
                  contentFit="contain"
                  cachePolicy="memory-disk"
                />
              </View>
            ) : null}

            <View style={styles.sellingFastBox}>
              <View style={styles.sellingRow}>
                <Flame size={11} color="#FFD400" fill="#FFD400" />
                <Text style={styles.sellingText} numberOfLines={1}>
                  Selling Fast {item.soldCount > 0 ? `· ${item.soldCount} sold` : ''}
                </Text>
              </View>
              <View style={styles.heroBarTrack}>
                <View
                  style={[
                    styles.heroBarFill,
                    {
                      width: `${Math.min(
                        92,
                        Math.max(35, Math.round((item.soldCount / (item.soldCount + 30)) * 100)),
                      )}%`,
                    },
                  ]}
                />
              </View>
            </View>
          </View>
        </LinearGradient>
      </Pressable>
    ),
    [openFilteredCatalog],
  );

  const bannerKeyExtractor = useCallback((item: (typeof bannerSlides)[number]) => item.id, []);
  const getBannerLayout = useCallback(
    (_data: ArrayLike<(typeof bannerSlides)[number]> | null | undefined, index: number) => ({
      length: DEAL_BANNER_INTERVAL,
      offset: DEAL_BANNER_INTERVAL * index,
      index,
    }),
    [],
  );

  const productKeyExtractor = useCallback((item: (typeof discountedProducts)[number]) => item._id, []);
  const renderDealProduct = useCallback(
    ({ item }: { item: (typeof discountedProducts)[number] }) => (
      <View style={styles.gridCol}>
        <ProductCard product={item} mode="deal-grid" />
      </View>
    ),
    [],
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {/* White Header + Search/Bell/Cart + Hot Deals Title + Location + Search + Filter Pills */}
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
          <Pressable onPress={() => router.replace('/(tabs)')} hitSlop={6}>
            <Image
              source={require('@/assets/images/shopixo-logo.png')}
              style={styles.brandLogo}
              contentFit="contain"
            />
          </Pressable>

          <View style={styles.headerIconsRow}>
            <Pressable
              onPress={() => router.push('/search')}
              style={styles.iconTouch}
              hitSlop={8}
              accessibilityLabel="Search deals"
            >
              <Search size={21} color={colors.text} strokeWidth={1.85} />
            </Pressable>

            <Pressable
              onPress={() => router.push('/notifications')}
              style={styles.iconTouch}
              hitSlop={8}
              accessibilityLabel="Notifications"
            >
              <Bell size={21} color={colors.text} strokeWidth={1.85} />
              {unreadCount > 0 ? (
                <View style={[styles.bellDot, { backgroundColor: colors.deal, borderColor: colors.surface }]} />
              ) : null}
            </Pressable>

            <Pressable
              onPress={() => router.push('/(tabs)/cart')}
              style={styles.iconTouch}
              hitSlop={8}
              accessibilityLabel="Shopping Cart"
            >
              <ShoppingCart size={21} color={colors.text} strokeWidth={1.85} />
              {cartCount > 0 ? (
                <View style={[styles.cartBadge, { backgroundColor: colors.primary, borderColor: colors.surface }]}>
                  <Text style={styles.cartBadgeText}>{cartCount > 9 ? '9+' : cartCount}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
        </View>

        <View style={styles.titleLocBlock}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>Hot Deals &amp; Offers</Text>
          <Pressable
            onPress={() => setLocationSheetOpen(true)}
            style={styles.deliverRow}
            hitSlop={6}
          >
            <MapPin size={13} color={colors.textMuted} />
            <Text style={[styles.deliverPrefix, { color: colors.textSecondary }]} numberOfLines={1}>
              Deliver to <Text style={{ fontWeight: '700', color: colors.text }}>{location.city}</Text>
            </Text>
          </Pressable>
        </View>

        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
              borderRadius: 11,
            },
          ]}
        >
          <Search size={17} color={colors.textMuted} />
          <TextInput
            value={dealSearch}
            onChangeText={setDealSearch}
            onSubmitEditing={openFilteredCatalog}
            returnKeyType="search"
            placeholder="Search deals, brands, coupons..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {dealSearch.length > 0 ? (
            <Pressable onPress={() => setDealSearch('')} hitSlop={8}>
              <X size={16} color={colors.textMuted} />
            </Pressable>
          ) : (
            <View style={styles.searchTrailing}>
              <Pressable
                onPress={() => router.push({ pathname: '/search', params: { mode: 'camera' } })}
                hitSlop={8}
                accessibilityLabel="Visual deal search"
              >
                <Camera size={17} color={colors.textMuted} strokeWidth={1.8} />
              </Pressable>
              <Pressable
                onPress={() => router.push({ pathname: '/search', params: { mode: 'voice' } })}
                hitSlop={8}
                accessibilityLabel="Voice deal search"
              >
                <Mic size={17} color={colors.textMuted} strokeWidth={1.8} />
              </Pressable>
            </View>
          )}
        </View>

        {/* Horizontal Pill Filter Chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          <Pressable
            onPress={() => {
              setQuickFilter('ALL');
              setSelectedCategoryId(null);
            }}
            style={[
              styles.pill,
              {
                backgroundColor:
                  quickFilter === 'ALL' && !selectedCategoryId ? colors.primary : colors.surface,
                borderColor:
                  quickFilter === 'ALL' && !selectedCategoryId ? colors.primary : colors.border,
                borderRadius: radii.pill,
              },
            ]}
          >
            <Tag
              size={12}
              color={quickFilter === 'ALL' && !selectedCategoryId ? '#FFFFFF' : colors.textSecondary}
            />
            <Text
              style={[
                styles.pillText,
                {
                  color:
                    quickFilter === 'ALL' && !selectedCategoryId ? '#FFFFFF' : colors.text,
                },
              ]}
            >
              All Deals
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setQuickFilter(quickFilter === 'FLASH' ? 'ALL' : 'FLASH')}
            style={[
              styles.pill,
              {
                backgroundColor: quickFilter === 'FLASH' ? colors.primary : colors.surface,
                borderColor: quickFilter === 'FLASH' ? colors.primary : colors.border,
                borderRadius: radii.pill,
              },
            ]}
          >
            <Zap
              size={12}
              color={quickFilter === 'FLASH' ? '#FFFFFF' : colors.textSecondary}
              fill={quickFilter === 'FLASH' ? '#FFFFFF' : 'transparent'}
            />
            <Text
              style={[
                styles.pillText,
                { color: quickFilter === 'FLASH' ? '#FFFFFF' : colors.text },
              ]}
            >
              Flash Sale
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setQuickFilter(quickFilter === 'UNDER_3000' ? 'ALL' : 'UNDER_3000')}
            style={[
              styles.pill,
              {
                backgroundColor: quickFilter === 'UNDER_3000' ? colors.primary : colors.surface,
                borderColor: quickFilter === 'UNDER_3000' ? colors.primary : colors.border,
                borderRadius: radii.pill,
              },
            ]}
          >
            <Text
              style={[
                styles.pillText,
                { color: quickFilter === 'UNDER_3000' ? '#FFFFFF' : colors.text },
              ]}
            >
              Under Rs. 3,000
            </Text>
          </Pressable>

          {rootCategories.map((cat) => {
            const active = selectedCategoryId === cat._id;
            return (
              <Pressable
                key={cat._id}
                onPress={() => setSelectedCategoryId(active ? null : cat._id)}
                style={[
                  styles.pill,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: radii.pill,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.pillText,
                    { color: active ? '#FFFFFF' : colors.text },
                  ]}
                >
                  {getShortCatLabel(cat.name)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={discountedProducts}
        keyExtractor={productKeyExtractor}
        renderItem={renderDealProduct}
        numColumns={2}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
        updateCellsBatchingPeriod={40}
        removeClippedSubviews={Platform.OS === 'android'}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={onRefresh} tintColor={colors.primary} />
        }
        ListHeaderComponent={
          <View style={styles.headerSections}>
            {/* Flash Sale Countdown Hero Carousel with Right-Edge Next Card Peek */}
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={DEAL_BANNER_INTERVAL}
              decelerationRate="fast"
              data={bannerSlides}
              keyExtractor={bannerKeyExtractor}
              getItemLayout={getBannerLayout}
              initialNumToRender={2}
              maxToRenderPerBatch={2}
              windowSize={3}
              contentContainerStyle={styles.bannerListContent}
              renderItem={renderDealBannerItem}
            />

            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Top Deals For You
              </Text>
              <Pressable onPress={openFilteredCatalog} style={styles.seeAllBtn} hitSlop={8}>
                <Text style={[styles.seeAllText, { color: colors.primary }]}>See All</Text>
                <ArrowRight size={14} color={colors.primary} />
              </Pressable>
            </View>

            {isLoading ? (
              <View style={styles.skeletonGrid}>
                <ProductCardSkeleton />
                <ProductCardSkeleton />
              </View>
            ) : popularFeed.isError ? (
              <View style={{ paddingHorizontal: 14 }}>
                <ErrorStateView
                  message={extractApiErrorMessage(popularFeed.error)}
                  onRetry={onRefresh}
                />
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !isLoading && !popularFeed.isError ? (
            <View style={{ paddingHorizontal: 14 }}>
              <EmptyStateView
                icon={<Tag size={26} color={colors.primary} />}
                title="No matching discounted products"
                message="Reset deal filters or browse all active marketplace products."
                actionLabel="Reset Filters"
                onAction={() => {
                  setQuickFilter('ALL');
                  setSelectedCategoryId(null);
                  setDealSearch('');
                }}
              />
            </View>
          ) : undefined
        }
        onEndReachedThreshold={0.35}
        onEndReached={() => void popularFeed.loadMore()}
        ListFooterComponent={
          <PaginationFooter
            loadingMore={popularFeed.loadingMore}
            hasMore={popularFeed.hasMore}
            itemCount={discountedProducts.length}
            error={popularFeed.loadMoreError}
            onLoadMore={() => void popularFeed.loadMore()}
            itemLabel="deals"
          />
        }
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
    paddingBottom: 10,
    gap: 8,
    borderBottomWidth: 1,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandLogo: {
    width: 140,
    height: 40,
  },
  headerIconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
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
  titleLocBlock: {
    gap: 2,
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  deliverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  deliverPrefix: {
    fontSize: 12,
    fontWeight: '500',
  },
  searchBar: {
    height: 42,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '400',
    paddingVertical: 0,
  },
  searchTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  filterRow: {
    gap: 7,
    paddingTop: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  listContent: {
    paddingBottom: 28,
    gap: 10,
  },
  headerSections: {
    paddingTop: 14,
    gap: 14,
    paddingBottom: 2,
  },
  bannerListContent: {
    paddingHorizontal: 16,
    gap: BANNER_GAP,
  },
  heroCard: {
    height: 158,
    paddingHorizontal: 16,
    paddingVertical: 14,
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
    width: 14,
    backgroundColor: '#FFD400',
  },
  accentStripeLarge: {
    position: 'absolute',
    right: -28,
    top: -36,
    width: 110,
    height: 230,
    backgroundColor: '#FFD400',
    transform: [{ rotate: '18deg' }],
    opacity: 0.94,
  },
  accentStripeThin: {
    position: 'absolute',
    right: 88,
    top: -30,
    width: 16,
    height: 220,
    backgroundColor: '#FFD400',
    transform: [{ rotate: '18deg' }],
    opacity: 0.85,
  },
  heroLeft: {
    width: '62%',
    zIndex: 3,
    gap: 7,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  heroEyebrow: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  countdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  endsInLabel: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 12,
    fontWeight: '600',
    marginRight: 2,
  },
  timeBox: {
    backgroundColor: '#FFD400',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 3,
    minWidth: 30,
    alignItems: 'center',
  },
  timeBoxText: {
    color: '#0F172A',
    fontSize: 11.5,
    fontWeight: '900',
  },
  timeColon: {
    color: '#FFD400',
    fontSize: 12,
    fontWeight: '900',
  },
  heroHeadline: {
    color: '#FFFFFF',
    fontSize: 16.5,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  heroCta: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFD400',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  heroCtaText: {
    color: '#0F172A',
    fontSize: 12.5,
    fontWeight: '800',
  },
  heroRightCol: {
    width: '36%',
    height: '100%',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    zIndex: 3,
  },
  heroThumbCard: {
    width: 82,
    height: 82,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    padding: 7,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  heroThumbImg: {
    width: '100%',
    height: '100%',
  },
  sellingFastBox: {
    width: '100%',
    gap: 4,
    alignItems: 'flex-end',
  },
  sellingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  sellingText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  heroBarTrack: {
    width: '100%',
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.3)',
    overflow: 'hidden',
  },
  heroBarFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#FFD400',
  },
  sectionHeaderRow: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 17.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  seeAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  gridRow: {
    paddingHorizontal: 14,
    gap: 10,
    justifyContent: 'space-between',
  },
  gridCol: {
    width: '48.5%',
  },
  skeletonGrid: {
    paddingHorizontal: 14,
    flexDirection: 'row',
    gap: 12,
  },
});
