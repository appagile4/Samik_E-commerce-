import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ArrowUpRight, Camera, Flame, History, Mic, Search, Trash2, X } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { useToast } from '@/components/common/ToastHost';
import { ProductCard } from '@/components/product/ProductCard';
import {
  useGetPublicBrandsQuery,
  useGetPublicCategoriesQuery,
  useGetPublicProductsQuery,
  useLazyGetPublicProductsQuery,
} from '@/features/catalog/catalogApi';
import {
  addRecentSearch,
  clearRecentSearches,
  resetFilters,
  updateFilters,
} from '@/features/search/searchSlice';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { formatNPR } from '@/utils/formatters';

export default function SearchScreen() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const { colors, radii } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const { showToast } = useToast();
  const recentQueries = useAppSelector((s) => s.search.recentQueries);
  const currentQ = useAppSelector((s) => s.search.filters.q);

  const [queryText, setQueryText] = useState(currentQ || '');
  const [debouncedQuery, setDebouncedQuery] = useState(currentQ || '');
  const [pickedVisualUri, setPickedVisualUri] = useState<string | null>(null);
  const [cameraBannerOpen, setCameraBannerOpen] = useState(params.mode === 'camera');
  const [voiceHintActive, setVoiceHintActive] = useState(params.mode === 'voice');

  const categoriesQuery = useGetPublicCategoriesQuery();
  const brandsQuery = useGetPublicBrandsQuery();
  const popularQuery = useGetPublicProductsQuery({ page: 1, limit: 8, sort: 'popular' });
  const [triggerSuggest, suggestState] = useLazyGetPublicProductsQuery();

  const handleVisualSearchPick = useCallback(async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('Photo library permission denied. Browse categories below or type to search.', 'info');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
        allowsMultipleSelection: false,
      });
      if (!res.canceled && res.assets[0]) {
        const asset = res.assets[0];
        setPickedVisualUri(asset.uri);
        setCameraBannerOpen(false);
        const cleanFilename = (asset.fileName || '')
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .replace(/\b(IMG|DSC|PXL|image|photo|\d{4,})\b/gi, '')
          .trim();
        if (cleanFilename.length >= 2) {
          setQueryText(cleanFilename);
          showToast(`Searching catalog for "${cleanFilename}"`, 'success');
        } else {
          showToast('Image attached — pick a matching category or type keywords below.', 'info');
        }
      }
    } catch {
      showToast('Could not open photo library.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(queryText.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [queryText]);

  useEffect(() => {
    if (debouncedQuery.length >= 2) {
      void triggerSuggest({ q: debouncedQuery, limit: 8, sort: 'popular' });
    }
  }, [debouncedQuery, triggerSuggest]);

  const matchingCategories = useMemo(() => {
    const q = debouncedQuery.toLowerCase();
    if (!q) return [];
    return (categoriesQuery.data || [])
      .filter((c) => c.name.toLowerCase().includes(q))
      .slice(0, 6);
  }, [categoriesQuery.data, debouncedQuery]);

  const matchingBrands = useMemo(() => {
    const q = debouncedQuery.toLowerCase();
    if (!q) return [];
    return (brandsQuery.data || []).filter((b) => b.name.toLowerCase().includes(q)).slice(0, 6);
  }, [brandsQuery.data, debouncedQuery]);

  const submitSearch = (term?: string) => {
    const finalQ = (term ?? queryText).trim();
    if (finalQ) {
      dispatch(addRecentSearch(finalQ));
    }
    dispatch(resetFilters());
    dispatch(updateFilters({ q: finalQ, sort: 'popular' }));
    router.replace('/products');
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.searchHeader,
          {
            paddingTop: insets.top + 8,
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={[styles.iconBtn, { backgroundColor: colors.surfaceMuted }]}
          hitSlop={8}
        >
          <ArrowLeft size={19} color={colors.text} />
        </Pressable>

        <View
          style={[
            styles.inputShell,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
              borderRadius: radii.md,
            },
          ]}
        >
          <Search size={17} color={colors.textMuted} />
          <TextInput
            autoFocus
            value={queryText}
            onChangeText={setQueryText}
            onSubmitEditing={() => submitSearch()}
            returnKeyType="search"
            placeholder="Search for products, brands, more..."
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.text }]}
          />
          {queryText.length > 0 ? (
            <Pressable onPress={() => setQueryText('')} hitSlop={8}>
              <X size={16} color={colors.textMuted} />
            </Pressable>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable onPress={() => void handleVisualSearchPick()} hitSlop={8}>
                <Camera size={17} color={colors.textMuted} />
              </Pressable>
              <Pressable onPress={() => setVoiceHintActive((prev) => !prev)} hitSlop={8}>
                <Mic size={17} color={voiceHintActive ? colors.primary : colors.textMuted} />
              </Pressable>
            </View>
          )}
        </View>

        <Pressable onPress={() => submitSearch()} style={styles.goBtn} hitSlop={8}>
          <Text style={[styles.goText, { color: colors.primary }]}>Search</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {cameraBannerOpen && !pickedVisualUri ? (
          <Pressable
            onPress={() => void handleVisualSearchPick()}
            style={[
              styles.modeBanner,
              { backgroundColor: colors.primarySoft, borderColor: colors.border, borderRadius: radii.md },
            ]}
          >
            <Camera size={16} color={colors.primary} />
            <Text style={{ flex: 1, fontSize: 12.5, color: colors.text, fontWeight: '600' }}>
              Tap to choose a product photo from your library and search matching items.
            </Text>
            <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '800' }}>Pick</Text>
          </Pressable>
        ) : null}

        {voiceHintActive ? (
          <View
            style={[
              styles.modeBanner,
              { backgroundColor: colors.primarySoft, borderColor: colors.border, borderRadius: radii.md },
            ]}
          >
            <Mic size={16} color={colors.primary} />
            <Text style={{ flex: 1, fontSize: 12.5, color: colors.text, fontWeight: '600' }}>
              Tap your keyboard microphone key to dictate keywords, or choose a category chip below.
            </Text>
          </View>
        ) : null}

        {pickedVisualUri ? (
          <View
            style={[
              styles.modeBanner,
              { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
            ]}
          >
            <Image source={{ uri: pickedVisualUri }} style={{ width: 42, height: 42, borderRadius: 8 }} contentFit="cover" />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 12.5, fontWeight: '700' }}>
                Reference photo selected
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                Pick a category or enter keywords to find matching items
              </Text>
            </View>
            <Pressable onPress={() => setPickedVisualUri(null)} hitSlop={8}>
              <X size={16} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}

        {debouncedQuery.length >= 2 ? (
          <View style={styles.section}>
            {matchingCategories.length > 0 ? (
              <View style={styles.block}>
                <Text style={[styles.label, { color: colors.textMuted }]}>CATEGORIES</Text>
                <View style={styles.chipsWrap}>
                  {matchingCategories.map((c) => (
                    <Pressable
                      key={c._id}
                      onPress={() => {
                        dispatch(resetFilters());
                        dispatch(updateFilters({ categoryId: c._id }));
                        router.replace('/products');
                      }}
                      style={[
                        styles.chip,
                        { backgroundColor: colors.primarySoft, borderRadius: radii.pill },
                      ]}
                    >
                      <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                        {c.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {matchingBrands.length > 0 ? (
              <View style={styles.block}>
                <Text style={[styles.label, { color: colors.textMuted }]}>BRANDS</Text>
                <View style={styles.chipsWrap}>
                  {matchingBrands.map((b) => (
                    <Pressable
                      key={b._id}
                      onPress={() => {
                        dispatch(resetFilters());
                        dispatch(updateFilters({ brandId: b._id }));
                        router.replace('/products');
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                          borderWidth: 1,
                          borderRadius: radii.pill,
                        },
                      ]}
                    >
                      <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
                        {b.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            <Text style={[styles.label, { color: colors.textMuted }]}>
              SUGGESTIONS {suggestState.isFetching ? '(UPDATING...)' : ''}
            </Text>
            {(suggestState.data?.items || []).map((item) => (
              <Pressable
                key={item._id}
                onPress={() => {
                  dispatch(addRecentSearch(item.name));
                  router.push({ pathname: '/products/[id]', params: { id: item._id } });
                }}
                style={[styles.suggestRow, { borderBottomColor: colors.border }]}
              >
                <Search size={15} color={colors.textMuted} />
                <Text style={[styles.suggestName, { color: colors.text }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '800' }}>
                  {formatNPR(
                    item.discountPrice && item.discountPrice > 0
                      ? item.discountPrice
                      : item.basePrice,
                  )}
                </Text>
                <ArrowUpRight size={15} color={colors.textMuted} />
              </Pressable>
            ))}

            {(suggestState.data?.items || []).length === 0 && !suggestState.isFetching ? (
              <Pressable onPress={() => submitSearch()} style={styles.fallbackPress}>
                <Text style={{ color: colors.primary, fontSize: 13.5, fontWeight: '700' }}>
                  Search all products for “{debouncedQuery}”
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <>
            {(categoriesQuery.data || []).length > 0 ? (
              <View style={styles.section}>
                <Text style={[styles.label, { color: colors.textMuted }]}>BROWSE CATEGORIES</Text>
                <View style={styles.chipsWrap}>
                  {(categoriesQuery.data || [])
                    .filter((c) => !c.parentCategoryId && c.isActive !== false)
                    .slice(0, 10)
                    .map((cat) => (
                      <Pressable
                        key={cat._id}
                        onPress={() => {
                          dispatch(resetFilters());
                          dispatch(updateFilters({ categoryId: cat._id }));
                          router.replace('/products');
                        }}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            borderWidth: 1,
                            borderRadius: radii.pill,
                          },
                        ]}
                      >
                        <Text style={{ color: colors.text, fontSize: 12, fontWeight: '600' }}>
                          {cat.name}
                        </Text>
                      </Pressable>
                    ))}
                </View>
              </View>
            ) : null}

            {recentQueries.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.rowHeader}>
                  <View style={styles.iconTitle}>
                    <History size={15} color={colors.textSecondary} />
                    <Text style={[styles.sectionTitle, { color: colors.text }]}>
                      Recent Searches
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => dispatch(clearRecentSearches())}
                    style={styles.clearBtn}
                    hitSlop={8}
                  >
                    <Trash2 size={13} color={colors.danger} />
                    <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '700' }}>
                      Clear
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.chipsWrap}>
                  {recentQueries.map((term) => (
                    <Pressable
                      key={term}
                      onPress={() => submitSearch(term)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: colors.surface,
                          borderColor: colors.border,
                          borderWidth: 1,
                          borderRadius: radii.pill,
                        },
                      ]}
                    >
                      <Text style={{ color: colors.text, fontSize: 12.5, fontWeight: '600' }}>
                        {term}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            <View style={styles.section}>
              <View style={styles.iconTitle}>
                <Flame size={15} color={colors.deal} />
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  Popular Products Right Now
                </Text>
              </View>

              <View style={styles.popularGrid}>
                {(popularQuery.data?.items || []).slice(0, 6).map((p) => (
                  <View key={p._id} style={{ width: '48.5%' }}>
                    <ProductCard product={p} mode="grid" />
                  </View>
                ))}
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  searchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputShell: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 10,
    height: 42,
    gap: 8,
  },
  input: { flex: 1, fontSize: 13.5, fontWeight: '500' },
  goBtn: { paddingHorizontal: 4, paddingVertical: 6 },
  goText: { fontSize: 13.5, fontWeight: '800' },
  scroll: { padding: 16, gap: 18, paddingBottom: 32 },
  modeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    padding: 10,
  },
  section: { gap: 12 },
  block: { gap: 8 },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconTitle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { fontSize: 15, fontWeight: '800' },
  clearBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7 },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  suggestName: { flex: 1, fontSize: 13.5, fontWeight: '600' },
  fallbackPress: { paddingVertical: 12 },
  popularGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
});
