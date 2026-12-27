import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LogOut,
  MapPin,
  ShieldAlert,
} from 'lucide-react-native';
import React, { useCallback } from 'react';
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
import { useManualRefresh } from '@/hooks/useManualRefresh';
import { teardownPushOnLogout } from '@/services/socketAndPushService';
import {
  useGetProfileQuery,
  useGetSecurityDepositQuery,
  useLogoutPartnerMutation,
} from '@/store/deliveryApi';
import { logout } from '@/store/slices/authSlice';
import { resetDutyState } from '@/store/slices/dutySlice';
import { useAppTheme } from '@/theme/useAppTheme';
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
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();
  const { data: profile, isLoading, refetch } = useGetProfileQuery();
  const { data: deposit } = useGetSecurityDepositQuery();
  const [logoutApi] = useLogoutPartnerMutation();

  const { refreshing, onRefresh } = useManualRefresh(refetch);

  const partner = profile?.partner;
  const app = profile?.application;
  const rejectionDetails = profile?.rejectionDetails;
  const depRefundSummary = profile?.depositRefundSummary;
  const status = (
    partner?.status ||
    partner?.kycStatus ||
    app?.status ||
    'PENDING_APPROVAL'
  ).toUpperCase();
  const isRejected = status === 'REJECTED';
  const isApproved =
    !isRejected && (status === 'APPROVED' || partner?.onboardingStatus === 'APPROVED');
  const isRejectedOrResubmit =
    status === 'REJECTED' || status === 'RESUBMISSION_REQUIRED' || status === 'SUSPENDED';

  const rejectionCategoryText =
    rejectionDetails?.rejectionCategoryLabel ||
    partner?.rejectionCategoryLabel ||
    partner?.rejectionCategory ||
    deposit?.latestRejection?.rejectionCategory ||
    null;
  const rejectionReasonText =
    rejectionDetails?.rejectionReason ||
    partner?.rejectionReason ||
    app?.rejectionReason ||
    deposit?.latestRejection?.rejectionReason ||
    app?.remarks ||
    null;
  const latestRefund = depRefundSummary?.latestRefund || deposit?.refundRequests?.[0] || null;
  const paidDepositNum = Number(
    depRefundSummary?.verifiedPaidAmount ??
      deposit?.verifiedPaidAmount ??
      deposit?.paidAmount ??
      0,
  );
  const refundableNum = Number(
    latestRefund?.requestedAmount ??
      depRefundSummary?.refundableAmount ??
      deposit?.currentHeldBalance ??
      0,
  );
  const refundTxRef =
    latestRefund?.refundReference || latestRefund?.gatewayRefundRef || null;

  const handleLogout = useCallback(async () => {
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
  }, [dispatch, logoutApi, router]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Application Status"
        subtitle={partner?.partnerCode ? `Partner ID: ${partner.partnerCode}` : 'Verification Tracker'}
        showBack={false}
        rightSlot={
          <Pressable
            onPress={() => void handleLogout()}
            hitSlop={8}
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              backgroundColor: colors.surfaceMuted,
              borderWidth: 1,
              borderColor: colors.border,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            <LogOut size={18} color={colors.headerText} />
          </Pressable>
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
            <LoadingCardSkeleton count={3} />
          ) : (
            <>
              <SectionCard elevated style={{ marginBottom: spacing.md }}>
                <View style={[styles.statusHeader, { gap: spacing.md }]}>
                  {isApproved ? (
                    <CheckCircle2 size={28} color={colors.dutyOnline} />
                  ) : isRejectedOrResubmit ? (
                    <AlertTriangle size={28} color={colors.danger} />
                  ) : (
                    <Clock size={28} color={colors.brandRoyal} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.h3, { color: colors.textPrimary }]}>
                      Current Onboarding Status
                    </Text>
                    <View style={{ marginTop: 4 }}>
                      <StatusPill label={status} />
                    </View>
                  </View>
                </View>

                {rejectionReasonText || isRejected ? (
                  <View
                    style={{
                      marginTop: spacing.md,
                      backgroundColor: isRejected ? colors.dangerSoft : colors.warningSoft,
                      padding: spacing.md,
                      borderRadius: radius.md,
                    }}
                  >
                    <Text
                      style={[
                        typography.micro,
                        { color: isRejected ? colors.danger : colors.warning },
                      ]}
                    >
                      {isRejected ? 'Application Rejected' : 'Admin Remarks'}
                    </Text>
                    {isRejected && rejectionCategoryText ? (
                      <Text
                        style={[
                          typography.caption,
                          { fontWeight: '700', color: colors.danger, marginTop: 4 },
                        ]}
                      >
                        Category: {rejectionCategoryText.replace(/_/g, ' ')}
                      </Text>
                    ) : null}
                    <Text style={[typography.bodyRegular, { color: colors.textPrimary, marginTop: 2 }]}>
                      {rejectionReasonText ||
                        'Your delivery rider application was not approved during verification.'}
                    </Text>
                  </View>
                ) : null}

                {partner?.assignedZoneName ? (
                  <View
                    style={[
                      styles.zoneRow,
                      {
                        marginTop: spacing.md,
                        paddingTop: spacing.md,
                        borderTopColor: colors.border,
                      },
                    ]}
                  >
                    <MapPin size={16} color={colors.brandRoyal} />
                    <Text style={[typography.body, { fontWeight: '700', color: colors.brandRoyal }]}>
                      Assigned Zone: {partner.assignedZoneName}
                    </Text>
                  </View>
                ) : null}
              </SectionCard>

              {isRejected && (
                <SectionCard elevated style={{ marginBottom: spacing.md }}>
                  <View style={[styles.alertRow, { gap: spacing.sm }]}>
                    <ShieldAlert size={20} color={colors.brandRoyal} />
                    <Text style={[typography.h3, { color: colors.textPrimary, fontSize: 15 }]}>
                      Security Deposit &amp; Refund Status
                    </Text>
                  </View>
                  <Text
                    style={[
                      typography.bodyRegular,
                      tabularNums,
                      { color: colors.textPrimary, marginTop: spacing.sm },
                    ]}
                  >
                    {paidDepositNum > 0
                      ? `Security Deposit Paid: NPR ${paidDepositNum.toLocaleString('en-IN')}`
                      : 'No verified security deposit payment was recorded on this account.'}
                  </Text>
                  {paidDepositNum > 0 && (
                    <View style={{ marginTop: spacing.sm, gap: 6 }}>
                      <Text style={[typography.bodyRegular, tabularNums, { color: colors.textPrimary }]}>
                        Refundable Amount: NPR {refundableNum.toLocaleString('en-IN')}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={[typography.bodyRegular, { color: colors.textPrimary }]}>
                          Refund Status:
                        </Text>
                        <StatusPill label={latestRefund?.status || 'REFUND_PENDING'} />
                      </View>
                      {refundTxRef ? (
                        <Text
                          style={[
                            typography.bodyRegular,
                            tabularNums,
                            { fontWeight: '700', color: colors.textPrimary },
                          ]}
                        >
                          Refund Transaction Reference: {refundTxRef}
                        </Text>
                      ) : null}
                      {latestRefund?.failureReason ? (
                        <Text style={[typography.bodyRegular, { color: colors.danger }]}>
                          Note: {latestRefund.failureReason}
                        </Text>
                      ) : null}
                      <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 4 }]}>
                        {latestRefund?.status === 'REFUND_COMPLETED' ||
                        latestRefund?.status === 'REFUNDED'
                          ? 'Your security deposit refund has been completed.'
                          : latestRefund?.status === 'NOT_ELIGIBLE'
                            ? 'Your refund is currently held due to unresolved liabilities. Check the Deposit Center for details.'
                            : 'Your security deposit will be returned through the supported refund method. You can track its status here.'}
                      </Text>
                      <PrimaryButton
                        title="Track Security Deposit Refund"
                        variant="outline"
                        onPress={() => router.push('/wallet/security-deposit')}
                        style={{ marginTop: spacing.sm }}
                      />
                    </View>
                  )}
                </SectionCard>
              )}

              {!isRejected && deposit && deposit.isBlockingActiveDuty ? (
                <SectionCard tone="warning" style={{ marginBottom: spacing.md }}>
                  <View style={[styles.alertRow, { gap: spacing.sm }]}>
                    <ShieldAlert size={20} color={colors.warning} />
                    <Text style={[typography.bodyRegular, { color: colors.warning, flex: 1 }]}>
                      {deposit.bannerAlert ||
                        'Your refundable security deposit is pending. Complete it to unlock active orders.'}
                    </Text>
                  </View>
                  <PrimaryButton
                    title="Pay Pending Security Deposit"
                    variant="secondary"
                    onPress={() => router.push('/onboarding/security-deposit')}
                    style={{ marginTop: spacing.md }}
                  />
                </SectionCard>
              ) : null}

              <SectionCard>
                <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: spacing.md }]}>
                  Verification Stages
                </Text>
                <View style={{ gap: spacing.md }}>
                  {TIMELINE_STAGES.map((stage, idx) => {
                    const active =
                      isApproved ||
                      idx === 0 ||
                      (stage.key === 'UNDER_REVIEW' && status.includes('REVIEW')) ||
                      (stage.key === 'DEPOSIT_PENDING' && status.includes('DEPOSIT'));
                    return (
                      <View key={stage.key} style={[styles.timelineItem, { gap: spacing.md }]}>
                        <View
                          style={[
                            styles.dot,
                            {
                              backgroundColor: isApproved
                                ? colors.dutyOnline
                                : active
                                  ? colors.brandRoyal
                                  : colors.borderStrong,
                            },
                          ]}
                        />
                        <Text
                          style={[
                            typography.bodyRegular,
                            {
                              color: active ? colors.textPrimary : colors.textMuted,
                              fontWeight: active ? '700' : '400',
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

              <View style={{ gap: spacing.md, marginTop: spacing.xl }}>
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
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  statusHeader: { flexDirection: 'row', alignItems: 'center' },
  zoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderTopWidth: 1,
  },
  alertRow: { flexDirection: 'row', alignItems: 'center' },
  timelineItem: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
