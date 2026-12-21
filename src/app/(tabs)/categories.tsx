import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Bell, Camera, Grid2x2, Mic, Search, ShoppingBag, ShoppingCart, X } from 'lucide-react-native';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { PaginationFooter } from '@/components/common/PaginationFooter';
import { EmptyStateView, ErrorStateView } from '@/components/common/StateViews';
import { ProductCard } from '@/components/product/ProductCard';
import { ProductCardSkeleton, ShimmerBox } from '@/components/skeletons/ShimmerBox';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import { flattenCartItems, useGetCartQuery } from '@/features/cart/cartApi';
import {
  useGetPublicBrandsQuery,
  useGetPublicCategoriesQuery,
} from '@/features/catalog/catalogApi';
import { useGetMyNotificationsQuery } from '@/features/notifications/notificationApi';
import { resetFilters, updateFilters } from '@/features/search/searchSlice';
import { usePaginatedProducts } from '@/hooks/usePaginatedProducts';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { CategoryItem, ProductItem } from '@/types/api';
import { getCategoryIcon } from '@/utils/categoryIcons';
import { calcDiscountPercentage, extractApiErrorMessage } from '@/utils/formatters';

const RAIL_WIDTH = 94;
const BANNER_GAP = 8;
const GRID_GAP = 10;

const PRIORITY_SLUGS = [
  'electronics',
  'clothing',
  'home-kitchen',
  'cosmetics',
  'sports-outdoors',
  'groceries',
  'pharmacy',
  'books-stationery',
];

function getShortCategoryName(name: string): string {
  if (name.includes('&')) {
    const first = name.split('&')[0]?.trim();
    if (first && first.length <= 13) {
      if (first === 'Clothing') return 'Fashion';
      if (first === 'Home') return 'Home & Living';
      return first;
    }
  }
  return name;
}

