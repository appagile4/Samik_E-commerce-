import { useRouter } from 'expo-router';
import { CheckSquare, ChevronDown, ChevronUp, Square } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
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
import { useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function OnboardingAgreementScreen() {
  const router = useRouter();
  const { colors, spacing, typography, layout } = useAppTheme();
  const { data: policies = [], isLoading } = useGetDeliveryPoliciesQuery();
  const [recordConsent] = useRecordPolicyConsentMutation();
  const [submitStep, { isLoading: submitting }] = useSubmitOnboardingStepMutation();

  const [acceptedMap, setAcceptedMap] = useState<Record<string, boolean>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const toggleAccept = useCallback((id: string) => {
    setAcceptedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const acceptAll = useCallback(() => {
    const next: Record<string, boolean> = {};
    policies.forEach((p) => {
      next[p._id] = true;
    });
    setAcceptedMap(next);
  }, [policies]);

  const handleSubmitApplication = useCallback(async () => {
    const missing = policies.filter((p) => !acceptedMap[p._id]);
    if (policies.length > 0 && missing.length > 0) {
      Alert.alert(
        'Consent Required',
        'Please review and accept all Samik Delivery / Shopixo Delivery Partner agreements and policies before submitting.',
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
  }, [acceptedMap, policies, recordConsent, router, submitStep]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Step 6 · Partner Agreement"
        subtitle="Versioned policy acceptance"
        rightSlot={
          policies.length > 0 ? (
            <Pressable onPress={acceptAll} hitSlop={8}>
              <Text style={[typography.caption, { fontWeight: '800', color: colors.brandRoyal }]}>
                Accept All
              </Text>
            </Pressable>
          ) : null
        }
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
      >
        <View style={layout.contentContainerStyle}>
          {isLoading ? (
            <LoadingCardSkeleton count={4} />
          ) : policies.length === 0 ? (
            <SectionCard>
              <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
                By submitting your Samik Delivery onboarding application, you agree to Shopixo Delivery Partner terms, COD handling, refundable security deposit rules, and safety guidelines.
              </Text>
            </SectionCard>
          ) : (
            <View style={{ gap: spacing.md }}>
              {policies.map((policy) => {
                const checked = Boolean(acceptedMap[policy._id]);
                const expanded = expandedId === policy._id;
                return (
                  <SectionCard key={policy._id}>
                    <View style={[styles.policyHeader, { gap: spacing.md }]}>
                      <Pressable
                        onPress={() => toggleAccept(policy._id)}
                        style={{ padding: 2 }}
                      >
                        {checked ? (
                          <CheckSquare size={22} color={colors.dutyOnline} />
                        ) : (
                          <Square size={22} color={colors.textMuted} />
                        )}
                      </Pressable>

                      <Pressable
                        onPress={() => setExpandedId(expanded ? null : policy._id)}
                        style={{ flex: 1 }}
                      >
                        <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                          {policy.title}
                        </Text>
                        <Text style={[typography.caption, { color: colors.textMuted, marginTop: 2 }]}>
                          Version {policy.version} · Tap to {expanded ? 'collapse' : 'read'}
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => setExpandedId(expanded ? null : policy._id)}
                        hitSlop={8}
                      >
                        {expanded ? (
                          <ChevronUp size={18} color={colors.textSecondary} />
                        ) : (
                          <ChevronDown size={18} color={colors.textSecondary} />
                        )}
                      </Pressable>
                    </View>

                    {expanded ? (
                      <Text
                        style={[
                          typography.bodyRegular,
                          {
                            color: colors.textSecondary,
                            marginTop: spacing.md,
                            paddingTop: spacing.md,
                            borderTopWidth: 1,
                            borderTopColor: colors.border,
                          },
                        ]}
                      >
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
            style={{ marginTop: spacing.xl }}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  policyHeader: { flexDirection: 'row', alignItems: 'center' },
});
