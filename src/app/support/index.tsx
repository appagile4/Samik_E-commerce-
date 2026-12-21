import { router } from 'expo-router';
import { ChevronDown, ChevronRight, Headphones, MessageSquare, Plus, Search } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { BadgePill, EmptyStateView, ToneKind } from '@/components/common/StateViews';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import { useGetPublishedPoliciesQuery } from '@/features/policies/policyApi';
import { useGetReturnPoliciesQuery } from '@/features/returns/returnApi';
import {
  useGetCustomerKnowledgeBaseQuery,
  useGetMySupportTicketsQuery,
} from '@/features/support/supportApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { formatShortDate, formatStatusLabel } from '@/utils/formatters';

function getTicketTone(status?: string): ToneKind {
  const s = (status || '').toUpperCase();
  if (s === 'RESOLVED' || s === 'CLOSED') return 'success';
  if (s === 'IN_PROGRESS' || s === 'WAITING_FOR_SUPPORT') return 'primary';
  return 'warning';
}

export default function HelpAndSupportCenterScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const [faqQuery, setFaqQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const ticketsQuery = useGetMySupportTicketsQuery(undefined, { skip: !isAuthenticated });
  const kbQuery = useGetCustomerKnowledgeBaseQuery(faqQuery || undefined);
  const policiesQuery = useGetPublishedPoliciesQuery();
  const returnPoliciesQuery = useGetReturnPoliciesQuery();

  // Build policy + backend Knowledge Base FAQs cleanly without hardcoded answers or fake live bots
  const faqItems = useMemo(() => {
    const items: { id: string; category: string; q: string; a: string }[] = [];
    for (const kb of kbQuery.data || []) {
      items.push({
        id: `kb-${kb._id}`,
        category: formatStatusLabel(kb.category),
        q: kb.title,
        a: `${kb.summary}\n${kb.content}`,
      });
    }
    const activeReturnPolicy = (returnPoliciesQuery.data || []).find((p) => p.isActive);
    if (activeReturnPolicy) {
      items.push({
        id: 'ret-window',
        category: 'Returns',
        q: 'What is the eligible return & replacement window?',
        a: `Active platform return policy allows eligible requests within ${activeReturnPolicy.returnWindowDays} days of delivery. Replacements: ${
          activeReturnPolicy.replacementAllowed ? 'Supported' : 'Not supported'
        }. Variant exchanges: ${activeReturnPolicy.exchangeAllowed ? 'Supported' : 'Not supported'}.`,
      });
    }

    for (const pol of policiesQuery.data || []) {
      items.push({
        id: pol.id,
        category: formatStatusLabel(pol.policyType),
        q: pol.title,
        a: pol.summary || pol.contentMarkdown.slice(0, 260),
      });
    }

    const q = faqQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.q.toLowerCase().includes(q) ||
        i.a.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q),
    );
  }, [kbQuery.data, policiesQuery.data, returnPoliciesQuery.data, faqQuery]);

  const quickTopics = [
    { key: 'ORDER', title: 'Order Help', desc: 'Cancellations & items' },
    { key: 'PAYMENT', title: 'Payment & Refund', desc: 'eSewa, Khalti, Fonepay' },
    { key: 'RETURN', title: 'Returns & Exchange', desc: 'Pickups & inspections' },
    { key: 'DELIVERY', title: 'Delivery Issues', desc: 'Address & courier help' },
  ];

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Help Centre & Support"
        subtitle="Policy-backed guides & customer support tickets"
        rightAction={
          <ShopixoButton
            title="New Ticket"
            size="sm"
            variant="soft"
            icon={<Plus size={14} color={colors.primary} />}
            onPress={() => {
              if (!isAuthenticated) {
                router.push({ pathname: '/auth/login', params: { redirect: '/support/new' } });
                return;
              }
              router.push('/support/new');
            }}
          />
        }
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={ticketsQuery.isFetching || policiesQuery.isFetching}
            onRefresh={() => {
              void policiesQuery.refetch();
              if (isAuthenticated) void ticketsQuery.refetch();
            }}
          />
        }
      >
        {/* Quick Help Topic Tiles */}
        <Text style={[styles.sectionHead, { color: colors.text }]}>Choose a Support Topic</Text>
        <View style={styles.topicGrid}>
          {quickTopics.map((topic) => (
            <Pressable
              key={topic.key}
              onPress={() => {
                if (!isAuthenticated) {
                  router.push({ pathname: '/auth/login', params: { redirect: '/support/new' } });
                  return;
                }
                router.push({ pathname: '/support/new', params: { category: topic.key } });
              }}
              style={[
                styles.topicCard,
                shadows.card,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
              ]}
            >
              <Headphones size={18} color={colors.primary} />
              <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '800' }}>
                {topic.title}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>{topic.desc}</Text>
            </Pressable>
          ))}
        </View>

        {/* My Support Tickets */}
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionHead, { color: colors.text }]}>My Support Tickets</Text>
          {isAuthenticated ? (
            <Pressable onPress={() => router.push('/support/new')}>
              <Text style={{ color: colors.primary, fontSize: 12.5, fontWeight: '800' }}>
                + Create Ticket
              </Text>
            </Pressable>
          ) : null}
        </View>

        {!isAuthenticated ? (
          <EmptyStateView
            icon={<MessageSquare size={22} color={colors.primary} />}
            title="Sign in to view your tickets"
            message="Track ticket replies and open new issues tied to your orders."
            actionLabel="Sign In"
            onAction={() => router.push({ pathname: '/auth/login', params: { redirect: '/support' } })}
          />
        ) : (ticketsQuery.data || []).length === 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
            ]}
          >
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
              You have no support tickets yet. Tap &ldquo;New Ticket&rdquo; anytime if you need help.
            </Text>
          </View>
        ) : (
          (ticketsQuery.data || []).map((t) => (
            <Pressable
              key={t._id}
              onPress={() => router.push({ pathname: '/support/[id]', params: { id: t._id } })}
              style={[
                styles.card,
                shadows.card,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '800' }}>
                  {t.ticketNumber} · {t.category}
                </Text>
                <BadgePill label={formatStatusLabel(t.status)} tone={getTicketTone(t.status)} />
              </View>
              <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '700' }}>
                {t.subject}
              </Text>
              <View style={styles.rowBetween}>
                <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                  {t.messages?.length || 0} messages · {formatShortDate(t.createdAt)}
                </Text>
                <ChevronRight size={15} color={colors.primary} />
              </View>
            </Pressable>
          ))
        )}

        {/* Published Policy FAQs */}
        <Text style={[styles.sectionHead, { color: colors.text, marginTop: 6 }]}>
          Marketplace FAQs &amp; Published Policies
        </Text>
        <ShopixoInput
          value={faqQuery}
          onChangeText={setFaqQuery}
          placeholder="Search policies and FAQs..."
          leftIcon={<Search size={16} color={colors.textMuted} />}
        />

        {faqItems.length === 0 ? (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md }]}>
            <Text style={{ color: colors.textMuted, fontSize: 12.5 }}>
              No published FAQ / policy documents matched your search, or policies have not been published yet on backend (`GET /policies/published`).
            </Text>
          </View>
        ) : (
          faqItems.map((faq) => {
            const expanded = expandedId === faq.id;
            return (
              <Pressable
                key={faq.id}
                onPress={() => setExpandedId(expanded ? null : faq.id)}
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <BadgePill label={faq.category} tone="primary" />
                    <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '700' }}>
                      {faq.q}
                    </Text>
                  </View>
                  <ChevronDown
                    size={16}
                    color={colors.textSecondary}
                    style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}
                  />
                </View>
                {expanded ? (
                  <Text style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 19 }}>
                    {faq.a}
                  </Text>
                ) : null}
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 32 },
  sectionHead: { fontSize: 16, fontWeight: '800' },
  topicGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  topicCard: { width: '48.5%', borderWidth: 1, padding: 14, gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  card: { borderWidth: 1, padding: 14, gap: 8 },
});
