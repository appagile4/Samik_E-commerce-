import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemeTokens } from '@/theme/ThemeProvider';

interface PaginationFooterProps {
  loadingMore: boolean;
  hasMore: boolean;
  itemCount: number;
  totalCount?: number;
  error?: string | null;
  onLoadMore: () => void;
  itemLabel?: string;
}

export function PaginationFooter({
  loadingMore,
  hasMore,
  itemCount,
  totalCount,
  error,
  onLoadMore,
  itemLabel = 'products',
}: PaginationFooterProps) {
  const { colors } = useThemeTokens();

  if (itemCount === 0 && !loadingMore && !error) {
    return null;
  }

  if (loadingMore) {
    return (
      <View style={styles.footerContainer}>
        <View
          style={[
            styles.loadingPill,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
            {`Loading more ${itemLabel}...`}
          </Text>
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.footerContainer}>
        <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
        <Pressable
          onPress={onLoadMore}
          style={({ pressed }) => [
            styles.actionBtn,
            {
              backgroundColor: pressed ? colors.primarySoft : colors.surface,
              borderColor: colors.primary,
            },
          ]}
        >
          <Text style={[styles.actionBtnText, { color: colors.primary }]}>Tap to Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (hasMore) {
    return (
      <View style={styles.footerContainer}>
        {typeof totalCount === 'number' && totalCount > itemCount ? (
          <Text style={[styles.countHint, { color: colors.textMuted }]}>
            {`Showing ${itemCount} of ${totalCount} ${itemLabel}`}
          </Text>
        ) : null}
        <Pressable
          onPress={onLoadMore}
          style={({ pressed }) => [
            styles.actionBtn,
            {
              backgroundColor: pressed ? colors.primarySoft : colors.surface,
              borderColor: colors.primary,
            },
          ]}
        >
          <Text style={[styles.actionBtnText, { color: colors.primary }]}>
            {`Load More ${itemLabel.charAt(0).toUpperCase()}${itemLabel.slice(1)}`}
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.endContainer}>
      <Text style={[styles.endText, { color: colors.textMuted }]}>
        {`Showing all ${itemCount} ${itemLabel}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  footerContainer: {
    paddingVertical: 16,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  actionBtn: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  countHint: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  endContainer: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  endText: {
    fontSize: 12,
    fontWeight: '500',
  },
});
