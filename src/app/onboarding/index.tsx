import { useRouter } from 'expo-router';
import {
  BadgeCheck,
  Building2,
  Car,
  ChevronRight,
  FileText,
  Landmark,
  ScrollText,
  ShieldCheck,
  UserCheck,
} from 'lucide-react-native';
import React, { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import {
  useGetProfileQuery,
  useGetSecurityDepositQuery,
} from '@/store/deliveryApi';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatCurrency } from '@/utils/formatters';

export default function OnboardingOverviewScreen() {
  const router = useRouter();
  const { colors, radius, spacing, typography, layout } = useAppTheme();
  const { data: profile, isLoading, refetch } = useGetProfileQuery();
  const { data: deposit } = useGetSecurityDepositQuery();

  const { refreshing, onRefresh } = useManualRefresh(refetch);

  const app = profile?.application;
  const partner = profile?.partner;

  const steps = useMemo(
    () => [
      {
        key: 'personal',
        title: '1. Personal Info & Zone',
        subtitle: app?.personalInfo?.fullName
          ? `${app.personalInfo.fullName} · ${app?.locationInfo?.city || 'Zone pending'}`
          : 'Legal name, residential address, emergency contact & zone',
        done: Boolean(app?.personalInfo?.fullName && app?.locationInfo?.city),
        route: '/onboarding/personal-details',
        icon: UserCheck,
      },
      {
        key: 'vehicle',
        title: '2. Delivery Vehicle',
        subtitle: app?.vehicleInfo?.category
          ? `${app.vehicleInfo.category.replace(/_/g, ' ')} ${app.vehicleInfo.registrationNumber || ''}`
          : 'Bicycle, Scooter, Motorcycle, Three-Wheeler or Four-Wheeler',
        done: Boolean(app?.vehicleInfo?.category),
        route: '/onboarding/vehicle-details',
        icon: Car,
      },
      {
        key: 'docs',
        title: '3. Private KYC & Vehicle Docs',
        subtitle: `${app?.documents?.length || 0} document(s) uploaded privately`,
        done: (app?.documents?.length || 0) >= 2,
        route: '/onboarding/document-upload',
        icon: FileText,
      },
      {
        key: 'bank',
        title: '4. Payout Bank Account',
        subtitle: app?.bankInfo?.maskedAccountNumber
          ? `${app.bankInfo.bankName} · ${app.bankInfo.maskedAccountNumber}`
          : 'Encrypted bank account & IFSC for weekly/monthly payouts',
        done: Boolean(app?.bankInfo?.maskedAccountNumber || app?.bankInfo?.ifscCode),
        route: '/onboarding/bank-details',
        icon: Landmark,
      },
      {
        key: 'deposit',
        title: '5. Security Deposit',
        subtitle: deposit
          ? deposit.status === 'NOT_REQUIRED'
            ? 'No security deposit required'
            : `${formatCurrency(deposit.paidAmount)} of ${formatCurrency(deposit.requiredAmount)} paid`
          : 'Refundable vehicle security deposit liability ledger',
        done:
          deposit?.status === 'PAID' ||
          deposit?.status === 'NOT_REQUIRED' ||
          (deposit?.pendingAmount ?? 1) <= 0,
        route: '/onboarding/security-deposit',
        icon: ShieldCheck,
      },
      {
        key: 'agreement',
        title: '6. Policies & Final Submission',
        subtitle: `${app?.acceptedPolicies?.length || 0} policy consent(s) recorded`,
        done: (app?.acceptedPolicies?.length || 0) >= 3,
        route: '/onboarding/agreement',
        icon: ScrollText,
      },
      {
        key: 'status',
        title: '7. Application & Approval Tracker',
        subtitle: `Status: ${partner?.kycStatus || app?.status || 'DRAFT'}`,
        done: partner?.kycStatus === 'APPROVED' || partner?.onboardingStatus === 'APPROVED',
        route: '/onboarding/application-status',
        icon: BadgeCheck,
      },
    ],
    [app, deposit, partner?.kycStatus, partner?.onboardingStatus],
  );

  const completedCount = useMemo(() => steps.filter((s) => s.done).length, [steps]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Partner Onboarding"
        subtitle={`${completedCount} of ${steps.length} steps ready`}
        showBack={false}
        rightSlot={
          <StatusPill label={partner?.kycStatus || app?.status || 'DRAFT'} tone="info" />
        }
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
          {isLoading && !profile ? (
            <LoadingCardSkeleton count={4} />
          ) : (
            <>
              <SectionCard tone="brand" style={{ marginBottom: spacing.lg }}>
                <View style={[styles.bannerRow, { gap: spacing.md }]}>
                  <Building2 size={22} color={colors.brandRoyal} />
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.h3, { color: colors.textPrimary }]}>
                      Complete Verification to Start Earning
                    </Text>
                    <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                      Documents are stored privately with signed access, and bank details are encrypted on our servers.
                    </Text>
                  </View>
                </View>
              </SectionCard>

              <View style={{ gap: spacing.sm + 2 }}>
                {steps.map((step) => {
                  const IconComp = step.icon;
                  return (
                    <Pressable
                      key={step.key}
                      onPress={() => router.push(step.route as never)}
                      style={[
                        styles.stepCard,
                        {
                          gap: spacing.md,
                          backgroundColor: colors.surface,
                          borderRadius: radius.lg,
                          padding: spacing.md,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.stepIcon,
                          {
                            backgroundColor: step.done ? colors.successSoft : colors.brandSky,
                          },
                        ]}
                      >
                        <IconComp
                          size={20}
                          color={step.done ? colors.success : colors.brandRoyal}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                          {step.title}
                        </Text>
                        <Text
                          style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}
                          numberOfLines={2}
                        >
                          {step.subtitle}
                        </Text>
                      </View>
                      <StatusPill label={step.done ? 'DONE' : 'PENDING'} />
                      <ChevronRight size={18} color={colors.textMuted} />
                    </Pressable>
                  );
                })}
              </View>

              <PrimaryButton
                title="Start / Continue Onboarding"
                onPress={() => {
                  const next = steps.find((s) => !s.done) || steps[steps.length - 1];
                  router.push(next.route as never);
                }}
                style={{ marginTop: spacing.xl }}
              />
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bannerRow: { flexDirection: 'row', alignItems: 'flex-start' },
  stepCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  stepIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