function formatTagTitle(rawTag: string): string {
  return rawTag
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function getBrandMonogram(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0].slice(0, 4)}`;
  }
  return name.slice(0, 6);
}

interface SubTileItem {
  id: string;
  title: string;
  imageUri?: string;
  categoryId?: string;
  subcategoryId?: string;
  searchQuery?: string;
  productId?: string;
}

export default function CategoriesTabScreen() {
  const { colors, radii } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const paneWidth = Math.max(220, windowWidth - RAIL_WIDTH);
  const bannerWidth = Math.max(200, paneWidth - 34);
  const bannerInterval = bannerWidth + BANNER_GAP;
  const tileCardWidth = Math.floor((paneWidth - 24 - GRID_GAP) / 2);

  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const liveNotifications = useAppSelector((s) => s.notificationsLive.liveItems);

  const [selectedRootId, setSelectedRootId] = useState<string | null>(null);
  const [catSearch, setCatSearch] = useState('');
  const [bannerIndex, setBannerIndex] = useState(0);
  const bannerRef = useRef<FlatList<{ id: string; title: string; subtitle: string; cta: string; gradient: readonly [string, string]; yellowLeft?: boolean; query?: string }>>(null);
  const paneListRef = useRef<FlatList<ProductItem>>(null);

  const categoriesQuery = useGetPublicCategoriesQuery();
  const { cartCount } = useGetCartQuery(undefined, {
    skip: !isAuthenticated,
    selectFromResult: ({ data }) => ({
      cartCount: flattenCartItems(data).reduce((sum, item) => sum + item.quantity, 0),
    }),
  });
  const notifQuery = useGetMyNotificationsQuery(undefined, { skip: !isAuthenticated });

  const rootCategories = useMemo(() => {
    const roots = (categoriesQuery.data || []).filter(
      (c: CategoryItem) => !c.parentCategoryId && c.isActive !== false,
    );
    return [...roots].sort((a, b) => {
      const idxA = PRIORITY_SLUGS.indexOf(a.slug);
      const idxB = PRIORITY_SLUGS.indexOf(b.slug);
      const rankA = idxA === -1 ? 999 : idxA;
      const rankB = idxB === -1 ? 999 : idxB;
      return rankA - rankB;
    });
  }, [categoriesQuery.data]);

  const activeRoot = rootCategories.find((c) => c._id === selectedRootId) || rootCategories[0];

  const brandsQuery = useGetPublicBrandsQuery(activeRoot?._id, {
    skip: !activeRoot?._id,
  });

  const subcategories = useMemo(
    () =>
      (categoriesQuery.data || []).filter(
        (c) => c.parentCategoryId && activeRoot && c.parentCategoryId === activeRoot._id,
      ),
    [categoriesQuery.data, activeRoot],
  );

  const categoryFeed = usePaginatedProducts({
    limit: 10,
    categoryId: activeRoot?._id,
    q: catSearch.trim() || undefined,
    sort: 'popular',
    skip: !activeRoot?._id,
  });

  const activeProducts = categoryFeed.items;

  const unreadCount = useMemo(() => {
    const fetched = (notifQuery.data || []).filter((n) => !n.isRead).length;
    const liveOnly = liveNotifications.filter(
      (l) => !l.isRead && !(notifQuery.data || []).some((f) => f._id === l._id),
    ).length;
    return fetched + liveOnly;
  }, [notifQuery.data, liveNotifications]);

  const openCategoryCatalog = (
    categoryId?: string,
    brandId?: string,
    queryOverride?: string,
    subcategoryId?: string,
  ) => {
    dispatch(resetFilters());
    dispatch(
      updateFilters({
        categoryId: categoryId || activeRoot?._id || null,
        subcategoryId: subcategoryId || null,
        brandId: brandId || null,
        q: queryOverride ?? catSearch.trim(),
      }),
    );
    router.push('/products');
  };

  const maxCatDiscount = useMemo(() => {
    const discounts = activeProducts
      .map((p) => calcDiscountPercentage(p.basePrice, p.discountPrice))
      .filter((pct) => pct > 0);
    return discounts.length > 0 ? Math.max(...discounts) : 40;
  }, [activeProducts]);

  // Build 2-column Subcategories grid from child categories when present, or live tag groups from activeRoot products
  const visualTiles: SubTileItem[] = useMemo(() => {
    const queryLower = catSearch.trim().toLowerCase();

    if (subcategories.length > 0) {
      return subcategories
        .filter((s) => !queryLower || s.name.toLowerCase().includes(queryLower))
        .map((sub, idx) => ({
          id: sub._id,
          title: sub.name,
          imageUri:
            activeProducts.find((p) => p.subcategoryId === sub._id)?.mainImageUrl ||
            activeProducts[idx % Math.max(1, activeProducts.length)]?.mainImageUrl,
          categoryId: activeRoot?._id,
          subcategoryId: sub._id,
        }));
    }

    const usedTags = new Set<string>();
    const tiles: SubTileItem[] = [];
    for (const prod of activeProducts) {
      const primaryTag = prod.tags?.find((t) => !usedTags.has(t.toLowerCase()));
      const label = primaryTag ? formatTagTitle(primaryTag) : prod.name;
      if (primaryTag) usedTags.add(primaryTag.toLowerCase());
      if (queryLower && !label.toLowerCase().includes(queryLower) && !prod.name.toLowerCase().includes(queryLower)) {
        continue;
      }
      tiles.push({
        id: prod._id,
        title: label,
        imageUri: prod.mainImageUrl || prod.galleryImageUrls?.[0],
        categoryId: activeRoot?._id,
        searchQuery: primaryTag || undefined,
        productId: primaryTag ? undefined : prod._id,
      });
      if (tiles.length === 8) break;
    }
    return tiles;
  }, [subcategories, activeProducts, activeRoot?._id, catSearch]);

  // Order Popular Brands prioritizing brands present inside the selected category's live products
  const orderedBrands = useMemo(() => {
    const all = brandsQuery.data || [];
    const activeBrandIds = new Set(activeProducts.map((p) => p.brandId).filter(Boolean));
    return [...all].sort((a, b) => {
      const aHit = activeBrandIds.has(a._id) ? 0 : 1;
      const bHit = activeBrandIds.has(b._id) ? 0 : 1;
      return aHit - bHit;
    });
  }, [brandsQuery.data, activeProducts]);

  const bannerSlides = useMemo(() => {
    const shortUpper = (activeRoot ? getShortCategoryName(activeRoot.name) : 'MARKETPLACE').toUpperCase();
    return [
      {
        id: 'festival',
        title: `${shortUpper}\nFESTIVAL`,
        subtitle: `Up to ${maxCatDiscount}% Off`,
        cta: 'Shop Now',
        gradient: ['#0B4CD4', '#1662F0'] as const,
        query: '',
      },
      {
        id: 'popular-picks',
        title: `TOP ${shortUpper}\nBEST SELLERS`,
        subtitle: 'Verified quality picks',
        cta: 'Explore',
        gradient: ['#0A3B9E', '#1253D4'] as const,
        yellowLeft: true,
        query: '',
      },
    ];
  }, [activeRoot, maxCatDiscount]);

  const bannerShowcaseImgs = useMemo(() => {
    return activeProducts
      .filter((p: ProductItem) => Boolean(p.mainImageUrl))
      .slice(0, 2)
      .map((p: ProductItem) => p.mainImageUrl as string);
  }, [activeProducts]);

  const onBannerScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / bannerInterval);
    if (idx >= 0 && idx < bannerSlides.length) setBannerIndex(idx);
  }, [bannerInterval, bannerSlides.length]);

  const getBannerLayout = useCallback(
    (
      _data:
        | ArrayLike<{
            id: string;
            title: string;
            subtitle: string;
            cta: string;
            gradient: readonly [string, string];
            yellowLeft?: boolean;
            query?: string;
          }>
        | null
        | undefined,
      index: number,
    ) => ({
      length: bannerInterval,
      offset: bannerInterval * index,
      index,
    }),
    [bannerInterval],
  );

  const productKeyExtractor = useCallback((item: ProductItem) => item._id, []);
  const renderCategoryProduct = useCallback(
    ({ item }: { item: ProductItem }) => (
      <View style={{ width: tileCardWidth }}>
        <ProductCard product={item} mode="grid" cardWidth={tileCardWidth} />
      </View>
    ),
    [tileCardWidth],
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.surface }]}>
      {/* White Brand Header with Search/Bell/Cart Icons + All Categories + Search Bar */}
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
              accessibilityLabel="Search catalog"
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
                <View style={[styles.bellDot, { backgroundColor: colors.primary, borderColor: colors.surface }]} />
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

        <Text style={[styles.pageTitle, { color: colors.text }]}>All Categories</Text>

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
            value={catSearch}
            onChangeText={setCatSearch}
            onSubmitEditing={() => openCategoryCatalog(activeRoot?._id)}
            returnKeyType="search"
            placeholder="Search for categories, products..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {catSearch.length > 0 ? (
            <Pressable onPress={() => setCatSearch('')} hitSlop={8}>
              <X size={16} color={colors.textMuted} />
            </Pressable>
          ) : (
            <View style={styles.searchTrailing}>
              <Pressable
                onPress={() => router.push({ pathname: '/search', params: { mode: 'camera' } })}
                hitSlop={8}
                accessibilityLabel="Search by photo"
              >
                <Camera size={17} color={colors.textMuted} strokeWidth={1.8} />
              </Pressable>
              <Pressable
                onPress={() => router.push({ pathname: '/search', params: { mode: 'voice' } })}
                hitSlop={8}
                accessibilityLabel="Voice search"
              >
                <Mic size={17} color={colors.textMuted} strokeWidth={1.8} />
              </Pressable>
            </View>
          )}
        </View>
      </View>

      {categoriesQuery.isError ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            message={extractApiErrorMessage(categoriesQuery.error)}
            onRetry={() => void categoriesQuery.refetch()}
          />
        </View>
      ) : (
        <View style={styles.splitContainer}>
          {/* Left Vertical Category Rail (fixed RAIL_WIDTH View shell prevents RN ScrollView flexGrow distortion) */}
          <View
            style={[
              styles.railShell,
              {
                width: RAIL_WIDTH,
                backgroundColor: colors.surfaceMuted,
                borderRightColor: colors.border,
              },
            ]}
          >
            <ScrollView
              style={styles.railScroll}
              contentContainerStyle={styles.railContent}
              showsVerticalScrollIndicator={false}
            >
              {categoriesQuery.isLoading && rootCategories.length === 0
                ? [0, 1, 2, 3, 4, 5, 6].map((idx) => (
                    <View key={idx} style={[styles.railSkeleton, { borderBottomColor: colors.border }]}>
                      <ShimmerBox width={26} height={26} borderRadius={8} />
                      <ShimmerBox width={56} height={10} borderRadius={4} />
                    </View>
                  ))
                : rootCategories.map((cat) => {
                    const active = cat._id === activeRoot?._id;
                    const Icon = getCategoryIcon(cat.name);
                    return (
                      <Pressable
                        key={cat._id}
                        onPress={() => {
                          setSelectedRootId(cat._id);
                          setBannerIndex(0);
                          paneListRef.current?.scrollToOffset({ offset: 0, animated: false });
                        }}
                        style={[
                          styles.railItem,
                          {
                            borderBottomColor: colors.border,
                            backgroundColor: active ? colors.primary : 'transparent',
                          },
                        ]}
                      >
                        <Icon
                          size={21}
                          color={active ? '#FFFFFF' : colors.textSecondary}
                          strokeWidth={active ? 2 : 1.55}
                        />
                        <Text
                          style={[
                            styles.railText,
                            {
                              color: active ? '#FFFFFF' : colors.text,
                              fontWeight: active ? '700' : '500',
                            },
                          ]}
                          numberOfLines={2}
                        >
                          {getShortCategoryName(cat.name)}
                        </Text>
                      </Pressable>
                    );
                  })}
            </ScrollView>
          </View>

          {/* Right Pane: Virtualized Banner Header + Subcategories + Brands + 2-Col Product Grid */}
          <View style={[styles.paneShell, { backgroundColor: colors.surface }]}>
            <FlatList
              ref={paneListRef}
              style={styles.paneScroll}
              contentContainerStyle={styles.paneContent}
              showsVerticalScrollIndicator={false}
              numColumns={2}
              columnWrapperStyle={styles.productsColumnRow}
              data={
                activeRoot && !(categoryFeed.isLoading && activeProducts.length === 0)
                  ? activeProducts
                  : []
              }
              keyExtractor={productKeyExtractor}
              renderItem={renderCategoryProduct}
              initialNumToRender={6}
              maxToRenderPerBatch={6}
              windowSize={7}
              updateCellsBatchingPeriod={40}
              removeClippedSubviews={Platform.OS === 'android'}
              onEndReachedThreshold={0.35}
              onEndReached={() => {
                if (activeRoot && categoryFeed.hasMore && !categoryFeed.loadingMore) {
                  void categoryFeed.loadMore();
                }
              }}
              refreshControl={
                <RefreshControl
                  refreshing={categoryFeed.isFetching || categoriesQuery.isFetching}
                  onRefresh={() => {
                    void categoriesQuery.refetch();
                    void categoryFeed.refresh();
                    void brandsQuery.refetch();
                  }}
                  tintColor={colors.primary}
                />
              }
              ListHeaderComponent={
                activeRoot ? (
                  <View style={styles.paneHeaderStack}>
                    {/* Festival Promotional Carousel with Right-Edge Next Card Peek */}
                    <FlatList
                      ref={bannerRef}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      snapToInterval={bannerInterval}
                      decelerationRate="fast"
                      data={bannerSlides}
                      keyExtractor={(item) => item.id}
                      getItemLayout={getBannerLayout}
                      initialNumToRender={2}
                      maxToRenderPerBatch={2}
                      windowSize={3}
                      onMomentumScrollEnd={onBannerScroll}
                      contentContainerStyle={styles.bannerListContent}
                    renderItem={({ item }) => (
                      <Pressable
                        onPress={() => openCategoryCatalog(activeRoot._id)}
                        style={{ width: bannerWidth }}
                      >
                      <LinearGradient
                        colors={item.gradient}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={[styles.bannerCard, { borderRadius: 14 }]}
                      >
                        {item.yellowLeft ? (
                          <View style={styles.bannerLeftPeek} />
                        ) : null}
                        <View style={styles.yellowStripeLarge} />
                        <View style={styles.yellowStripeThin} />

                        <View style={styles.bannerTextCol}>
                          <Text style={styles.bannerTitle} numberOfLines={2}>
                            {item.title}
                          </Text>
                          <Text style={styles.bannerSub} numberOfLines={1}>
                            {item.subtitle}
                          </Text>
                          <View style={styles.bannerCta}>
                            <Text style={styles.bannerCtaText}>{item.cta}</Text>
                          </View>
                        </View>

                        <View style={styles.bannerArtCol} pointerEvents="none">
                          {bannerShowcaseImgs[0] ? (
                            <View style={styles.bannerThumbPrimary}>
                              <Image
                                source={{ uri: bannerShowcaseImgs[0] }}
                                style={styles.fillImg}
                                contentFit="contain"
                              />
                            </View>
                          ) : null}
                          {bannerShowcaseImgs[1] ? (
                            <View style={styles.bannerThumbSecondary}>
                              <Image
                                source={{ uri: bannerShowcaseImgs[1] }}
                                style={styles.fillImg}
                                contentFit="contain"
                              />
                            </View>
                          ) : null}
                        </View>

                        <View style={styles.bannerDotsRow} pointerEvents="none">
                          {bannerSlides.map((s, idx) => (
                            <View
                              key={s.id}
                              style={[
                                styles.bannerDot,
                                {
                                  width: idx === bannerIndex ? 14 : 5,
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

                {/* Subcategories 2-Column Visual Grid */}
                <View style={styles.sectionBlock}>
                  <View style={styles.sectionHeader}>
                    <Text style={[styles.sectionTitle, styles.sectionTitleFlex, { color: colors.text }]} numberOfLines={1}>
                      Subcategories
                    </Text>
                    <Pressable onPress={() => openCategoryCatalog(activeRoot._id)} hitSlop={8} style={styles.seeAllBtn}>
                      <Text style={[styles.seeAllText, { color: colors.primary }]}>See All</Text>
                    </Pressable>
                  </View>

                  {categoryFeed.isLoading && visualTiles.length === 0 ? (
                    <View style={styles.tilesGrid}>
                      {[0, 1, 2, 3].map((idx) => (
                        <View
                          key={idx}
                          style={[
                            styles.tileCard,
                            {
                              width: tileCardWidth,
                              borderColor: colors.border,
                              backgroundColor: colors.surface,
                              borderRadius: radii.md,
                            },
                          ]}
                        >
                          <ShimmerBox width="100%" height={70} borderRadius={8} />
                          <ShimmerBox width="70%" height={11} borderRadius={4} />
                        </View>
                      ))}
                    </View>
                  ) : visualTiles.length === 0 ? (
                    <EmptyStateView
                      icon={<Grid2x2 size={22} color={colors.primary} />}
                      title="No matching items"
                      message="Clear your search text or view all category products."
                      actionLabel="View All"
                      onAction={() => {
                        setCatSearch('');
                        openCategoryCatalog(activeRoot._id, undefined, '');
                      }}
                    />
                  ) : (
                    <View style={styles.tilesGrid}>
                      {visualTiles.map((tile) => (
                        <Pressable
                          key={tile.id}
                          onPress={() => {
                            if (tile.productId) {
                              router.push({ pathname: '/products/[id]', params: { id: tile.productId } });
                              return;
                            }
                            openCategoryCatalog(
                              tile.categoryId || activeRoot._id,
                              undefined,
                              tile.searchQuery || '',
                              tile.subcategoryId,
                            );
                          }}
                          style={({ pressed }) => [
                            styles.tileCard,
                            {
                              width: tileCardWidth,
                              borderColor: colors.border,
                              backgroundColor: colors.surface,
                              borderRadius: 12,
                              opacity: pressed ? 0.85 : 1,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.tileImgBox,
                              { backgroundColor: colors.surfaceMuted, borderRadius: 9 },
                            ]}
                          >
                            {tile.imageUri ? (
                              <Image
                                source={{ uri: tile.imageUri }}
                                style={styles.fillImg}
                                contentFit="contain"
                                transition={180}
                              />
                            ) : (
                              <ShoppingBag size={24} color={colors.textMuted} />
                            )}
                          </View>
                          <Text style={[styles.tileTitle, { color: colors.text }]} numberOfLines={2}>
                            {tile.title}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </View>

                {/* Popular Brands Circular Logo Strip */}
                {orderedBrands.length > 0 ? (
                  <View style={styles.sectionBlock}>
                    <Text style={[styles.sectionTitle, { color: colors.text, paddingHorizontal: 12 }]}>
                      Popular Brands
                    </Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.brandsRow}
                    >
                      {orderedBrands.slice(0, 12).map((brand) => (
                        <Pressable
                          key={brand._id}
                          onPress={() => openCategoryCatalog(activeRoot._id, brand._id)}
                          style={({ pressed }) => [
                            styles.brandCircleWrap,
                            { opacity: pressed ? 0.82 : 1 },
                          ]}
                        >
                          <View
                            style={[
                              styles.brandCircle,
                              {
                                backgroundColor: colors.surface,
                                borderColor: colors.borderStrong,
                              },
                            ]}
                          >
                            {brand.logoUrl ? (
                              <Image
                                source={{ uri: brand.logoUrl }}
                                style={styles.brandCircleImg}
                                contentFit="cover"
                              />
                            ) : (
                              <Text
                                style={[styles.brandCircleWord, { color: colors.text }]}
                                numberOfLines={1}
                              >
                                {getBrandMonogram(brand.name)}
                              </Text>
                            )}
                          </View>
                          <Text
                            style={[styles.brandCaption, { color: colors.textSecondary }]}
                            numberOfLines={1}
                          >
                            {brand.name}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}

                    {/* Paginated Category Products Grid Header */}
                    <View style={styles.sectionBlock}>
                      <View style={styles.sectionHeader}>
                        <Text
                          style={[styles.sectionTitle, styles.sectionTitleFlex, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {`${getShortCategoryName(activeRoot.name)} Products`}
                        </Text>
                        <Pressable onPress={() => openCategoryCatalog(activeRoot._id)} hitSlop={8} style={styles.seeAllBtn}>
                          <Text style={[styles.seeAllText, { color: colors.primary }]}>See All</Text>
                        </Pressable>
                      </View>

                      {categoryFeed.isLoading && activeProducts.length === 0 ? (
                        <View style={styles.tilesGrid}>
                          {[0, 1].map((idx) => (
                            <View key={idx} style={{ width: tileCardWidth }}>
                              <ProductCardSkeleton width={tileCardWidth} />
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  </View>
                ) : undefined
              }
              ListFooterComponent={
                activeRoot ? (
                  <View style={styles.sectionBlock}>
                    <PaginationFooter
                      loadingMore={categoryFeed.loadingMore}
                      hasMore={categoryFeed.hasMore}
                      itemCount={activeProducts.length}
                      totalCount={categoryFeed.totalCount}
                      error={categoryFeed.loadMoreError}
                      onLoadMore={() => void categoryFeed.loadMore()}
                      itemLabel="products"
                    />
                  </View>
                ) : undefined
              }
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerShell: {
    paddingHorizontal: 16,
    paddingBottom: 12,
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
  pageTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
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
  splitContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  railShell: {
    flexGrow: 0,
    flexShrink: 0,
    borderRightWidth: 1,
  },
  railScroll: {
    flex: 1,
  },
  railContent: {
    paddingBottom: 18,
  },
  railSkeleton: {
    alignItems: 'center',
    paddingVertical: 14,
    gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  railItem: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    gap: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  railText: {
    fontSize: 10.8,
    lineHeight: 14,
    textAlign: 'center',
  },
  paneShell: {
    flex: 1,
    minWidth: 0,
  },
  paneScroll: {
    flex: 1,
  },
  paneContent: {
    paddingTop: 12,
    paddingBottom: 28,
    gap: 10,
  },
  paneHeaderStack: {
    gap: 16,
    marginBottom: 4,
  },
  productsColumnRow: {
    paddingHorizontal: 12,
    gap: GRID_GAP,
  },
  bannerListContent: {
    paddingHorizontal: 12,
    gap: BANNER_GAP,
  },
  bannerCard: {
    height: 126,
    paddingHorizontal: 14,
    paddingVertical: 14,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bannerLeftPeek: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 14,
    backgroundColor: '#FFD400',
  },
  yellowStripeLarge: {
    position: 'absolute',
    right: -24,
    top: -30,
    width: 96,
    height: 190,
    backgroundColor: '#FFD400',
    transform: [{ rotate: '18deg' }],
    opacity: 0.94,
  },
  yellowStripeThin: {
    position: 'absolute',
    right: 78,
    top: -26,
    width: 14,
    height: 180,
    backgroundColor: '#FFD400',
    transform: [{ rotate: '18deg' }],
    opacity: 0.85,
  },
  bannerTextCol: {
    width: '58%',
    zIndex: 3,
    gap: 3,
    paddingBottom: 8,
  },
  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '900',
    lineHeight: 18,
  },
  bannerSub: {
    color: '#FFD400',
    fontSize: 12.5,
    fontWeight: '700',
  },
  bannerCta: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFD400',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginTop: 4,
  },
  bannerCtaText: {
    color: '#0F172A',
    fontSize: 11,
    fontWeight: '800',
  },
  bannerArtCol: {
    width: '40%',
    height: '100%',
    zIndex: 3,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bannerThumbPrimary: {
    position: 'absolute',
    left: 2,
    top: 12,
    width: 52,
    height: 58,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    padding: 4,
    shadowColor: '#0F172A',
    shadowOpacity: 0.14,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  bannerThumbSecondary: {
    position: 'absolute',
    right: 4,
    bottom: 14,
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    padding: 4,
    shadowColor: '#0F172A',
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  bannerDotsRow: {
    position: 'absolute',
    bottom: 7,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 4,
    zIndex: 4,
  },
  bannerDot: {
    height: 5,
    borderRadius: 99,
  },
  sectionBlock: {
    gap: 10,
  },
  sectionHeader: {
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  sectionTitleFlex: {
    flexShrink: 1,
  },
  seeAllBtn: {
    flexShrink: 0,
  },
  seeAllText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  tilesGrid: {
    paddingHorizontal: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },
  tileCard: {
    borderWidth: 1,
    padding: 8,
    gap: 6,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  tileImgBox: {
    width: '100%',
    height: 68,
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fillImg: {
    width: '100%',
    height: '100%',
  },
  tileTitle: {
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
    minHeight: 28,
    lineHeight: 14,
  },
  brandsRow: {
    paddingHorizontal: 12,
    gap: 12,
  },
  brandCircleWrap: {
    width: 64,
    alignItems: 'center',
    gap: 4,
  },
  brandCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
    overflow: 'hidden',
  },
  brandCircleImg: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  brandCircleWord: {
    fontSize: 9.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  brandCaption: {
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
    width: '100%',
  },
});
