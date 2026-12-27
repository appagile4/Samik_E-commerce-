import { useRouter } from 'expo-router';
import { AlertCircle, CheckCircle2, Shield } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import {
  useGetSecurityDepositQuery,
  useInitiateDepositPaymentMutation,
  useVerifyDepositPaymentMutation,
} from '@/store/deliveryApi';
import { getResponsiveTileWidth, useAppTheme } from '@/theme/useAppTheme';
import type { InitiateDepositResponse } from '@/types/delivery';
import { extractApiErrorMessage, formatCurrency, formatShortDate } from '@/utils/formatters';

const PAYMENT_PROVIDERS = [
  { id: 'ESEWA', label: 'eSewa Wallet' },
  { id: 'KHALTI', label: 'Khalti Wallet' },
  { id: 'FONEPAY', label: 'Fonepay QR' },
  { id: 'UPI', label: 'UPI / QR Pay' },
  { id: 'NET_BANKING', label: 'Net Banking' },
  { id: 'DEBIT_CARD', label: 'Debit Card' },
] as const;

export default function OnboardingSecurityDepositScreen() {
  const router = useRouter();
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();
  const { data: deposit, isLoading, refetch } = useGetSecurityDepositQuery();
  const [initiatePayment, { isLoading: initiating }] =
    useInitiateDepositPaymentMutation();
  const [verifyPayment, { isLoading: verifying }] =
    useVerifyDepositPaymentMutation();

  const { refreshing, onRefresh } = useManualRefresh(refetch);
  const [selectedProvider, setSelectedProvider] = useState<string>('ESEWA');
  const [checkoutSession, setCheckoutSession] = useState<InitiateDepositResponse | null>(null);

  const handleStartPayment = useCallback(async () => {
    if (!deposit || deposit.pendingAmount <= 0) return;
    try {
      const session = await initiatePayment({
        provider: selectedProvider,
        amount: deposit.pendingAmount,
        idempotencyKey: `dep_${Date.now()}`,
      }).unwrap();
      setCheckoutSession(session);
    } catch (err) {
      Alert.alert('Payment Initiation Failed', extractApiErrorMessage(err));
    }
  }, [deposit, initiatePayment, selectedProvider]);

  const handleVerifyGateway = useCallback(
    async (extraPayload?: Record<string, unknown>) => {
      if (!checkoutSession) return;
      try {
        await verifyPayment({
          paymentRef: checkoutSession.paymentRef,
          provider: checkoutSession.provider,
          payload: extraPayload,
        }).unwrap();
        setCheckoutSession(null);
        Alert.alert(
          'Deposit Verified',
          'Your security deposit ledger has been updated by the server.',
        );
        void refetch();
      } catch (err) {
        Alert.alert(
          'Verification Pending',
          extractApiErrorMessage(
            err,
            'Gateway confirmation has not settled yet. Retry verification after completing payment.',
          ),
        );
      }
    },
    [checkoutSession, refetch, verifyPayment],
  );

  const providerWidth = getResponsiveTileWidth(
    layout.width,
    layout.horizontalPadding + spacing.lg,
    spacing.sm,
    layout.isTablet ? 3 : 2,
    layout.contentMaxWidth - spacing.lg * 2,
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Step 5 · Security Deposit"
        subtitle="Refundable liability ledger · Dynamic per vehicle"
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
          {isLoading && !deposit ? (
            <LoadingCardSkeleton count={3} />
          ) : !deposit ? (
            <SectionCard>
              <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
                Complete Step 2 (Vehicle Selection) first so the required refundable deposit tier can be calculated by the server.
              </Text>
            </SectionCard>
          ) : (
            <>
              <SectionCard elevated style={{ marginBottom: spacing.md }}>
                <View style={[styles.statusHeader, { gap: spacing.md }]}>
                  <View style={[styles.shieldIcon, { backgroundColor: colors.brandSky }]}>
                    <Shield size={22} color={colors.brandRoyal} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.h3, { color: colors.textPrimary }]}>
                      Security Deposit Account
                    </Text>
                    <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                      Held in refundable liability ledger · Zero revenue deductions
                    </Text>
                  </View>
                  <StatusPill label={deposit.status} />
                </View>

                <View
                  style={[
                    styles.kpiGrid,
                    {
                      gap: spacing.sm,
                      marginTop: spacing.lg,
                      backgroundColor: colors.background,
                      borderRadius: radius.md,
                      padding: spacing.md,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View style={styles.kpiItem}>
                    <Text style={[typography.micro, { color: colors.textMuted }]}>Required</Text>
                    <Text
                      style={[
                        typography.h3,
                        tabularNums,
                        { color: colors.textPrimary, marginTop: 4 },
                      ]}
                    >
                      {formatCurrency(deposit.requiredAmount)}
                    </Text>
                  </View>
                  <View style={styles.kpiItem}>
                    <Text style={[typography.micro, { color: colors.textMuted }]}>Paid</Text>
                    <Text
                      style={[
                        typography.h3,
                        tabularNums,
                        { color: colors.dutyOnline, marginTop: 4 },
                      ]}
                    >
                      {formatCurrency(deposit.paidAmount)}
                    </Text>
                  </View>
                  <View style={styles.kpiItem}>
                    <Text style={[typography.micro, { color: colors.textMuted }]}>Pending</Text>
                    <Text
                      style={[
                        typography.h3,
                        tabularNums,
                        { color: colors.accentOrange, marginTop: 4 },
                      ]}
                    >
                      {formatCurrency(deposit.pendingAmount)}
                    </Text>
                  </View>
                </View>

                {deposit.dueDate ? (
                  <Text style={[typography.caption, { color: colors.textMuted, marginTop: spacing.md }]}>
                    Due date: {formatShortDate(deposit.dueDate)}
                  </Text>
                ) : null}
              </SectionCard>

              {deposit.status === 'NOT_REQUIRED' || deposit.pendingAmount <= 0 ? (
                <SectionCard tone="success">
                  <View style={[styles.clearedRow, { gap: spacing.md }]}>
                    <CheckCircle2 size={22} color={colors.dutyOnline} />
                    <Text style={[typography.body, { color: colors.success, flex: 1 }]}>
                      {deposit.status === 'NOT_REQUIRED'
                        ? 'Security deposit is currently waived for your vehicle tier.'
                        : 'Required refundable security deposit is fully paid.'}
                    </Text>
                  </View>
                </SectionCard>
              ) : (
                <SectionCard>
                  {deposit.bannerAlert ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        gap: spacing.sm,
                        backgroundColor: colors.warningSoft,
                        padding: spacing.md,
                        borderRadius: radius.md,
                        marginBottom: spacing.md,
                      }}
                    >
                      <AlertCircle size={18} color={colors.warning} />
                      <Text style={[typography.caption, { color: colors.warning, flex: 1 }]}>
                        {deposit.bannerAlert}
                      </Text>
                    </View>
                  ) : null}

                  <Text
                    style={[
                      typography.body,
                      { fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.md },
                    ]}
                  >
                    Select Payment Method
                  </Text>
                  <View style={[styles.providersGrid, { gap: spacing.sm }]}>
                    {PAYMENT_PROVIDERS.map((p) => {
                      const active = selectedProvider === p.id;
                      return (
                        <Pressable
                          key={p.id}
                          onPress={() => setSelectedProvider(p.id)}
                          style={[
                            styles.providerChip,
                            {
                              width: providerWidth,
                              paddingVertical: spacing.md,
                              borderRadius: radius.md,
                              borderColor: active ? colors.brandNavy : colors.borderStrong,
                              backgroundColor: active ? colors.brandNavy : colors.background,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              typography.caption,
                              {
                                fontWeight: '700',
                                color: active ? colors.white : colors.textPrimary,
                              },
                            ]}
                          >
                            {p.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <PrimaryButton
                    title={`Pay ${formatCurrency(deposit.pendingAmount)} Securely`}
                    variant="success"
                    onPress={handleStartPayment}
                    loading={initiating}
                    style={{ marginTop: spacing.lg }}
                  />
                </SectionCard>
              )}

              <PrimaryButton
                title="Continue to Policies & Agreement"
                variant="primary"
                onPress={() => router.push('/onboarding/agreement')}
                style={{ marginTop: spacing.xl }}
              />
            </>
          )}
        </View>
      </ScrollView>

      <Modal
        visible={Boolean(checkoutSession)}
        animationType="slide"
        onRequestClose={() => setCheckoutSession(null)}
      >
        <View style={{ flex: 1, backgroundColor: colors.surface }}>
          <ScreenHeader
            title={`Pay · ${checkoutSession?.provider || ''}`}
            subtitle={`Ref: ${checkoutSession?.paymentRef || ''}`}
            onBack={() => setCheckoutSession(null)}
          />
          {checkoutSession?.redirectUrl ? (
            <WebView
              source={{ uri: checkoutSession.redirectUrl }}
              onNavigationStateChange={(navState) => {
                if (
                  navState.url.includes('success') ||
                  navState.url.includes('callback') ||
                  navState.url.includes('verify')
                ) {
                  void handleVerifyGateway({ callbackUrl: navState.url });
                }
              }}
              style={{ flex: 1 }}
            />
          ) : (
            <View style={{ flex: 1, padding: spacing.xl, justifyContent: 'center' }}>
              <Text style={[typography.h2, { color: colors.textPrimary }]}>
                Gateway Reference: {checkoutSession?.paymentRef}
              </Text>
              <Text style={[typography.bodyRegular, { color: colors.textSecondary, marginTop: spacing.md }]}>
                Complete the payment through {checkoutSession?.provider} ({formatCurrency(checkoutSession?.amount)}) and confirm verification below.
              </Text>
              <PrimaryButton
                title="Check & Verify Payment with Server"
                variant="success"
                onPress={() => void handleVerifyGateway()}
                loading={verifying}
                style={{ marginTop: spacing.xl }}
              />
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  statusHeader: { flexDirection: 'row', alignItems: 'center' },
  shieldIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  kpiGrid: { flexDirection: 'row', borderWidth: 1 },
  kpiItem: { flex: 1, alignItems: 'center' },
  clearedRow: { flexDirection: 'row', alignItems: 'center' },
  providersGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  providerChip: { borderWidth: 1, alignItems: 'center' },
});
