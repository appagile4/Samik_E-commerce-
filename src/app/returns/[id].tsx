import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, Headphones } from 'lucide-react-native';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { BadgePill, ErrorStateView } from '@/components/common/StateViews';
import { OrderCardSkeleton } from '@/components/skeletons/ShimmerBox';
import { useGetMyReturnsQuery } from '@/features/returns/returnApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { formatDateTime, formatNPR, formatStatusLabel } from '@/utils/formatters';

const RETURN_STEPS = [
  'REQUESTED',
  'UNDER_REVIEW',
  'APPROVED',
  'PICKUP_SCHEDULED',
  'PICKUP_ASSIGNED',
  'PICKED_UP',
  'RECEIVED',
  'INSPECTED',
  'COMPLETED',
] as const;

export default function ReturnTimelineDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const returnId = String(id || '');
  const { colors, radii, shadows } = useThemeTokens();

  const returnsQuery = useGetMyReturnsQuery();
  const ret = (returnsQuery.data?.returns || []).find((r) => r.id === returnId);

  const stageIdx = RETURN_STEPS.indexOf(
    (ret?.status || '').toUpperCase() as (typeof RETURN_STEPS)[number],
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title={ret?.returnNumber || 'Return Status'}
        subtitle="Reverse logistics & inspection steps"
      />

      {returnsQuery.isLoading ? (
        <View style={{ padding: 16 }}>
          <OrderCardSkeleton />
        </View>
      ) : !ret ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            title="Return record not found"
            message="This return request could not be matched in your account."
            onRetry={() => void returnsQuery.refetch()}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View
            style={[
              styles.card,
              shadows.card,
              { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>
                {ret.orderItem?.productTitle || 'Return Item'}
              </Text>
              <BadgePill
                label={formatStatusLabel(ret.status)}
                tone={
                  ret.status === 'REJECTED'
                    ? 'danger'
                    : ret.status === 'COMPLETED'
                      ? 'success'
                      : 'primary'
                }
              />
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
              Reason: {ret.reason} · Qty {ret.quantity} · Resolution: {ret.resolutionType || 'REFUND'}
            </Text>
            {ret.approvedAmount ? (
              <Text style={{ color: colors.success, fontSize: 13.5, fontWeight: '800' }}>
                Approved Refund Amount: {formatNPR(ret.approvedAmount)}
              </Text>
            ) : null}
            {ret.rejectionReason ? (
              <View style={[styles.rejectBox, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm }]}>
                <Text style={{ color: colors.danger, fontSize: 12.5, fontWeight: '700' }}>
                  Rejection Reason: {ret.rejectionReason}
                </Text>
              </View>
            ) : null}
          </View>

          {ret.status !== 'REJECTED' ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
              ]}
            >
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '800', marginBottom: 4 }}>
                Resolution Timeline
              </Text>
              {RETURN_STEPS.map((st, idx) => {
                const done = stageIdx >= idx;
                return (
                  <View key={st} style={styles.stepRow}>
                    <View style={styles.trackCol}>
                      <View
                        style={[
                          styles.dot,
                          {
                            backgroundColor: done ? colors.success : colors.surfaceMuted,
                            borderColor: done ? colors.success : colors.borderStrong,
                          },
                        ]}
                      >
                        {done ? <CheckCircle2 size={12} color="#FFFFFF" /> : null}
                      </View>
                      {idx < RETURN_STEPS.length - 1 ? (
                        <View
                          style={[
                            styles.line,
                            { backgroundColor: stageIdx > idx ? colors.success : colors.border },
                          ]}
                        />
                      ) : null}
                    </View>
                    <Text
                      style={{
                        color: done ? colors.text : colors.textMuted,
                        fontSize: 13,
                        fontWeight: done ? '800' : '600',
                        paddingBottom: 12,
                      }}
                    >
                      {formatStatusLabel(st)}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          {ret.inspection ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
              ]}
            >
              <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '800' }}>
                Warehouse Inspection Notes
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>
                Status: {formatStatusLabel(ret.inspection.status)} ·{' '}
                {formatDateTime(ret.inspection.inspectedAt)}
              </Text>
              {ret.inspection.notes ? (
                <Text style={{ color: colors.text, fontSize: 13 }}>{ret.inspection.notes}</Text>
              ) : null}
            </View>
          ) : null}

          <ShopixoButton
            title="Open Support Ticket for This Return"
            variant="outline"
            icon={<Headphones size={16} color={colors.text} />}
            onPress={() => router.push('/support/new')}
          />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 32 },
  card: { borderWidth: 1, padding: 14, gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  rejectBox: { padding: 10 },
  stepRow: { flexDirection: 'row', gap: 10, minHeight: 30 },
  trackCol: { width: 20, alignItems: 'center' },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: { width: 2, flex: 1, marginVertical: 2 },
});
