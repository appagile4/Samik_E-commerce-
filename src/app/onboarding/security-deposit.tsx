import { useRouter } from 'expo-router';
import { AlertCircle, CheckCircle2, Shield } from 'lucide-react-native';
import React, { useState } from 'react';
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
import {
  useGetSecurityDepositQuery,
  useInitiateDepositPaymentMutation,
  useVerifyDepositPaymentMutation,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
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
  const { data: deposit, isLoading, refetch, isFetching } = useGetSecurityDepositQuery();
  const [initiatePayment, { isLoading: initiating }] =
    useInitiateDepositPaymentMutation();
  const [verifyPayment, { isLoading: verifying }] =
    useVerifyDepositPaymentMutation();

  const [selectedProvider, setSelectedProvider] = useState<string>('ESEWA');
  const [checkoutSession, setCheckoutSession] = useState<InitiateDepositResponse | null>(null);

  const handleStartPayment = async () => {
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
  };

  const handleVerifyGateway = async (extraPayload?: Record<string, unknown>) => {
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
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Step 5 · Security Deposit"
        subtitle="Refundable liability ledger · Dynamic per vehicle"
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
        }
      >
        {isLoading ? (
          <LoadingCardSkeleton count={3} />
        ) : !deposit ? (
          <SectionCard>
            <Text style={styles.emptyText}>
              Complete Step 2 (Vehicle Selection) first so the required refundable deposit tier can be calculated by the server.
            </Text>
          </SectionCard>
        ) : (
          <>
            <SectionCard elevated style={{ marginBottom: SPACING.md }}>
              <View style={styles.statusHeader}>
                <View style={styles.shieldIcon}>
                  <Shield size={22} color={SHOPIXO_COLORS.brandRoyal} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Security Deposit Account</Text>
                  <Text style={styles.cardSub}>
                    Held in refundable liability ledger · Zero revenue deductions
                  </Text>
                </View>
                <StatusPill label={deposit.status} />
              </View>

              <View style={styles.kpiGrid}>
                <View style={styles.kpiItem}>
                  <Text style={styles.kpiLabel}>Required</Text>
                  <Text style={styles.kpiValue}>
                    {formatCurrency(deposit.requiredAmount)}
                  </Text>
                </View>
                <View style={styles.kpiItem}>
                  <Text style={styles.kpiLabel}>Paid</Text>
                  <Text style={[styles.kpiValue, { color: SHOPIXO_COLORS.dutyOnline }]}>
                    {formatCurrency(deposit.paidAmount)}
                  </Text>
                </View>
                <View style={styles.kpiItem}>
                  <Text style={styles.kpiLabel}>Pending</Text>
                  <Text style={[styles.kpiValue, { color: SHOPIXO_COLORS.accentOrange }]}>
                    {formatCurrency(deposit.pendingAmount)}
                  </Text>
                </View>
              </View>

              {deposit.dueDate ? (
                <Text style={styles.dueNote}>
                  Due date: {formatShortDate(deposit.dueDate)}
                </Text>
              ) : null}
            </SectionCard>

            {deposit.status === 'NOT_REQUIRED' || deposit.pendingAmount <= 0 ? (
              <SectionCard style={styles.clearedBox}>
                <View style={styles.clearedRow}>
                  <CheckCircle2 size={22} color={SHOPIXO_COLORS.dutyOnline} />
                  <Text style={styles.clearedText}>
                    {deposit.status === 'NOT_REQUIRED'
                      ? 'Security deposit is currently waived for your vehicle tier.'
                      : 'Required refundable security deposit is fully paid.'}
                  </Text>
                </View>
              </SectionCard>
            ) : (
              <SectionCard>
                {deposit.bannerAlert ? (
                  <View style={styles.alertBox}>
                    <AlertCircle size={18} color={SHOPIXO_COLORS.warning} />
                    <Text style={styles.alertText}>{deposit.bannerAlert}</Text>
                  </View>
                ) : null}

                <Text style={styles.sectionHeading}>Select Payment Method</Text>
                <View style={styles.providersGrid}>
                  {PAYMENT_PROVIDERS.map((p) => {
                    const active = selectedProvider === p.id;
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => setSelectedProvider(p.id)}
                        style={[styles.providerChip, active && styles.providerChipActive]}
                      >
                        <Text
                          style={[
                            styles.providerText,
                            active && { color: SHOPIXO_COLORS.white },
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
                  style={{ marginTop: SPACING.lg }}
                />
              </SectionCard>
            )}

            <PrimaryButton
              title="Continue to Policies & Agreement"
              variant="primary"
              onPress={() => router.push('/onboarding/agreement')}
              style={{ marginTop: SPACING.xl }}
            />
          </>
        )}
      </ScrollView>

      <Modal
        visible={Boolean(checkoutSession)}
        animationType="slide"
        onRequestClose={() => setCheckoutSession(null)}
      >
        <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.surface }}>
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
            <View style={styles.fallbackCheckout}>
              <Text style={styles.fallbackTitle}>
                Gateway Reference: {checkoutSession?.paymentRef}
              </Text>
              <Text style={styles.fallbackBody}>
                Complete the payment through {checkoutSession?.provider} ({formatCurrency(checkoutSession?.amount)}) and confirm verification with the backend gateway webhook/API below.
              </Text>
              <PrimaryButton
                title="Check & Verify Payment with Server"
                variant="success"
                onPress={() => void handleVerifyGateway()}
                loading={verifying}
                style={{ marginTop: SPACING.xl }}
              />
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  emptyText: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary },
  statusHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  shieldIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  cardSub: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary, marginTop: 2 },
  kpiGrid: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.lg,
    backgroundColor: SHOPIXO_COLORS.background,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  kpiItem: { flex: 1, alignItems: 'center' },
  kpiLabel: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted },
  kpiValue: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary, marginTop: 4 },
  dueNote: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textMuted, marginTop: SPACING.md },
  clearedBox: {
    backgroundColor: SHOPIXO_COLORS.successSoft,
    borderColor: '#BBF7D0',
  },
  clearedRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  clearedText: { ...TYPOGRAPHY.body, color: SHOPIXO_COLORS.success, flex: 1 },
  alertBox: {
    flexDirection: 'row',
    gap: SPACING.sm,
    backgroundColor: SHOPIXO_COLORS.warningSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  alertText: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.warning, flex: 1 },
  sectionHeading: {
    ...TYPOGRAPHY.body,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginBottom: SPACING.md,
  },
  providersGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  providerChip: {
    width: '48.5%',
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    alignItems: 'center',
  },
  providerChipActive: {
    backgroundColor: SHOPIXO_COLORS.brandNavy,
    borderColor: SHOPIXO_COLORS.brandNavy,
  },
  providerText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
  },
  fallbackCheckout: {
    flex: 1,
    padding: SPACING.xl,
    justifyContent: 'center',
  },
  fallbackTitle: { ...TYPOGRAPHY.h2, color: SHOPIXO_COLORS.textPrimary },
  fallbackBody: {
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: SPACING.md,
  },
});
