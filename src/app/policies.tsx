import { CheckCircle2, ChevronDown } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { BadgePill, ErrorStateView } from '@/components/common/StateViews';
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

interface FallbackPolicyDoc {
  id: string;
  policyType: string;
  version: string;
  title: string;
  summary: string;
  contentMarkdown: string;
  effectiveDate?: string;
  isLiveBackendRecord: boolean;
}

const DEFAULT_CUSTOMER_POLICIES: FallbackPolicyDoc[] = [
  {
    id: 'local-customer-terms',
    policyType: 'CUSTOMER_TERMS',
    version: '2.0.0',
    title: 'Samik Shopping Nepal — Customer Terms & Conditions',
    summary:
      'Marketplace terms covering customer accounts, NPR billing, eSewa/Khalti/Fonepay/Razorpay & eligible COD payments, dispatch tracking, and account deletion.',
    contentMarkdown: [
      '1. Marketplace Scope & Customer Accounts: Samik Shopping Nepal operates a multi-vendor marketplace serving customers across all 7 provinces. Customer accounts are strictly for personal shopping and cannot access Seller, Delivery Partner, or Admin portals.',
      '2. Pricing & Multi-Seller Fulfillment: All totals are displayed in Nepalese Rupees (NPR) including product totals, discounts, shipping fees, and applicable taxes prior to checkout. Items from different sellers create independent suborders tailored to seller packing readiness.',
      '3. Payments & COD: Digital payments via eSewa, Khalti, Fonepay, and card gateways are verified server-side. Cash on Delivery (COD) is supported on eligible products within configured distance (standard up to 10 km) and order value caps (standard up to NPR 5,000).',
      '4. Delivery & Reviews: Smart dispatch pairs verified Samik Delivery riders with seller packing readiness. Customers may submit product ratings and photos; reviews can only be deleted by the authoring buyer or an administrator.',
      '5. Account Deletion: Customers can permanently delete their account anytime from Account -> Security & Privacy once all active orders, returns, and exchanges are settled.',
    ].join('\n\n'),
    isLiveBackendRecord: false,
  },
  {
    id: 'local-returns-policy',
    policyType: 'RETURNS_REFUNDS_POLICY',
    version: '2.0.0',
    title: 'Samik Shopping Nepal — Return, Replacement & Refund Policy',
    summary:
      'Standard 7-day return & variant exchange window, reverse pickup, QC inspection, and refund timelines.',
    contentMarkdown: [
      '1. Return Window: Eligible delivered items can be requested for return, replacement, or size/variant exchange within 7 calendar days of delivery (or the product-specific window listed at purchase).',
      '2. Eligible Reasons & Packaging: Damaged/defective items, wrong product/variant/size, missing accessories, expired goods, or items not as described. Keep original brand tags, boxes, accessories, and photo proof intact.',
      '3. Resolution Options: Choose a refund (original payment gateway or Samik Wallet/bank transfer for COD), an exact replacement (subject to stock), or a variant/size exchange.',
      '4. Quality Check & Refund Timing: Approved requests trigger reverse pickup via Samik Delivery. After hub Quality Check approval, wallet refunds settle immediately and digital gateway refunds typically credit within 2–7 business days.',
    ].join('\n\n'),
    isLiveBackendRecord: false,
  },
  {
    id: 'local-cancellation-policy',
    policyType: 'CANCELLATION_POLICY',
    version: '2.0.0',
    title: 'Samik Shopping Nepal — Cancellation & Shipping Policy',
    summary:
      'Free pre-dispatch cancellation, instant prepaid refund initiation, live delivery milestones, and unfulfilled timeout protection.',
    contentMarkdown: [
      '1. Before Seller Dispatch: Cancel any pending or packing suborder inside My Orders before the seller hands the parcel to a rider. Reserved stock releases automatically and prepaid payments queue a full refund.',
      '2. After Dispatch: Once a parcel is Dispatched / Out for Delivery, in-app cancellation is locked; eligible delivered products can use our Return Policy instead.',
      '3. Shipping & Auto-Cancellation Safeguard: Shipping fees reflect road distance, vehicle category, and checkout policy. Orders unassigned past the platform window or cancelled pre-packing receive full automatic refunds.',
    ].join('\n\n'),
    isLiveBackendRecord: false,
  },
  {
    id: 'local-privacy-policy',
    policyType: 'PRIVACY_POLICY',
    version: '2.0.0',
    title: 'Samik Shopping Nepal — Privacy & Data Protection Policy',
    summary:
      'How customer identity, Nepal addresses, GPS pins, payment references, push tokens, and account deletion are protected.',
    contentMarkdown: [
      '1. Data Collected: Name, verified email, +977 mobile number, saved delivery address, landmark, pincode, optional GPS coordinates for delivery routing, payment verification references (no raw card/wallet PIN storage), review images, and device push tokens.',
      '2. Privacy & Access Control: Customer data is never sold to data brokers and is strictly role-isolated across APIs and notifications. Address and recipient phone are shared solely with fulfilling sellers and assigned riders during active orders.',
      '3. Account Deletion: Permanent self-service account deletion verifies zero active orders/returns, anonymizes profile identity, clears saved addresses, wishlist, cart, OAuth links, and push tokens, and revokes all active sessions immediately.',
    ].join('\n\n'),
    isLiveBackendRecord: false,
  },
];

