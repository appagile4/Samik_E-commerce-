import { Globe, Moon, Palette, Sun, Trash2 } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { useToast } from '@/components/common/ToastHost';
import { APP_CONFIG } from '@/constants/env';
import { selectAccessToken, selectIsAuthenticated } from '@/features/auth/authSelectors';
import { useUpdateMyProfileMutation } from '@/features/customer/customerApi';
import {
  setLanguagePreference,
  setPushNotificationsEnabled,
  setThemePreference,
} from '@/features/customer/customerSlice';
import { useSendTestNotificationMutation } from '@/features/notifications/notificationApi';
import { clearRecentlyViewed } from '@/features/products/recentlyViewedSlice';
import { clearRecentSearches } from '@/features/search/searchSlice';
import {
  getRegisteredPushSummary,
  registerForPushNotificationsAsync,
  requestLocalNotificationPermission,
} from '@/services/notifications/realtimeSocket';
import { ThemePreference, useThemeTokens } from '@/theme/ThemeProvider';

export default function AppSettingsScreen() {
  const { colors, radii } = useThemeTokens();
  const dispatch = useAppDispatch();
  const { showToast } = useToast();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const accessToken = useAppSelector(selectAccessToken);
  const { themePreference, pushNotificationsEnabled, language } = useAppSelector(
    (s) => s.customer,
  );
  const [updateProfile] = useUpdateMyProfileMutation();
  const [sendTestNotification, { isLoading: testingPush }] = useSendTestNotificationMutation();

  const handleToggleNotifications = async (next: boolean) => {
    if (next) {
      if (accessToken) {
        const res = await registerForPushNotificationsAsync(accessToken);
        showToast(
          res.registeredCount > 0
            ? `Push notifications enabled (${res.channels.join(' + ')}).`
            : res.reason || 'In-app notification alerts enabled.',
          res.granted ? 'success' : 'info',
        );
      } else {
        await requestLocalNotificationPermission();
        showToast('In-app notification alerts enabled.', 'info');
      }
    } else {
      showToast('Foreground push banners paused.', 'info');
    }
    dispatch(setPushNotificationsEnabled(next));
  };

  const handleTestPush = async () => {
    if (!isAuthenticated || !accessToken) {
      showToast('Sign in first to test live notifications.', 'info');
      return;
    }
    try {
      await registerForPushNotificationsAsync(accessToken);
      await sendTestNotification({
        title: 'Samik_App Test Notification',
        body: 'FCM, APNs, Expo Push & Socket.IO delivery check from Settings.',
      }).unwrap();
      const summary = getRegisteredPushSummary();
      showToast(
        summary.channels.length > 0
          ? `Sent via ${summary.channels.join(' & ')} + Socket.IO`
          : 'Sent via Socket.IO & Notification Inbox!',
        'success',
      );
    } catch {
      showToast('Unable to trigger test notification.', 'error');
    }
  };

  const handleLanguage = async (lang: 'en' | 'ne') => {
    dispatch(setLanguagePreference(lang));
    if (isAuthenticated) {
      await updateProfile({ preferredLanguage: lang }).catch(() => undefined);
    }
    showToast(`Preferred language set to ${lang === 'en' ? 'English' : 'Nepali (नेपाली)'}`, 'success');
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader title="App Settings" subtitle="Appearance, alerts & local preferences" />

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Appearance */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
          <View style={styles.inline}>
            <Palette size={17} color={colors.primary} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>Appearance Theme</Text>
          </View>
          <View style={styles.rowGap}>
            {(
              [
                { key: 'light', label: 'Light', Icon: Sun },
                { key: 'dark', label: 'Dark', Icon: Moon },
                { key: 'system', label: 'System', Icon: Globe },
              ] as { key: ThemePreference; label: string; Icon: typeof Sun }[]
            ).map(({ key, label, Icon }) => {
              const active = themePreference === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => dispatch(setThemePreference(key))}
                  style={[
                    styles.choiceBtn,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
                      borderColor: active ? colors.primary : colors.border,
                      borderRadius: radii.md,
                    },
                  ]}
                >
                  <Icon size={16} color={active ? colors.primary : colors.textSecondary} />
                  <Text
                    style={{
                      color: active ? colors.primary : colors.text,
                      fontSize: 12.5,
                      fontWeight: '700',
                    }}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Notifications & Language */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>
                Order &amp; Offer Notification Alerts
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                Uses FCM / APNs / Expo Push + live Socket.IO alerts
              </Text>
            </View>
            <Switch
              value={pushNotificationsEnabled}
              onValueChange={(val) => void handleToggleNotifications(val)}
              trackColor={{ true: colors.primary }}
            />
          </View>

          {isAuthenticated ? (
            <View style={{ marginTop: 10 }}>
              <ShopixoButton
                title="Send Test Push Notification"
                variant="outline"
                size="sm"
                loading={testingPush}
                onPress={() => void handleTestPush()}
              />
            </View>
          ) : null}

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>
            Preferred Account Language
          </Text>
          <View style={styles.rowGap}>
            <Pressable
              onPress={() => void handleLanguage('en')}
              style={[
                styles.choiceBtn,
                {
                  backgroundColor: language === 'en' ? colors.primarySoft : colors.surfaceMuted,
                  borderColor: language === 'en' ? colors.primary : colors.border,
                  borderRadius: radii.md,
                },
              ]}
            >
              <Text style={{ color: language === 'en' ? colors.primary : colors.text, fontWeight: '700' }}>
                English
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void handleLanguage('ne')}
              style={[
                styles.choiceBtn,
                {
                  backgroundColor: language === 'ne' ? colors.primarySoft : colors.surfaceMuted,
                  borderColor: language === 'ne' ? colors.primary : colors.border,
                  borderRadius: radii.md,
                },
              ]}
            >
              <Text style={{ color: language === 'ne' ? colors.primary : colors.text, fontWeight: '700' }}>
                नेपाली (Nepali)
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Privacy / Cache Utilities */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Local History &amp; Privacy</Text>
          <ShopixoButton
            title="Clear Search History"
            variant="outline"
            icon={<Trash2 size={15} color={colors.text} />}
            onPress={() => {
              dispatch(clearRecentSearches());
              showToast('Search history cleared.', 'info');
            }}
          />
          <ShopixoButton
            title="Clear Recently Viewed Products"
            variant="outline"
            icon={<Trash2 size={15} color={colors.text} />}
            onPress={() => {
              dispatch(clearRecentlyViewed());
              showToast('Recently viewed list cleared.', 'info');
            }}
          />
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Environment Endpoint</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            API Gateway: {APP_CONFIG.apiUrl}
            {'\n'}Realtime Socket: {APP_CONFIG.socketUrl}
            {APP_CONFIG.socketNamespace}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 32 },
  card: { borderWidth: 1, padding: 16, gap: 12 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  choiceBtn: {
    flex: 1,
    borderWidth: 1,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  divider: { height: StyleSheet.hairlineWidth },
});
