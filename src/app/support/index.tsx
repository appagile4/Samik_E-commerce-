import { useRouter } from 'expo-router';
import { ChevronDown, ChevronRight, ChevronUp, Headphones, Plus } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import {
  useGetSupportKbQuery,
  useGetSupportTicketsQuery,
} from '@/store/deliveryApi';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatDateTime } from '@/utils/formatters';

export default function DeliverySupportHomeScreen() {
  const router = useRouter();
  const { colors, spacing, typography, layout } = useAppTheme();
  const { data: kb = [] } = useGetSupportKbQuery();
  const { data: ticketsRes, isLoading, refetch } = useGetSupportTicketsQuery({
    page: 1,
    limit: 25,
  });

  const { refreshing, onRefresh } = useManualRefresh(refetch);
  const [expandedKb, setExpandedKb] = useState<string | null>(null);
  const tickets = useMemo(() => ticketsRes?.items ?? [], [ticketsRes?.items]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Delivery Support"
        subtitle="Dedicated Delivery Partner helpdesk"
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brandRoyal}
          />
        }
      >
        <View style={layout.contentContainerStyle}>
          <PrimaryButton
            title="Raise New Support Ticket"
            variant="secondary"
            icon={<Plus size={18} color={colors.white} />}
            onPress={() => router.push('/support/new')}
            style={{ marginBottom: spacing.lg }}
          />

          <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: spacing.sm }]}>
            My Support Tickets ({tickets.length})
          </Text>

          {isLoading && !ticketsRes ? (
            <LoadingCardSkeleton count={3} />
          ) : tickets.length === 0 ? (
            <SectionCard style={{ marginBottom: spacing.lg }}>
              <View style={[styles.emptyRow, { gap: spacing.md }]}>
                <Headphones size={20} color={colors.textMuted} />
                <Text style={[typography.bodyRegular, { color: colors.textSecondary, flex: 1 }]}>
                  You have no open support tickets. Raise one anytime for KYC, payouts, COD, or route issues.
                </Text>
              </View>
            </SectionCard>
          ) : (
            <View style={{ gap: spacing.sm, marginBottom: spacing.lg }}>
              {tickets.map((t) => (
                <Pressable
                  key={t._id}
                  onPress={() => router.push(`/support/${t._id}` as never)}
                >
                  <SectionCard>
                    <View style={styles.rowBetween}>
                      <Text style={[typography.micro, { color: colors.brandRoyal }]}>
                        {t.ticketNumber || `#${t._id.slice(-6)}`}
                      </Text>
                      <StatusPill label={t.status} />
                    </View>
                    <Text
                      style={[
                        typography.body,
                        { fontWeight: '700', color: colors.textPrimary, marginVertical: 4 },
                      ]}
                      numberOfLines={2}
                    >
                      {t.subject}
                    </Text>
                    <View style={styles.rowBetween}>
                      <Text style={[typography.caption, { color: colors.textSecondary }]}>
                        {t.category} · {t.priority}
                      </Text>
                      <View style={styles.openRow}>
                        <Text style={[typography.micro, { color: colors.textMuted }]}>
                          {formatDateTime(t.updatedAt)}
                        </Text>
                        <ChevronRight size={15} color={colors.textMuted} />
                      </View>
                    </View>
                  </SectionCard>
                </Pressable>
              ))}
            </View>
          )}

          {kb.length > 0 ? (
            <>
              <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: spacing.sm }]}>
                Partner Help Articles
              </Text>
              <View style={{ gap: spacing.sm }}>
                {kb.map((article) => {
                  const open = expandedKb === article._id;
                  return (
                    <SectionCard key={article._id}>
                      <Pressable
                        onPress={() => setExpandedKb(open ? null : article._id)}
                        style={styles.kbRow}
                      >
                        <Text
                          style={[
                            typography.body,
                            { fontWeight: '700', color: colors.textPrimary, flex: 1 },
                          ]}
                        >
                          {article.title}
                        </Text>
                        {open ? (
                          <ChevronUp size={18} color={colors.textSecondary} />
                        ) : (
                          <ChevronDown size={18} color={colors.textSecondary} />
                        )}
                      </Pressable>
                      {open ? (
                        <Text
                          style={[
                            typography.bodyRegular,
                            { color: colors.textSecondary, marginTop: spacing.sm },
                          ]}
                        >
                          {article.content || article.summary}
                        </Text>
                      ) : null}
                    </SectionCard>
                  );
                })}
              </View>
            </>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyRow: { flexDirection: 'row', alignItems: 'center' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  kbRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
});