export default function LegalPoliciesScreen() {
  const { colors, radii, shadows } = useThemeTokens();
  const { showToast } = useToast();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);

  const policiesQuery = useGetPublishedPoliciesQuery();
  const consentsQuery = useGetMyPolicyConsentsQuery(undefined, { skip: !isAuthenticated });
  const [acceptConsent, { isLoading: consenting }] = useAcceptPolicyConsentMutation();

  const mergedPolicies = useMemo<FallbackPolicyDoc[]>(() => {
    const live = (policiesQuery.data || []) as {
      id: string;
      policyType: string;
      version: string;
      title: string;
      summary?: string | null;
      contentMarkdown: string;
      effectiveDate?: string;
    }[];

    const byType = new Map<string, FallbackPolicyDoc>();
    for (const def of DEFAULT_CUSTOMER_POLICIES) {
      byType.set(def.policyType, def);
    }

    for (const item of live) {
      const text = (item.contentMarkdown || '').trim();
      const isSubstantial =
        Boolean(text) && (item.version !== '1.0.0' || text.length >= 280);
      const existing = byType.get(item.policyType);
      if (isSubstantial || !existing) {
        byType.set(item.policyType, {
          id: item.id,
          policyType: item.policyType,
          version: item.version,
          title: item.title,
          summary: item.summary || existing?.summary || '',
          contentMarkdown: text || existing?.contentMarkdown || '',
          effectiveDate: item.effectiveDate,
          isLiveBackendRecord: true,
        });
      }
    }

    return Array.from(byType.values());
  }, [policiesQuery.data]);

  const [expandedId, setExpandedId] = useState<string | null>('local-customer-terms');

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
        title="Samik Policies & Legal"
        subtitle="Terms, Return & Refund, Cancellation, and Privacy"
      />

      {policiesQuery.isLoading ? (
        <View style={{ padding: 16, gap: 12 }}>
          <OrderCardSkeleton />
          <OrderCardSkeleton />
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
          {policiesQuery.isError ? (
            <ErrorStateView
              message={extractApiErrorMessage(policiesQuery.error)}
              onRetry={() => void policiesQuery.refetch()}
            />
          ) : null}

          {mergedPolicies.map((policy, idx) => {
            const expanded = expandedId === policy.id || (expandedId === null && idx === 0);
            const consentedAt = consentMap.get(policy.id);

            return (
              <View
                key={`${policy.policyType}-${policy.id}`}
                style={[
                  styles.card,
                  shadows.card,
                  { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
                ]}
              >
                <Pressable
                  onPress={() => setExpandedId(expanded ? '' : policy.id)}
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
                      {policy.contentMarkdown.replace(/##\s*/g, '').replace(/\*\*/g, '')}
                    </Text>
                    {policy.effectiveDate ? (
                      <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                        Effective date: {formatShortDate(policy.effectiveDate)}
                      </Text>
                    ) : null}
                    {isAuthenticated && policy.isLiveBackendRecord ? (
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
