import { Image } from 'expo-image';
import { router } from 'expo-router';
import {
  ArrowUpDown,
  Filter,
  LayoutGrid,
  List as ListIcon,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { PaginationFooter } from '@/components/common/PaginationFooter';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { EmptyStateView, ErrorStateView } from '@/components/common/StateViews';
import { AnimatedBottomSheet } from '@/components/modals/AnimatedBottomSheet';
import { ProductCard } from '@/components/product/ProductCard';
import { ProductCardSkeleton } from '@/components/skeletons/ShimmerBox';
import {
  useGetPublicBrandsQuery,
  useGetPublicCategoriesQuery,
} from '@/features/catalog/catalogApi';
import { DiscoverySort, resetFilters, updateFilters } from '@/features/search/searchSlice';
import { usePaginatedProducts } from '@/hooks/usePaginatedProducts';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { ProductSortOption } from '@/types/api';
import { calcDiscountPercentage, extractApiErrorMessage } from '@/utils/formatters';

const SORT_OPTIONS: { value: DiscoverySort; label: string }[] = [
  { value: 'popular', label: 'Popularity & Relevance' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'newest', label: 'Newest Arrivals' },
  { value: 'rating', label: 'Highest Rated' },
  { value: 'discount_desc', label: 'Biggest Discount %' },
];

export default function ProductListingScreen() {
  const { colors, radii } = useThemeTokens();
  const dispatch = useAppDispatch();
  const filters = useAppSelector((s) => s.search.filters);

  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // Local filter draft inside bottom sheet
  const [minPriceDraft, setMinPriceDraft] = useState(
    filters.minPrice !== null ? String(filters.minPrice) : '',
  );
  const [maxPriceDraft, setMaxPriceDraft] = useState(
    filters.maxPrice !== null ? String(filters.maxPrice) : '',
  );
  const [minRatingDraft, setMinRatingDraft] = useState<number | null>(filters.minRating);
  const [minDiscountDraft, setMinDiscountDraft] = useState<number | null>(filters.minDiscountPct);
  const [featuredDraft, setFeaturedDraft] = useState<boolean>(filters.featuredOnly);
  const [brandDraft, setBrandDraft] = useState<string | null>(filters.brandId);
  const [catDraft, setCatDraft] = useState<string | null>(filters.categoryId);
  const [subcatDraft, setSubcatDraft] = useState<string | null>(filters.subcategoryId);

  const categoriesQuery = useGetPublicCategoriesQuery();
  const allCategories = useMemo(() => categoriesQuery.data || [], [categoriesQuery.data]);
  const rootCategories = useMemo(
    () => allCategories.filter((c) => !c.parentCategoryId),
    [allCategories],
  );
  const draftSubcategories = useMemo(
    () => (catDraft ? allCategories.filter((c) => c.parentCategoryId === catDraft) : []),
    [allCategories, catDraft],
  );
  const brandsQuery = useGetPublicBrandsQuery((subcatDraft || catDraft) || undefined);
  const activeScopeBrandsQuery = useGetPublicBrandsQuery(
    (filters.subcategoryId || filters.categoryId) || undefined,
  );
  const allBrandsQuery = useGetPublicBrandsQuery();

  // Map UI sort -> Backend DTO allowed sort enum
  const backendSort: ProductSortOption =
    filters.sort === 'discount_desc' ? 'popular' : filters.sort;

  const catalogFeed = usePaginatedProducts({
    limit: 12,
    q: filters.q || undefined,
    categoryId: filters.categoryId || undefined,
    subcategoryId: filters.subcategoryId || undefined,
    brandId: filters.brandId || undefined,
    vendorId: filters.vendorId || undefined,
    minPrice: filters.minPrice ?? undefined,
    maxPrice: filters.maxPrice ?? undefined,
    sort: backendSort,
  });

  // Apply additional client-side filters (rating, discount %, featured, discount sort) cleanly
  // because Backend ProductSearchQueryDto rejects non-whitelisted query params.
  const displayedProducts = useMemo(() => {
    let list = [...catalogFeed.items];
    if (filters.minRating) {
      list = list.filter((p) => Number(p.ratingAvg || 0) >= filters.minRating!);
    }
    if (filters.minDiscountPct) {
      list = list.filter(
        (p) => calcDiscountPercentage(p.basePrice, p.discountPrice) >= filters.minDiscountPct!,
      );
    }
    if (filters.featuredOnly) {
      list = list.filter((p) => Boolean(p.isFeatured));
    }
    if (filters.sort === 'discount_desc') {
      list.sort(
        (a, b) =>
          calcDiscountPercentage(b.basePrice, b.discountPrice) -
          calcDiscountPercentage(a.basePrice, a.discountPrice),
      );
    }
    return list;
  }, [catalogFeed.items, filters]);

  const selectedCategoryObj = allCategories.find((c) => c._id === filters.categoryId);
  const selectedSubcategoryObj = allCategories.find((c) => c._id === filters.subcategoryId);
  const selectedBrandObj = (allBrandsQuery.data || []).find((b) => b._id === filters.brandId);
  const draftBrandScopeObj = allCategories.find((c) => c._id === (subcatDraft || catDraft));
  const activeFilterCount =
    (filters.categoryId ? 1 : 0) +
    (filters.subcategoryId ? 1 : 0) +
    (filters.brandId ? 1 : 0) +
    (filters.minPrice !== null || filters.maxPrice !== null ? 1 : 0) +
    (filters.minRating ? 1 : 0) +
    (filters.minDiscountPct ? 1 : 0) +
    (filters.featuredOnly ? 1 : 0);

  const openFilterSheet = () => {
    setMinPriceDraft(filters.minPrice !== null ? String(filters.minPrice) : '');
    setMaxPriceDraft(filters.maxPrice !== null ? String(filters.maxPrice) : '');
    setMinRatingDraft(filters.minRating);
    setMinDiscountDraft(filters.minDiscountPct);
    setFeaturedDraft(filters.featuredOnly);
    setBrandDraft(filters.brandId);
    if (selectedCategoryObj?.parentCategoryId && !filters.subcategoryId) {
      setCatDraft(selectedCategoryObj.parentCategoryId);
      setSubcatDraft(selectedCategoryObj._id);
    } else {
      setCatDraft(filters.categoryId);
      setSubcatDraft(filters.subcategoryId);
    }
    setFilterSheetOpen(true);
  };

  const applyFilters = () => {
    const minP = minPriceDraft.trim() ? Number(minPriceDraft.trim()) : null;
    const maxP = maxPriceDraft.trim() ? Number(maxPriceDraft.trim()) : null;
    dispatch(
      updateFilters({
        categoryId: catDraft,
        subcategoryId: subcatDraft,
        brandId: brandDraft,
        minPrice: minP !== null && Number.isFinite(minP) ? minP : null,
        maxPrice: maxP !== null && Number.isFinite(maxP) ? maxP : null,
        minRating: minRatingDraft,
        minDiscountPct: minDiscountDraft,
        featuredOnly: featuredDraft,
      }),
    );
    setFilterSheetOpen(false);
  };

  const productKeyExtractor = useCallback(
    (item: (typeof displayedProducts)[number]) => item._id,
    [],
  );
  const renderProductItem = useCallback(
    ({ item }: { item: (typeof displayedProducts)[number] }) => (
      <View style={filters.viewMode === 'grid' ? { width: '48.5%' } : undefined}>
        <ProductCard product={item} mode={filters.viewMode} />
      </View>
    ),
    [filters.viewMode],
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title={filters.q ? `“${filters.q}”` : 'Browse Products'}
        subtitle={`${catalogFeed.totalCount || displayedProducts.length} products found`}
        showCart
        rightAction={
          <Pressable
            onPress={() => router.push('/search')}
            style={[styles.topActionBtn, { backgroundColor: colors.surfaceMuted }]}
            hitSlop={8}
          >
            <Search size={18} color={colors.text} />
          </Pressable>
        }
      />

      {/* Toolbar: Sort, Filter, View Mode */}
      <View
        style={[
          styles.toolbar,
          { backgroundColor: colors.surface, borderBottomColor: colors.border },
        ]}
      >
        <Pressable
          onPress={() => setSortSheetOpen(true)}
          style={[styles.toolBtn, { borderRightColor: colors.border, borderRightWidth: 1 }]}
        >
          <ArrowUpDown size={15} color={colors.primary} />
          <Text style={[styles.toolText, { color: colors.text }]}>Sort</Text>
        </Pressable>

        <Pressable
          onPress={openFilterSheet}
          style={[styles.toolBtn, { borderRightColor: colors.border, borderRightWidth: 1 }]}
        >
          <Filter size={15} color={activeFilterCount > 0 ? colors.primary : colors.text} />
          <Text style={[styles.toolText, { color: colors.text }]}>
            Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </Text>
        </Pressable>

        <Pressable
          onPress={() =>
            dispatch(
              updateFilters({ viewMode: filters.viewMode === 'grid' ? 'list' : 'grid' }),
            )
          }
          style={styles.toolBtn}
        >
          {filters.viewMode === 'grid' ? (
            <ListIcon size={16} color={colors.text} />
          ) : (
            <LayoutGrid size={16} color={colors.text} />
          )}
          <Text style={[styles.toolText, { color: colors.text }]}>
            {filters.viewMode === 'grid' ? 'List View' : 'Grid View'}
          </Text>
        </Pressable>
      </View>

      {activeFilterCount > 0 || filters.q ? (
        <View style={styles.activeChipsBar}>
          {filters.q ? (
            <Pressable
              onPress={() => dispatch(updateFilters({ q: '' }))}
              style={[styles.activeChip, { backgroundColor: colors.primarySoft, borderRadius: radii.pill }]}
            >
              <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '700' }}>
                Query: {filters.q}
              </Text>
              <X size={12} color={colors.primary} />
            </Pressable>
          ) : null}
          {selectedCategoryObj ? (
            <Pressable
              onPress={() =>
                dispatch(updateFilters({ categoryId: null, subcategoryId: null, brandId: null }))
              }
              style={[styles.activeChip, { backgroundColor: colors.primarySoft, borderRadius: radii.pill }]}
            >
              <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '700' }}>
                {selectedCategoryObj.name}
              </Text>
              <X size={12} color={colors.primary} />
            </Pressable>
          ) : null}
          {selectedSubcategoryObj ? (
            <Pressable
              onPress={() => dispatch(updateFilters({ subcategoryId: null, brandId: null }))}
              style={[styles.activeChip, { backgroundColor: colors.primarySoft, borderRadius: radii.pill }]}
            >
              <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '700' }}>
                {selectedSubcategoryObj.name}
              </Text>
              <X size={12} color={colors.primary} />
            </Pressable>
          ) : null}
          {selectedBrandObj ? (
            <Pressable
              onPress={() => dispatch(updateFilters({ brandId: null }))}
              style={[styles.activeChip, { backgroundColor: colors.primarySoft, borderRadius: radii.pill }]}
            >
              <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: '700' }}>
                Brand: {selectedBrandObj.name}
              </Text>
              <X size={12} color={colors.primary} />
            </Pressable>
          ) : null}
          {activeFilterCount > 0 ? (
            <Pressable
              onPress={() => dispatch(resetFilters({ preserveQuery: true }))}
              style={[styles.activeChip, { backgroundColor: colors.dangerSoft, borderRadius: radii.pill }]}
            >
              <Text style={{ color: colors.danger, fontSize: 11.5, fontWeight: '700' }}>
                Reset Filters
              </Text>
              <X size={12} color={colors.danger} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {(activeScopeBrandsQuery.data || []).length > 0 ? (
        <View style={{ borderBottomColor: colors.border, borderBottomWidth: 1, backgroundColor: colors.surface }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.brandBarContent}
          >
            <Pressable
              onPress={() => dispatch(updateFilters({ brandId: null }))}
              style={[
                styles.brandStripChip,
                {
                  backgroundColor: !filters.brandId ? colors.primary : colors.surfaceMuted,
                  borderRadius: radii.pill,
                },
              ]}
            >
              <Text
                style={{
                  color: !filters.brandId ? '#FFFFFF' : colors.text,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                All Brands
              </Text>
            </Pressable>
            {(activeScopeBrandsQuery.data || []).map((b) => {
              const active = filters.brandId === b._id;
              return (
                <Pressable
                  key={b._id}
                  onPress={() => dispatch(updateFilters({ brandId: active ? null : b._id }))}
                  style={[
                    styles.brandStripChip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceMuted,
                      borderRadius: radii.pill,
                    },
                  ]}
                >
                  {b.logoUrl ? (
                    <Image
                      source={{ uri: b.logoUrl }}
                      style={styles.brandChipImg}
                      contentFit="cover"
                    />
                  ) : null}
                  <Text
                    style={{
                      color: active ? '#FFFFFF' : colors.text,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    {b.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {catalogFeed.isLoading ? (
        <View style={styles.skeletonGrid}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: '48%' }}>
              <ProductCardSkeleton width={160} />
            </View>
          ))}
        </View>
      ) : catalogFeed.isError ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            message={extractApiErrorMessage(catalogFeed.error)}
            onRetry={() => void catalogFeed.refresh()}
          />
        </View>
      ) : displayedProducts.length === 0 ? (
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<ShoppingBag size={24} color={colors.primary} />}
            title="No matching products"
            message="Adjust your price, rating, category, or search filter to explore available inventory."
            actionLabel="Clear All Filters"
            onAction={() => dispatch(resetFilters())}
          />
        </View>
      ) : (
        <FlatList
          key={filters.viewMode}
          data={displayedProducts}
          keyExtractor={productKeyExtractor}
          renderItem={renderProductItem}
          numColumns={filters.viewMode === 'grid' ? 2 : 1}
          initialNumToRender={8}
          maxToRenderPerBatch={6}
          windowSize={7}
          updateCellsBatchingPeriod={40}
          removeClippedSubviews={Platform.OS === 'android'}
          columnWrapperStyle={
            filters.viewMode === 'grid' ? styles.gridRow : undefined
          }
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={catalogFeed.isFetching}
              onRefresh={() => void catalogFeed.refresh()}
              tintColor={colors.primary}
            />
          }
          onEndReachedThreshold={0.35}
          onEndReached={() => void catalogFeed.loadMore()}
          ListFooterComponent={
            <PaginationFooter
              loadingMore={catalogFeed.loadingMore}
              hasMore={catalogFeed.hasMore}
              itemCount={displayedProducts.length}
              totalCount={
                filters.minRating || filters.minDiscountPct || filters.featuredOnly
                  ? undefined
                  : catalogFeed.totalCount
              }
              error={catalogFeed.loadMoreError}
              onLoadMore={() => void catalogFeed.loadMore()}
              itemLabel="products"
            />
          }
        />
      )}

      {/* Sort Sheet */}
      <AnimatedBottomSheet
        visible={sortSheetOpen}
        onClose={() => setSortSheetOpen(false)}
        title="Sort Products"
      >
        {SORT_OPTIONS.map((opt) => {
          const active = filters.sort === opt.value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => {
                dispatch(updateFilters({ sort: opt.value }));
                setSortSheetOpen(false);
              }}
              style={[
                styles.sheetOption,
                {
                  backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
                  borderRadius: radii.md,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.primary : colors.text,
                  fontSize: 14,
                  fontWeight: active ? '800' : '600',
                }}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </AnimatedBottomSheet>

      {/* Filter Sheet */}
      <AnimatedBottomSheet
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter Catalog"
        subtitle="Server price/brand/category filters + client refinements"
      >
        <View style={styles.filterBlock}>
          <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>PRICE RANGE (NPR)</Text>
          <View style={styles.pricePair}>
            <ShopixoInput
              value={minPriceDraft}
              onChangeText={setMinPriceDraft}
              placeholder="Min Rs."
              keyboardType="numeric"
              containerStyle={{ flex: 1 }}
            />
            <ShopixoInput
              value={maxPriceDraft}
              onChangeText={setMaxPriceDraft}
              placeholder="Max Rs."
              keyboardType="numeric"
              containerStyle={{ flex: 1 }}
            />
          </View>
        </View>

        <View style={styles.filterBlock}>
          <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>CATEGORY</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
            <Pressable
              onPress={() => {
                setCatDraft(null);
                setSubcatDraft(null);
                setBrandDraft(null);
              }}
              style={[
                styles.filterChip,
                {
                  backgroundColor: !catDraft ? colors.primary : colors.surfaceMuted,
                  borderRadius: radii.pill,
                },
              ]}
            >
              <Text style={{ color: !catDraft ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                All
              </Text>
            </Pressable>
            {rootCategories.map((c) => {
              const active = catDraft === c._id;
              return (
                <Pressable
                  key={c._id}
                  onPress={() => {
                    const nextCat = active ? null : c._id;
                    setCatDraft(nextCat);
                    setSubcatDraft(null);
                    setBrandDraft(null);
                  }}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceMuted,
                      borderRadius: radii.pill,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {draftSubcategories.length > 0 ? (
          <View style={styles.filterBlock}>
            <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>SUBCATEGORY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
              <Pressable
                onPress={() => {
                  setSubcatDraft(null);
                  setBrandDraft(null);
                }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: !subcatDraft ? colors.primary : colors.surfaceMuted,
                    borderRadius: radii.pill,
                  },
                ]}
              >
                <Text style={{ color: !subcatDraft ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                  All Subcategories
                </Text>
              </Pressable>
              {draftSubcategories.map((sub) => {
                const active = subcatDraft === sub._id;
                return (
                  <Pressable
                    key={sub._id}
                    onPress={() => {
                      setSubcatDraft(active ? null : sub._id);
                      setBrandDraft(null);
                    }}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceMuted,
                        borderRadius: radii.pill,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                      {sub.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <View style={styles.filterBlock}>
          <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
            {draftBrandScopeObj
              ? `BRANDS IN ${draftBrandScopeObj.name.toUpperCase()}`
              : 'BRAND'}
          </Text>
          {brandsQuery.isFetching ? (
            <View style={{ paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>Loading category brands...</Text>
            </View>
          ) : (brandsQuery.data || []).length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 12, paddingVertical: 4 }}>
              No brands assigned to this category yet.
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
              <Pressable
                onPress={() => setBrandDraft(null)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: !brandDraft ? colors.primary : colors.surfaceMuted,
                    borderRadius: radii.pill,
                  },
                ]}
              >
                <Text style={{ color: !brandDraft ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                  All
                </Text>
              </Pressable>
              {(brandsQuery.data || []).map((b) => {
                const active = brandDraft === b._id;
                return (
                  <Pressable
                    key={b._id}
                    onPress={() => setBrandDraft(active ? null : b._id)}
                    style={[
                      styles.filterChip,
                      styles.brandChipRow,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceMuted,
                        borderRadius: radii.pill,
                      },
                    ]}
                  >
                    {b.logoUrl ? (
                      <Image
                        source={{ uri: b.logoUrl }}
                        style={styles.brandChipImg}
                        contentFit="cover"
                      />
                    ) : null}
                    <Text style={{ color: active ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                      {b.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>

        <View style={styles.filterBlock}>
          <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>MINIMUM RATING</Text>
          <View style={styles.chipsRow}>
            {[4, 3, 2].map((r) => {
              const active = minRatingDraft === r;
              return (
                <Pressable
                  key={r}
                  onPress={() => setMinRatingDraft(active ? null : r)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceMuted,
                      borderRadius: radii.pill,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                    {r}★ &amp; above
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.filterBlock}>
          <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>MINIMUM DISCOUNT</Text>
          <View style={styles.chipsRow}>
            {[10, 25, 40].map((d) => {
              const active = minDiscountDraft === d;
              return (
                <Pressable
                  key={d}
                  onPress={() => setMinDiscountDraft(active ? null : d)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? colors.deal : colors.surfaceMuted,
                      borderRadius: radii.pill,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                    {d}%+ Off
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Pressable
          onPress={() => setFeaturedDraft((f) => !f)}
          style={[
            styles.filterChip,
            {
              alignSelf: 'flex-start',
              backgroundColor: featuredDraft ? colors.primarySoft : colors.surfaceMuted,
              borderRadius: radii.md,
            },
          ]}
        >
          <Text style={{ color: featuredDraft ? colors.primary : colors.text, fontSize: 12.5, fontWeight: '700' }}>
            {featuredDraft ? '✓ Featured Items Only' : 'Featured Items Only'}
          </Text>
        </Pressable>

        <View style={styles.sheetActions}>
          <ShopixoButton
            title="Reset"
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => {
              setMinPriceDraft('');
              setMaxPriceDraft('');
              setMinRatingDraft(null);
              setMinDiscountDraft(null);
              setFeaturedDraft(false);
              setCatDraft(null);
              setSubcatDraft(null);
              setBrandDraft(null);
              dispatch(resetFilters({ preserveQuery: true }));
              setFilterSheetOpen(false);
            }}
          />
          <ShopixoButton title="Apply Filters" style={{ flex: 2 }} onPress={applyFilters} />
        </View>
      </AnimatedBottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbar: { flexDirection: 'row', borderBottomWidth: 1, height: 44 },
  toolBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  toolText: { fontSize: 12.5, fontWeight: '700' },
  activeChipsBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    padding: 16,
    gap: 10,
  },
  listContent: { padding: 14, paddingBottom: 32 },
  gridRow: { justifyContent: 'space-between', marginBottom: 12 },
  sheetOption: { padding: 14 },
  filterBlock: { gap: 8 },
  filterLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  pricePair: { flexDirection: 'row', gap: 10 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 8 },
  brandBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  brandStripChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  brandChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandChipImg: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
  },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
});
