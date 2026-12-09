import { CheckCircle2, ChevronDown, FileText } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { BadgePill, EmptyStateView, ErrorStateView } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import { OrderCardSkeleton } from '@/components/skeletons/ShimmerBox';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import {
  useAcceptPolicyConsentMutation,
  useGetMyPolicyConsentsQuery,
  useGetPublishedPoliciesQuery,
} from '@/features/policies/policyApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage, formatShortDate, formatStatusLabel } from '@/utils/formatters';

export default function LegalPoliciesScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const { showToast } = useToast();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const policiesQuery = useGetPublishedPoliciesQuery();
  const consentsQuery = useGetMyPolicyConsentsQuery(undefined, { skip: !isAuthenticated });
  const [acceptConsent, { isLoading: consenting }] = useAcceptPolicyConsentMutation();

  const consentMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of consentsQuery.data || []) {
      map.set(c.policyVersionId, c.consentedAt);
    }
    return map;
  }, [consentsQuery.data]);

  const handleConsent = async (policyId: string) => {
    try {
      await acceptConsent(policyId).unwrap();
      showToast('Policy consent recorded.', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Failed to record policy consent.'), 'error');
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title="Legal & Marketplace Policies"
        subtitle="Terms, Privacy, Returns, Cancellation & Replacement"
      />

      {policiesQuery.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}>
          <OrderCardSkeleton />
          <OrderCardSkeleton />
        </View>
      ) : policiesQuery.isError ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            message={extractApiErrorMessage(policiesQuery.error)}
            onRetry={() => void policiesQuery.refetch()}
          />
        </View>
      ) : (policiesQuery.data || []).length === 0 ? (
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<FileText size={24} color={colors.primary} />}
            title="No published policies yet"
            message="Once Admin publishes policies via Policy Governance, full versioned terms appear here."
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={policiesQuery.isFetching}
              onRefresh={() => {
                void policiesQuery.refetch();
                if (isAuthenticated) void consentsQuery.refetch();
              }}
            />
          }
        >
          {(policiesQuery.data || []).map((policy) => {
            const expanded = expandedId === policy.id;
            const consentedAt = consentMap.get(policy.id);

            return (
              <View
                key={policy.id}
                style={[
                  styles.card,
                  shadows.card,
                  { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
                ]}
              >
                <Pressable
                  onPress={() => setExpandedId(expanded ? null : policy.id)}
                  style={styles.headerBtn}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                      <BadgePill label={formatStatusLabel(policy.policyType)} tone="primary" />
                      <BadgePill label={`v${policy.version}`} tone="neutral" />
                      {consentedAt ? <BadgePill label="Consented" tone="success" /> : null}
                    </View>
                    <Text style={{ color: colors.text, fontSize: 15, fontWeight: '800' }}>
                      {policy.title}
                    </Text>
                    {policy.summary ? (
                      <Text style={{ color: colors.textSecondary, fontSize: 12.5 }}>
                        {policy.summary}
                      </Text>
                    ) : null}
                  </View>
                  <ChevronDown
                    size={18}
                    color={colors.textMuted}
                    style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}
                  />
                </Pressable>

                {expanded ? (
                  <View style={[styles.bodyWrap, { borderTopColor: colors.border }]}>
                    <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 20 }}>
                      {policy.contentMarkdown}
                    </Text>
                    {policy.effectiveDate ? (
                      <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                        Effective date: {formatShortDate(policy.effectiveDate)}
                      </Text>
                    ) : null}
                    {isAuthenticated ? (
                      consentedAt ? (
                        <View style={styles.consentedRow}>
                          <CheckCircle2 size={15} color={colors.success} />
                          <Text style={{ color: colors.success, fontSize: 12.5, fontWeight: '700' }}>
                            Accepted on {formatShortDate(consentedAt)}
                          </Text>
                        </View>
                      ) : (
                        <ShopixoButton
                          title="Accept & Record Consent"
                          size="sm"
                          variant="soft"
                          loading={consenting}
                          onPress={() => void handleConsent(policy.id)}
                        />
                      )
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 32 },
  card: { borderWidth: 1, padding: 14, gap: 10 },
  headerBtn: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bodyWrap: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, gap: 10 },
  consentedRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
