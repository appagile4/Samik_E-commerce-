import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LogOut,
  MapPin,
  ShieldAlert,
} from 'lucide-react-native';
import React from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useDispatch } from 'react-redux';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { teardownPushOnLogout } from '@/services/socketAndPushService';
import {
  useGetProfileQuery,
  useGetSecurityDepositQuery,
  useLogoutPartnerMutation,
} from '@/store/deliveryApi';
import { logout } from '@/store/slices/authSlice';
import { resetDutyState } from '@/store/slices/dutySlice';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { secureTokenStorage } from '@/utils/secureStorage';

const TIMELINE_STAGES = [
  { key: 'SUBMITTED', label: 'Application Submitted' },
  { key: 'UNDER_REVIEW', label: 'KYC Under Review' },
  { key: 'VEHICLE_PENDING', label: 'Vehicle Verification Pending' },
  { key: 'DEPOSIT_PENDING', label: 'Security Deposit Pending' },
  { key: 'TRAINING_PENDING', label: 'Training & Briefing Pending' },
  { key: 'APPROVED', label: 'Approved & Ready for Duty' },
];

export default function ApplicationStatusScreen() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { data: profile, isLoading, refetch, isFetching } = useGetProfileQuery();
  const { data: deposit } = useGetSecurityDepositQuery();
  const [logoutApi] = useLogoutPartnerMutation();

  const partner = profile?.partner;
  const app = profile?.application;
  const status = (partner?.kycStatus || app?.status || 'PENDING_APPROVAL').toUpperCase();
  const isApproved =
    status === 'APPROVED' || partner?.onboardingStatus === 'APPROVED';
  const isRejectedOrResubmit =
    status === 'REJECTED' || status === 'RESUBMISSION_REQUIRED' || status === 'SUSPENDED';

  const handleLogout = async () => {
    try {
      const { refreshToken } = await secureTokenStorage.getTokens();
      if (refreshToken) {
        await logoutApi({ refreshToken }).unwrap().catch(() => null);
      }
    } finally {
      await teardownPushOnLogout();
      await secureTokenStorage.clearTokens();
      dispatch(resetDutyState());
      dispatch(logout());
      router.replace('/(auth)/login');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Application Status"
        subtitle={partner?.partnerCode ? `Partner ID: ${partner.partnerCode}` : 'Verification Tracker'}
        showBack={false}
        dark
        rightSlot={
          <Pressable onPress={() => void handleLogout()} hitSlop={8}>
            <LogOut size={20} color={SHOPIXO_COLORS.white} />
          </Pressable>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
        }
      >
        {isLoading ? (
          <LoadingCardSkeleton count={3} />
        ) : (
          <>
            <SectionCard elevated style={{ marginBottom: SPACING.md }}>
              <View style={styles.statusHeader}>
                {isApproved ? (
                  <CheckCircle2 size={28} color={SHOPIXO_COLORS.dutyOnline} />
                ) : isRejectedOrResubmit ? (
                  <AlertTriangle size={28} color={SHOPIXO_COLORS.danger} />
                ) : (
                  <Clock size={28} color={SHOPIXO_COLORS.brandRoyal} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.statusTitle}>Current Onboarding Status</Text>
                  <View style={{ marginTop: 4 }}>
                    <StatusPill label={status} />
                  </View>
                </View>
              </View>

              {app?.rejectionReason || app?.remarks ? (
                <View style={styles.remarksBox}>
                  <Text style={styles.remarksLabel}>Admin Remarks</Text>
                  <Text style={styles.remarksText}>
                    {app?.rejectionReason || app?.remarks}
                  </Text>
                </View>
              ) : null}

              {partner?.assignedZoneName ? (
                <View style={styles.zoneRow}>
                  <MapPin size={16} color={SHOPIXO_COLORS.brandRoyal} />
                  <Text style={styles.zoneText}>
                    Assigned Zone: {partner.assignedZoneName}
                  </Text>
                </View>
              ) : null}
            </SectionCard>

            {deposit && deposit.isBlockingActiveDuty ? (
              <SectionCard style={styles.depositAlertCard}>
                <View style={styles.alertRow}>
                  <ShieldAlert size={20} color={SHOPIXO_COLORS.warning} />
                  <Text style={styles.alertText}>
                    {deposit.bannerAlert ||
                      'Your refundable security deposit is pending. Complete it to unlock active orders.'}
                  </Text>
                </View>
                <PrimaryButton
                  title="Pay Pending Security Deposit"
                  variant="secondary"
                  onPress={() => router.push('/onboarding/security-deposit')}
                  style={{ marginTop: SPACING.md }}
                />
              </SectionCard>
            ) : null}

            <SectionCard>
              <Text style={styles.timelineHeading}>Verification Stages</Text>
              <View style={styles.timelineList}>
                {TIMELINE_STAGES.map((stage, idx) => {
                  const active =
                    isApproved ||
                    idx === 0 ||
                    (stage.key === 'UNDER_REVIEW' && status.includes('REVIEW')) ||
                    (stage.key === 'DEPOSIT_PENDING' && status.includes('DEPOSIT'));
                  return (
                    <View key={stage.key} style={styles.timelineItem}>
                      <View
                        style={[
                          styles.dot,
                          {
                            backgroundColor: isApproved
                              ? SHOPIXO_COLORS.dutyOnline
                              : active
                                ? SHOPIXO_COLORS.brandRoyal
                                : SHOPIXO_COLORS.borderStrong,
                          },
                        ]}
                      />
                      <Text
                        style={[
                          styles.stageLabel,
                          active && {
                            fontWeight: '700',
                            color: SHOPIXO_COLORS.textPrimary,
                          },
                        ]}
                      >
                        {stage.label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </SectionCard>

            <View style={{ gap: SPACING.md, marginTop: SPACING.xl }}>
              {isApproved ? (
                <PrimaryButton
                  title="Open Delivery Duty Dashboard"
                  variant="success"
                  onPress={() => router.replace('/(tabs)/home')}
                />
              ) : (
                <PrimaryButton
                  title={
                    isRejectedOrResubmit
                      ? 'Update Documents / Resubmit'
                      : 'Review Submitted Details'
                  }
                  variant="primary"
                  onPress={() => router.push('/onboarding')}
                />
              )}
              <PrimaryButton
                title="Contact Delivery Support"
                variant="outline"
                onPress={() => router.push('/support')}
              />
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  statusHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  statusTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  remarksBox: {
    marginTop: SPACING.md,
    backgroundColor: SHOPIXO_COLORS.warningSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
  },
  remarksLabel: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.warning },
  remarksText: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textPrimary, marginTop: 2 },
  zoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs + 2,
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: SHOPIXO_COLORS.border,
  },
  zoneText: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy },
  depositAlertCard: {
    backgroundColor: SHOPIXO_COLORS.warningSoft,
    borderColor: '#FDE68A',
    marginBottom: SPACING.md,
  },
  alertRow: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'center' },
  alertText: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.warning, flex: 1 },
  timelineHeading: {
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.textPrimary,
    marginBottom: SPACING.md,
  },
  timelineList: { gap: SPACING.md },
  timelineItem: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  dot: { width: 12, height: 12, borderRadius: 6 },
  stageLabel: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textMuted },
});
