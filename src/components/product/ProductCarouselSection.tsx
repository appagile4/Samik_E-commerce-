import { ArrowRight } from 'lucide-react-native';
import React, { memo, useCallback } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BadgePill } from '@/components/common/StateViews';
import { ProductCardSkeleton } from '@/components/skeletons/ShimmerBox';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { ProductItem } from '@/types/api';
import { ProductCard } from './ProductCard';

interface ProductCarouselSectionProps {
  title: string;
  subtitle?: string;
  badgeText?: string;
  products: ProductItem[];
  loading?: boolean;
  onViewAll?: () => void;
  sponsoredIds?: Set<string>;
}

const CAROUSEL_ITEM_STRIDE = 164; // cardWidth (154) + gap (10)

export const ProductCarouselSection = memo(function ProductCarouselSection({
  title,
  subtitle,
  badgeText,
  products,
  loading = false,
  onViewAll,
  sponsoredIds,
}: ProductCarouselSectionProps) {
  const { colors } = useThemeTokens();

  const keyExtractor = useCallback((item: ProductItem) => item._id, []);
  const getItemLayout = useCallback(
    (_data: ArrayLike<ProductItem> | null | undefined, index: number) => ({
      length: CAROUSEL_ITEM_STRIDE,
      offset: CAROUSEL_ITEM_STRIDE * index,
      index,
    }),
    [],
  );
  const renderCarouselItem = useCallback(
    ({ item }: { item: ProductItem }) => (
      <View style={styles.cardSlot}>
        <ProductCard
          product={item}
          mode="carousel"
          cardWidth={154}
          isSponsored={Boolean(sponsoredIds?.has(item._id))}
        />
      </View>
    ),
    [sponsoredIds],
  );

  if (!loading && products.length === 0) {
    return null;
  }

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <View style={styles.titleLine}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {title}
            </Text>
            {badgeText ? <BadgePill label={badgeText} tone="deal" /> : null}
          </View>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {onViewAll ? (
          <Pressable
            onPress={onViewAll}
            style={styles.seeAllBtn}
            hitSlop={8}
          >
            <Text style={[styles.seeAllText, { color: colors.primary }]}>See All</Text>
            <ArrowRight size={14} color={colors.primary} />
          </Pressable>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.skeletonRow}>
          {[0, 1, 2].map((i) => (
            <ProductCardSkeleton key={i} width={154} />
          ))}
        </View>
      ) : (
        <FlatList
          horizontal
          data={products}
          keyExtractor={keyExtractor}
          renderItem={renderCarouselItem}
          getItemLayout={getItemLayout}
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  section: {
    marginTop: 18,
    gap: 10,
  },
  headerRow: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 17.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  seeAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 16,
    gap: 10,
  },
  cardSlot: {
    paddingBottom: 4,
  },
  skeletonRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 10,
  },
});
