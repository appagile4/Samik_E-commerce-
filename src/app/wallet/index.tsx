import { useRouter } from 'expo-router';
import {
  ArrowUpRight,
  Banknote,
  ChevronRight,
  History,
  ReceiptText,
  Shield,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import {
  useGetWalletQuery,
  useWithdrawWalletMutation,
} from '@/store/deliveryApi';
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage, formatCurrency } from '@/utils/formatters';

const WALLET_NAV_LINKS = [
  { label: 'Wallet Transactions', route: '/wallet/transactions', icon: History },
  { label: 'Payout & Withdrawal Status', route: '/wallet/payouts', icon: ReceiptText },
  { label: 'COD Cash Reconciliation', route: '/wallet/cod-settlement', icon: Banknote },
  { label: 'Security Deposit Ledger', route: '/wallet/security-deposit', icon: Shield },
] as const;

export default function WalletScreen() {
  const router = useRouter();
  const { colors, radius, spacing, typography, tabularNums, layout } = useAppTheme();
  const { data: wallet, isLoading, refetch } = useGetWalletQuery();
  const [withdrawWallet, { isLoading: withdrawing }] = useWithdrawWalletMutation();

  const { refreshing, onRefresh } = useManualRefresh(refetch);
  const [amountInput, setAmountInput] = useState('');

  const handleWithdraw = useCallback(async () => {
    const amount = Number(amountInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid withdrawal amount.');
      return;
    }
    if (wallet && amount > wallet.balance) {
      Alert.alert(
        'Insufficient Balance',
        `Available balance is ${formatCurrency(wallet.balance, wallet.currency)}.`,
      );
      return;
    }

    try {
      await withdrawWallet({
        amount,
        idempotencyKey: `wd_${Date.now()}`,
      }).unwrap();
      setAmountInput('');
      Alert.alert(
        'Withdrawal Requested',
        'Your payout request has been queued for bank transfer.',
      );
      void refetch();
    } catch (err) {
      Alert.alert('Withdrawal Blocked', extractApiErrorMessage(err));
    }
  }, [amountInput, refetch, wallet, withdrawWallet]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader title="Partner Wallet" subtitle="Balance & bank withdrawals" />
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
        keyboardShouldPersistTaps="handled"
      >
        <View style={layout.contentContainerStyle}>
          {isLoading && !wallet ? (
            <LoadingCardSkeleton count={3} />
          ) : (
            <>
              <SectionCard
                elevated
                style={{ backgroundColor: colors.brandNavy, borderColor: 'transparent' }}
              >
                <Text style={[typography.caption, { color: 'rgba(255,255,255,0.82)' }]}>
                  Available to Withdraw
                </Text>
                <Text
                  style={[
                    typography.hero,
                    tabularNums,
                    { color: colors.white, marginTop: 4 },
                  ]}
                >
                  {formatCurrency(wallet?.balance, wallet?.currency)}
                </Text>
                <View style={[styles.subRow, { marginTop: spacing.md, paddingTop: spacing.sm }]}>
                  <Text
                    style={[
                      typography.caption,
                      tabularNums,
                      { color: 'rgba(255,255,255,0.9)' },
                    ]}
                  >
                    Pending: {formatCurrency(wallet?.pendingBalance, wallet?.currency)}
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      tabularNums,
                      { color: 'rgba(255,255,255,0.9)' },
                    ]}
                  >
                    Withdrawn: {formatCurrency(wallet?.totalWithdrawn, wallet?.currency)}
                  </Text>
                </View>
              </SectionCard>

              <SectionCard style={{ marginTop: spacing.md }}>
                <Text style={[typography.h3, { color: colors.textPrimary }]}>
                  Request Bank Payout
                </Text>
                <Text style={[typography.caption, tabularNums, { color: colors.textMuted, marginTop: 2 }]}>
                  Minimum withdrawal: {formatCurrency(wallet?.minimumWithdrawalAmount ?? 100)}
                </Text>

                <TextInput
                  value={amountInput}
                  onChangeText={setAmountInput}
                  placeholder="Enter amount (Rs)"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  style={[
                    styles.input,
                    typography.h3,
                    tabularNums,
                    {
                      marginTop: spacing.md,
                      borderRadius: radius.md,
                      borderColor: colors.borderStrong,
                      backgroundColor: colors.background,
                      paddingHorizontal: spacing.md,
                      color: colors.textPrimary,
                    },
                  ]}
                />

                <PrimaryButton
                  title="Withdraw to Verified Bank"
                  variant="success"
                  icon={<ArrowUpRight size={17} color={colors.white} />}
                  loading={withdrawing}
                  onPress={handleWithdraw}
                  style={{ marginTop: spacing.md }}
                />
              </SectionCard>

              <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
                {WALLET_NAV_LINKS.map((nav) => {
                  const IconComp = nav.icon;
                  return (
                    <Pressable
                      key={nav.route}
                      onPress={() => router.push(nav.route as never)}
                      style={[
                        styles.navCard,
                        {
                          gap: spacing.md,
                          backgroundColor: colors.surface,
                          padding: spacing.md,
                          borderRadius: radius.lg,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <IconComp size={19} color={colors.brandRoyal} />
                      <Text
                        style={[
                          typography.body,
                          { fontWeight: '700', color: colors.textPrimary, flex: 1 },
                        ]}
                      >
                        {nav.label}
                      </Text>
                      <ChevronRight size={18} color={colors.textMuted} />
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  subRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  input: {
    height: 48,
    borderWidth: 1,
  },
  navCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
});
