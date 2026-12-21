import { useRouter } from 'expo-router';
import { CheckSquare, ChevronDown, ChevronUp, Square } from 'lucide-react-native';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import {
  useGetDeliveryPoliciesQuery,
  useRecordPolicyConsentMutation,
  useSubmitOnboardingStepMutation,
} from '@/store/deliveryApi';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function OnboardingAgreementScreen() {
  const router = useRouter();
  const { data: policies = [], isLoading } = useGetDeliveryPoliciesQuery();
  const [recordConsent] = useRecordPolicyConsentMutation();
  const [submitStep, { isLoading: submitting }] = useSubmitOnboardingStepMutation();

  const [acceptedMap, setAcceptedMap] = useState<Record<string, boolean>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const toggleAccept = (id: string) => {
    setAcceptedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const acceptAll = () => {
    const next: Record<string, boolean> = {};
    policies.forEach((p) => {
      next[p._id] = true;
    });
    setAcceptedMap(next);
  };

  const handleSubmitApplication = async () => {
    const missing = policies.filter((p) => !acceptedMap[p._id]);
    if (policies.length > 0 && missing.length > 0) {
      Alert.alert(
        'Consent Required',
        'Please review and accept all Samik Rider / Shopixo Delivery Partner agreements and policies before submitting.',
      );
      return;
    }

    try {
      await Promise.all(
        policies.map((p) =>
          recordConsent({ policyId: p._id, version: p.version }).unwrap().catch(() => null),
        ),
      );

      await submitStep({
        step: 6,
        acceptedPolicies: policies.map((p) => ({
          policyType: p.policyType,
          version: p.version,
        })),
        submit: true,
      }).unwrap();

      Alert.alert(
        'Application Submitted',
        'Your Delivery Partner application is now under Super Admin review.',
      );
      router.replace('/onboarding/application-status');
    } catch (err) {
      Alert.alert('Submission Failed', extractApiErrorMessage(err));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Step 6 · Partner Agreement"
        subtitle="Versioned policy acceptance"
        rightSlot={
          policies.length > 0 ? (
            <Pressable onPress={acceptAll}>
              <Text style={styles.acceptAll}>Accept All</Text>
            </Pressable>
          ) : null
        }
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        {isLoading ? (
          <LoadingCardSkeleton count={4} />
        ) : policies.length === 0 ? (
          <SectionCard>
            <Text style={styles.policyBody}>
              By submitting your Samik Rider onboarding application, you agree to Shopixo Delivery Partner terms, COD handling, refundable security deposit rules, and safety guidelines.
            </Text>
          </SectionCard>
        ) : (
          <View style={{ gap: SPACING.md }}>
            {policies.map((policy) => {
              const checked = Boolean(acceptedMap[policy._id]);
              const expanded = expandedId === policy._id;
              return (
                <SectionCard key={policy._id}>
                  <View style={styles.policyHeader}>
                    <Pressable
                      onPress={() => toggleAccept(policy._id)}
                      style={styles.checkWrap}
                    >
                      {checked ? (
                        <CheckSquare size={22} color={SHOPIXO_COLORS.dutyOnline} />
                      ) : (
                        <Square size={22} color={SHOPIXO_COLORS.textMuted} />
                      )}
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        setExpandedId(expanded ? null : policy._id)
                      }
                      style={{ flex: 1 }}
                    >
                      <Text style={styles.policyTitle}>{policy.title}</Text>
                      <Text style={styles.policyVersion}>
                        Version {policy.version} · Tap to {expanded ? 'collapse' : 'read'}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        setExpandedId(expanded ? null : policy._id)
                      }
                      hitSlop={8}
                    >
                      {expanded ? (
                        <ChevronUp size={18} color={SHOPIXO_COLORS.textSecondary} />
                      ) : (
                        <ChevronDown size={18} color={SHOPIXO_COLORS.textSecondary} />
                      )}
                    </Pressable>
                  </View>

                  {expanded ? (
                    <Text style={styles.policyBody}>
                      {policy.contentText || policy.summary || 'Full terms accepted under platform policy.'}
                    </Text>
                  ) : null}
                </SectionCard>
              );
            })}
          </View>
        )}

        <PrimaryButton
          title="Accept Terms & Submit Application"
          variant="success"
          onPress={handleSubmitApplication}
          loading={submitting}
          style={{ marginTop: SPACING.xl }}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  acceptAll: {
    ...TYPOGRAPHY.caption,
    fontWeight: '800',
    color: SHOPIXO_COLORS.brandRoyal,
  },
  policyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  checkWrap: { padding: 2 },
  policyTitle: {
    ...TYPOGRAPHY.body,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
  },
  policyVersion: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textMuted,
    marginTop: 2,
  },
  policyBody: {
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: SHOPIXO_COLORS.border,
  },
});
