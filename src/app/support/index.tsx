import { useRouter } from 'expo-router';
import { ChevronDown, ChevronRight, ChevronUp, Headphones, Plus } from 'lucide-react-native';
import React, { useState } from 'react';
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
import {
  useGetSupportKbQuery,
  useGetSupportTicketsQuery,
} from '@/store/deliveryApi';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDateTime } from '@/utils/formatters';

export default function DeliverySupportHomeScreen() {
  const router = useRouter();
  const { data: kb = [] } = useGetSupportKbQuery();
  const { data: ticketsRes, isLoading, isFetching, refetch } = useGetSupportTicketsQuery({
    page: 1,
    limit: 25,
  });

  const [expandedKb, setExpandedKb] = useState<string | null>(null);
  const tickets = ticketsRes?.items ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Delivery Support"
        subtitle="Dedicated Delivery Partner helpdesk"
        dark
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
        }
      >
        <PrimaryButton
          title="Raise New Support Ticket"
          variant="secondary"
          icon={<Plus size={18} color={SHOPIXO_COLORS.white} />}
          onPress={() => router.push('/support/new')}
          style={{ marginBottom: SPACING.lg }}
        />

        <Text style={styles.heading}>My Support Tickets ({tickets.length})</Text>

        {isLoading ? (
          <LoadingCardSkeleton count={3} />
        ) : tickets.length === 0 ? (
          <SectionCard style={{ marginBottom: SPACING.lg }}>
            <View style={styles.emptyRow}>
              <Headphones size={20} color={SHOPIXO_COLORS.textMuted} />
              <Text style={styles.emptyText}>
                You have no open support tickets. Raise one anytime for KYC, payouts, COD, or route issues.
              </Text>
            </View>
          </SectionCard>
        ) : (
          <View style={{ gap: SPACING.sm, marginBottom: SPACING.lg }}>
            {tickets.map((t) => (
              <Pressable
                key={t._id}
                onPress={() => router.push(`/support/${t._id}` as never)}
              >
                <SectionCard>
                  <View style={styles.rowBetween}>
                    <Text style={styles.ticketCode}>
                      {t.ticketNumber || `#${t._id.slice(-6)}`}
                    </Text>
                    <StatusPill label={t.status} />
                  </View>
                  <Text style={styles.ticketSubject} numberOfLines={2}>
                    {t.subject}
                  </Text>
                  <View style={styles.rowBetween}>
                    <Text style={styles.ticketMeta}>
                      {t.category} · {t.priority}
                    </Text>
                    <View style={styles.openRow}>
                      <Text style={styles.openDate}>{formatDateTime(t.updatedAt)}</Text>
                      <ChevronRight size={15} color={SHOPIXO_COLORS.textMuted} />
                    </View>
                  </View>
                </SectionCard>
              </Pressable>
            ))}
          </View>
        )}

        {kb.length > 0 ? (
          <>
            <Text style={styles.heading}>Partner Help Articles</Text>
            <View style={{ gap: SPACING.sm }}>
              {kb.map((article) => {
                const open = expandedKb === article._id;
                return (
                  <SectionCard key={article._id}>
                    <Pressable
                      onPress={() => setExpandedKb(open ? null : article._id)}
                      style={styles.kbRow}
                    >
                      <Text style={styles.kbTitle}>{article.title}</Text>
                      {open ? (
                        <ChevronUp size={18} color={SHOPIXO_COLORS.textSecondary} />
                      ) : (
                        <ChevronDown size={18} color={SHOPIXO_COLORS.textSecondary} />
                      )}
                    </Pressable>
                    {open ? (
                      <Text style={styles.kbBody}>
                        {article.content || article.summary}
                      </Text>
                    ) : null}
                  </SectionCard>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  heading: {
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  emptyRow: { flexDirection: 'row', gap: SPACING.md, alignItems: 'center' },
  emptyText: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary, flex: 1 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ticketCode: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.brandRoyal },
  ticketSubject: {
    ...TYPOGRAPHY.body,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginVertical: 4,
  },
  ticketMeta: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  openDate: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  kbRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kbTitle: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary, flex: 1 },
  kbBody: {
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: SHOPIXO_COLORS.border,
  },
});
