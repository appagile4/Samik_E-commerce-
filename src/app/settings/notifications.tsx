import React from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Lock } from 'lucide-react-native';
import { useDispatch, useSelector } from 'react-redux';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import {
  useGetNotificationPreferencesQuery,
  useUpdateNotificationPreferencesMutation,
} from '@/store/deliveryApi';
import { setSoundAlertsEnabled } from '@/store/slices/dutySlice';
import type { RootState } from '@/store/store';
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import type { NotificationPreferenceView } from '@/types/delivery';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function NotificationPreferencesScreen() {
  const dispatch = useDispatch();
  const soundEnabled = useSelector((s: RootState) => s.duty.soundAlertsEnabled);
  const { data: rawPrefs } = useGetNotificationPreferencesQuery();
  const prefs = rawPrefs as NotificationPreferenceView | undefined;
  const [updatePrefs, { isLoading: saving }] = useUpdateNotificationPreferencesMutation();

  const pushEnabled =
    prefs?.channelPreferences?.PUSH !== false && prefs?.pushEnabled !== false;
  const orderUpdatesEnabled =
    prefs?.categoryPreferences?.ORDER_UPDATE !== false && prefs?.orderUpdates !== false;
  const paymentUpdatesEnabled =
    prefs?.categoryPreferences?.PAYMENT_UPDATE !== false && prefs?.paymentUpdates !== false;
  const supportUpdatesEnabled =
    prefs?.categoryPreferences?.SUPPORT_UPDATE !== false && prefs?.supportUpdates !== false;
  const promotionalEnabled = Boolean(
    prefs?.categoryPreferences?.PROMOTIONAL_OFFER ?? prefs?.promotionalEnabled,
  );
  const emailPromos = Boolean(prefs?.marketingConsent?.emailPromotions);
  const smsPromos = Boolean(prefs?.marketingConsent?.smsPromotions);

  const toggleCategory = async (categoryKey: string, nextValue: boolean) => {
    try {
      await updatePrefs({ categoryPreferences: { [categoryKey]: nextValue } }).unwrap();
    } catch (err) {
      Alert.alert('Save Error', extractApiErrorMessage(err));
    }
  };

  const toggleChannel = async (channelKey: string, nextValue: boolean) => {
    try {
      await updatePrefs({ channelPreferences: { [channelKey]: nextValue } }).unwrap();
    } catch (err) {
      Alert.alert('Save Error', extractApiErrorMessage(err));
    }
  };

  const toggleMarketing = async (field: 'emailPromotions' | 'smsPromotions', nextValue: boolean) => {
    try {
      await updatePrefs({ marketingConsent: { [field]: nextValue } }).unwrap();
    } catch (err) {
      Alert.alert('Save Error', extractApiErrorMessage(err));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="Notification Settings"
        subtitle="Dispatch ringtone, push channels & categories"
        dark
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <SectionCard style={{ gap: SPACING.md, marginBottom: SPACING.md }}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Order Offer Haptics & Sound</Text>
              <Text style={styles.sub}>Urgent local vibration & sound on new offers</Text>
            </View>
            <Switch
              value={soundEnabled}
              onValueChange={(val) => {
                dispatch(setSoundAlertsEnabled(val));
              }}
            />
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Expo Push Notifications</Text>
              <Text style={styles.sub}>Lock-screen & background OS push alerts</Text>
            </View>
            <Switch
              disabled={saving}
              value={pushEnabled}
              onValueChange={(val) => void toggleChannel('PUSH', val)}
            />
          </View>
        </SectionCard>

        <SectionCard style={{ gap: SPACING.md }}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Delivery Assignments & Updates</Text>
              <Text style={styles.sub}>New offers, packing readiness & handover confirmation</Text>
            </View>
            <Switch
              disabled={saving}
              value={orderUpdatesEnabled}
              onValueChange={(val) => void toggleCategory('ORDER_UPDATE', val)}
            />
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Earnings, Payouts & Security Deposit</Text>
              <Text style={styles.sub}>Credits, payouts, incentives & COD notices</Text>
            </View>
            <Switch
              disabled={saving}
              value={paymentUpdatesEnabled}
              onValueChange={(val) => void toggleCategory('PAYMENT_UPDATE', val)}
            />
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Delivery Support Messages</Text>
              <Text style={styles.sub}>Support ticket assignments & replies</Text>
            </View>
            <Switch
              disabled={saving}
              value={supportUpdatesEnabled}
              onValueChange={(val) => void toggleCategory('SUPPORT_UPDATE', val)}
            />
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Bonus & Promotional Campaigns</Text>
              <Text style={styles.sub}>Optional weekend boost announcements</Text>
            </View>
            <Switch
              disabled={saving}
              value={promotionalEnabled}
              onValueChange={(val) => void toggleCategory('PROMOTIONAL_OFFER', val)}
            />
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Email Boosts Opt-In</Text>
              <Text style={styles.sub}>Receive optional incentive announcements via email</Text>
            </View>
            <Switch
              disabled={saving}
              value={emailPromos}
              onValueChange={(val) => void toggleMarketing('emailPromotions', val)}
            />
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>SMS Urgent / Marketing Consent</Text>
              <Text style={styles.sub}>Receive optional campaign alerts by SMS</Text>
            </View>
            <Switch
              disabled={saving}
              value={smsPromos}
              onValueChange={(val) => void toggleMarketing('smsPromotions', val)}
            />
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.label}>Account & Security Alerts</Text>
                <Lock size={13} color={SHOPIXO_COLORS.textMuted} />
              </View>
              <Text style={styles.sub}>Mandatory operational, KYC & security notices</Text>
            </View>
            <Switch value disabled />
          </View>
        </SectionCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  label: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  sub: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textSecondary, marginTop: 2 },
});
