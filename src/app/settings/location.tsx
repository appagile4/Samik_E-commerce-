import { MapPin } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSelector } from 'react-redux';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import {
  captureCurrentCoordinates,
  ensureForegroundLocationPermission,
} from '@/services/locationService';
import { useGetProfileQuery } from '@/store/deliveryApi';
import type { RootState } from '@/store/store';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatDateTime } from '@/utils/formatters';

export default function LocationSettingsScreen() {
  const { colors, spacing, typography, tabularNums, layout } = useAppTheme();
  const locationPermission = useSelector((s: RootState) => s.duty.locationPermission);
  const currentLocation = useSelector((s: RootState) => s.duty.currentLocation);
  const { data: profile } = useGetProfileQuery();
  const [checking, setChecking] = useState(false);

  const handleCheckGps = useCallback(async () => {
    setChecking(true);
    try {
      await ensureForegroundLocationPermission();
      await captureCurrentCoordinates();
    } finally {
      setChecking(false);
    }
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Location & GPS" subtitle="Duty geofencing & navigation" />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
      >
        <View style={layout.contentContainerStyle}>
          <SectionCard style={{ gap: spacing.md }}>
            <View style={[styles.row, { gap: spacing.sm }]}>
              <MapPin size={20} color={colors.brandRoyal} />
              <Text style={[typography.h3, { color: colors.textPrimary, flex: 1 }]}>
                Foreground Location Access
              </Text>
              <StatusPill label={locationPermission.toUpperCase()} />
            </View>

            <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
              Assigned Delivery Zone:{' '}
              {profile?.partner?.assignedZoneName || 'Assigned upon Admin verification'}
            </Text>

            {currentLocation ? (
              <Text
                style={[
                  typography.body,
                  tabularNums,
                  { fontWeight: '700', color: colors.brandRoyal },
                ]}
              >
                Latest GPS: {currentLocation.lat.toFixed(5)},{' '}
                {currentLocation.lng.toFixed(5)} · Updated{' '}
                {formatDateTime(currentLocation.updatedAt)}
              </Text>
            ) : (
              <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
                No live GPS fix captured in current session yet.
              </Text>
            )}

            <Text style={[typography.caption, { color: colors.textMuted }]}>
              Samik Delivery only captures active GPS updates while you are ON DUTY or completing an order in progress.
            </Text>

            <PrimaryButton
              title="Test Permission & Refresh GPS"
              variant="secondary"
              loading={checking}
              onPress={handleCheckGps}
            />
          </SectionCard>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
