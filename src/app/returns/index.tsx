import { useRouter } from 'expo-router';
import React from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { OrderListCard } from '@/components/OrderListCard';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useGetOrdersQuery } from '@/store/deliveryApi';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function ReturnsQueueScreen() {
  const router = useRouter();
  const { data, isLoading, isFetching, refetch } = useGetOrdersQuery({
    bucket: 'RETURNS',
    jobType: 'REVERSE',
  });

  const jobs = data?.jobs ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Return Pickups"
        subtitle="Verify condition & return to seller/warehouse"
        dark
      />

      {isLoading ? (
        <View style={{ padding: SPACING.lg }}>
          <LoadingCardSkeleton count={3} />
        </View>
      ) : (
        <FlatList
          data={jobs}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
          }
          renderItem={({ item }) => (
            <OrderListCard
              job={item}
              onPress={(j) => router.push(`/returns/${j._id}` as never)}
            />
          )}
          ListEmptyComponent={
            <SectionCard>
              <Text style={styles.emptyTitle}>No pending return pickups</Text>
              <Text style={styles.emptySub}>
                Reverse logistics tasks approved for pickup appear here.
              </Text>
            </SectionCard>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  listContent: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxxl },
  emptyTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  emptySub: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary, marginTop: 4 },
});
