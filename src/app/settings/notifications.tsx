import { Lock } from 'lucide-react-native';
import React, { useCallback } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import {
  useGetNotificationPreferencesQuery,
  useUpdateNotificationPreferencesMutation,
} from '@/store/deliveryApi';
import { setSoundAlertsEnabled } from '@/store/slices/dutySlice';
import type { RootState } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';
import type { NotificationPreferenceView } from '@/types/delivery';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function NotificationPreferencesScreen() {
  const dispatch = useDispatch();
  const { colors, spacing, typography, layout } = useAppTheme();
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

  const toggleCategory = useCallback(
    async (categoryKey: string, nextValue: boolean) => {
      try {
        await updatePrefs({ categoryPreferences: { [categoryKey]: nextValue } }).unwrap();
      } catch (err) {
        Alert.alert('Save Error', extractApiErrorMessage(err));
      }
    },
    [updatePrefs],
  );

  const toggleChannel = useCallback(
    async (channelKey: string, nextValue: boolean) => {
      try {
        await updatePrefs({ channelPreferences: { [channelKey]: nextValue } }).unwrap();
      } catch (err) {
        Alert.alert('Save Error', extractApiErrorMessage(err));
      }
    },
    [updatePrefs],
  );

  const toggleMarketing = useCallback(
    async (field: 'emailPromotions' | 'smsPromotions', nextValue: boolean) => {
      try {
        await updatePrefs({ marketingConsent: { [field]: nextValue } }).unwrap();
      } catch (err) {
        Alert.alert('Save Error', extractApiErrorMessage(err));
      }
    },
    [updatePrefs],
  );

  const switchTrack = { true: colors.dutyOnline, false: colors.borderStrong };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Notification Settings"
        subtitle="Dispatch ringtone, push channels & categories"
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
      >
        <View style={layout.contentContainerStyle}>
          <SectionCard style={{ gap: spacing.md, marginBottom: spacing.md }}>
            <View style={[styles.row, { gap: spacing.md }]}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                  Order Offer Haptics &amp; Sound
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Urgent local vibration &amp; sound on new offers
                </Text>
              </View>
              <Switch
                value={soundEnabled}
                trackColor={switchTrack}
                onValueChange={(val) => {
                  dispatch(setSoundAlertsEnabled(val));
                }}
              />
            </View>

            <View style={[styles.row, { gap: spacing.md }]}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                  Expo Push Notifications
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Lock-screen &amp; background OS push alerts
                </Text>
              </View>
              <Switch
                disabled={saving}
                value={pushEnabled}
                trackColor={switchTrack}
                onValueChange={(val) => void toggleChannel('PUSH', val)}
              />
            </View>
          </SectionCard>

          <SectionCard style={{ gap: spacing.md }}>
            <View style={[styles.row, { gap: spacing.md }]}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                  Delivery Assignments &amp; Updates
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  New offers, packing readiness &amp; handover confirmation
                </Text>
              </View>
              <Switch
                disabled={saving}
                value={orderUpdatesEnabled}
                trackColor={switchTrack}
                onValueChange={(val) => void toggleCategory('ORDER_UPDATE', val)}
              />
            </View>

            <View style={[styles.row, { gap: spacing.md }]}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                  Earnings, Payouts &amp; Security Deposit
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Credits, payouts, incentives &amp; COD notices
                </Text>
              </View>
              <Switch
                disabled={saving}
                value={paymentUpdatesEnabled}
                trackColor={switchTrack}
                onValueChange={(val) => void toggleCategory('PAYMENT_UPDATE', val)}
              />
            </View>

            <View style={[styles.row, { gap: spacing.md }]}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                  Delivery Support Messages
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Support ticket assignments &amp; replies
                </Text>
              </View>
              <Switch
                disabled={saving}
                value={supportUpdatesEnabled}
                trackColor={switchTrack}
                onValueChange={(val) => void toggleCategory('SUPPORT_UPDATE', val)}
              />
            </View>

            <View style={[styles.row, { gap: spacing.md }]}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                  Bonus &amp; Promotional Campaigns
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Optional weekend boost announcements
                </Text>
              </View>
              <Switch
                disabled={saving}
                value={promotionalEnabled}
                trackColor={switchTrack}
                onValueChange={(val) => void toggleCategory('PROMOTIONAL_OFFER', val)}
              />
            </View>

            <View style={[styles.row, { gap: spacing.md }]}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                  Email Boosts Opt-In
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Receive optional incentive announcements via email
                </Text>
              </View>
              <Switch
                disabled={saving}
                value={emailPromos}
                trackColor={switchTrack}
                onValueChange={(val) => void toggleMarketing('emailPromotions', val)}
              />
            </View>

            <View style={[styles.row, { gap: spacing.md }]}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                  SMS Urgent / Marketing Consent
                </Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Receive optional campaign alerts by SMS
                </Text>
              </View>
              <Switch
                disabled={saving}
                value={smsPromos}
                trackColor={switchTrack}
                onValueChange={(val) => void toggleMarketing('smsPromotions', val)}
              />
            </View>

            <View style={[styles.row, { gap: spacing.md }]}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
                    Account &amp; Security Alerts
                  </Text>
                  <Lock size={13} color={colors.textMuted} />
                </View>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>
                  Mandatory operational, KYC &amp; security notices
                </Text>
              </View>
              <Switch value disabled trackColor={switchTrack} />
            </View>
          </SectionCard>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
