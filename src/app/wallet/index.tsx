import { useRouter } from 'expo-router';
import {
  ArrowUpRight,
  Banknote,
  ChevronRight,
  History,
  ReceiptText,
  Shield,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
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
import {
  useGetWalletQuery,
  useWithdrawWalletMutation,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage, formatCurrency } from '@/utils/formatters';

export default function WalletScreen() {
  const router = useRouter();
  const { data: wallet, isLoading, isFetching, refetch } = useGetWalletQuery();
  const [withdrawWallet, { isLoading: withdrawing }] = useWithdrawWalletMutation();

  const [amountInput, setAmountInput] = useState('');

  const handleWithdraw = async () => {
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
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader title="Partner Wallet" subtitle="Balance & bank withdrawals" dark />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
        }
        keyboardShouldPersistTaps="handled"
      >
        {isLoading ? (
          <LoadingCardSkeleton count={3} />
        ) : (
          <>
            <SectionCard elevated style={styles.heroCard}>
              <Text style={styles.balLabel}>Available to Withdraw</Text>
              <Text style={styles.balVal}>
                {formatCurrency(wallet?.balance, wallet?.currency)}
              </Text>
              <View style={styles.subRow}>
                <Text style={styles.subText}>
                  Pending: {formatCurrency(wallet?.pendingBalance, wallet?.currency)}
                </Text>
                <Text style={styles.subText}>
                  Withdrawn: {formatCurrency(wallet?.totalWithdrawn, wallet?.currency)}
                </Text>
              </View>
            </SectionCard>

            <SectionCard style={{ marginTop: SPACING.md }}>
              <Text style={styles.sectionTitle}>Request Bank Payout</Text>
              <Text style={styles.hint}>
                Minimum withdrawal: {formatCurrency(wallet?.minimumWithdrawalAmount ?? 100)}
              </Text>

              <TextInput
                value={amountInput}
                onChangeText={setAmountInput}
                placeholder="Enter amount (Rs)"
                keyboardType="numeric"
                style={styles.input}
              />

              <PrimaryButton
                title="Withdraw to Verified Bank"
                variant="success"
                icon={<ArrowUpRight size={17} color={SHOPIXO_COLORS.white} />}
                loading={withdrawing}
                onPress={() => void handleWithdraw()}
                style={{ marginTop: SPACING.md }}
              />
            </SectionCard>

            <View style={{ gap: SPACING.sm, marginTop: SPACING.lg }}>
              {[
                { label: 'Wallet Transactions', route: '/wallet/transactions', icon: History },
                { label: 'Payout & Withdrawal Status', route: '/wallet/payouts', icon: ReceiptText },
                { label: 'COD Cash Reconciliation', route: '/wallet/cod-settlement', icon: Banknote },
                { label: 'Security Deposit Ledger', route: '/wallet/security-deposit', icon: Shield },
              ].map((nav) => {
                const IconComp = nav.icon;
                return (
                  <Pressable
                    key={nav.route}
                    onPress={() => router.push(nav.route as never)}
                    style={styles.navCard}
                  >
                    <IconComp size={19} color={SHOPIXO_COLORS.brandNavy} />
                    <Text style={styles.navLabel}>{nav.label}</Text>
                    <ChevronRight size={18} color={SHOPIXO_COLORS.textMuted} />
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  heroCard: { backgroundColor: SHOPIXO_COLORS.brandNavy, borderColor: 'transparent' },
  balLabel: { ...TYPOGRAPHY.caption, color: 'rgba(255,255,255,0.82)' },
  balVal: { ...TYPOGRAPHY.hero, color: SHOPIXO_COLORS.white, marginTop: 4 },
  subRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  subText: { ...TYPOGRAPHY.caption, color: 'rgba(255,255,255,0.9)' },
  sectionTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  hint: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textMuted, marginTop: 2 },
  input: {
    marginTop: SPACING.md,
    height: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.h3,
    color: SHOPIXO_COLORS.textPrimary,
  },
  navCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: SHOPIXO_COLORS.surface,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  navLabel: {
    ...TYPOGRAPHY.body,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    flex: 1,
  },
});
