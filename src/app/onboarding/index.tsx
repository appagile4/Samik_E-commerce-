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
import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import {
  useGetProfileQuery,
  useGetSecurityDepositQuery,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatCurrency } from '@/utils/formatters';

export default function OnboardingOverviewScreen() {
  const router = useRouter();
  const { data: profile, isLoading, refetch, isFetching } = useGetProfileQuery();
  const { data: deposit } = useGetSecurityDepositQuery();

  const app = profile?.application;
  const partner = profile?.partner;

  const steps = [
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
  ];

  const completedCount = steps.filter((s) => s.done).length;

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Partner Onboarding"
        subtitle={`${completedCount} of ${steps.length} steps ready`}
        showBack={false}
        dark
        rightSlot={
          <StatusPill label={partner?.kycStatus || app?.status || 'DRAFT'} tone="info" />
        }
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
        }
      >
        {isLoading ? (
          <LoadingCardSkeleton count={4} />
        ) : (
          <>
            <SectionCard style={styles.bannerCard}>
              <View style={styles.bannerRow}>
                <Building2 size={22} color={SHOPIXO_COLORS.brandRoyal} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.bannerTitle}>Complete Verification to Start Earning</Text>
                  <Text style={styles.bannerBody}>
                    Documents are stored privately with signed access, and bank details are encrypted on our servers.
                  </Text>
                </View>
              </View>
            </SectionCard>

            <View style={styles.list}>
              {steps.map((step) => {
                const IconComp = step.icon;
                return (
                  <Pressable
                    key={step.key}
                    onPress={() => router.push(step.route as never)}
                    style={styles.stepCard}
                  >
                    <View
                      style={[
                        styles.stepIcon,
                        {
                          backgroundColor: step.done
                            ? SHOPIXO_COLORS.successSoft
                            : SHOPIXO_COLORS.brandSky,
                        },
                      ]}
                    >
                      <IconComp
                        size={20}
                        color={
                          step.done
                            ? SHOPIXO_COLORS.success
                            : SHOPIXO_COLORS.brandNavy
                        }
                      />
                    </View>
                    <View style={styles.stepBody}>
                      <Text style={styles.stepTitle}>{step.title}</Text>
                      <Text style={styles.stepSub} numberOfLines={2}>
                        {step.subtitle}
                      </Text>
                    </View>
                    <StatusPill label={step.done ? 'DONE' : 'PENDING'} />
                    <ChevronRight size={18} color={SHOPIXO_COLORS.textMuted} />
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
              style={{ marginTop: SPACING.xl }}
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxxl,
  },
  bannerCard: {
    backgroundColor: SHOPIXO_COLORS.brandSky,
    borderColor: '#BFDBFE',
    marginBottom: SPACING.lg,
  },
  bannerRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    alignItems: 'flex-start',
  },
  bannerTitle: {
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.brandNavy,
  },
  bannerBody: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: 2,
  },
  list: {
    gap: SPACING.sm + 2,
  },
  stepCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: SHOPIXO_COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  stepIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepBody: {
    flex: 1,
  },
  stepTitle: {
    ...TYPOGRAPHY.body,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
  },
  stepSub: {
    ...TYPOGRAPHY.caption,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: 2,
  },
});
