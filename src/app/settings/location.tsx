import { MapPin } from 'lucide-react-native';
import React, { useState } from 'react';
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
import { SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDateTime } from '@/utils/formatters';

export default function LocationSettingsScreen() {
  const duty = useSelector((s: RootState) => s.duty);
  const { data: profile } = useGetProfileQuery();
  const [checking, setChecking] = useState(false);

  const handleCheckGps = async () => {
    setChecking(true);
    try {
      await ensureForegroundLocationPermission();
      await captureCurrentCoordinates();
    } finally {
      setChecking(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader title="Location & GPS" subtitle="Duty geofencing & navigation" dark />
      <ScrollView contentContainerStyle={styles.scroll}>
        <SectionCard style={{ gap: SPACING.md }}>
          <View style={styles.row}>
            <MapPin size={20} color={SHOPIXO_COLORS.brandRoyal} />
            <Text style={styles.title}>Foreground Location Access</Text>
            <StatusPill label={duty.locationPermission.toUpperCase()} />
          </View>

          <Text style={styles.info}>
            Assigned Delivery Zone:{' '}
            {profile?.partner?.assignedZoneName || 'Assigned upon Admin verification'}
          </Text>

          {duty.currentLocation ? (
            <Text style={styles.coords}>
              Latest GPS: {duty.currentLocation.lat.toFixed(5)},{' '}
              {duty.currentLocation.lng.toFixed(5)} · Updated{' '}
              {formatDateTime(duty.currentLocation.updatedAt)}
            </Text>
          ) : (
            <Text style={styles.info}>No live GPS fix captured in current session yet.</Text>
          )}

          <Text style={styles.privacy}>
            Samik Rider only captures active GPS updates while you are ON DUTY or completing an order in progress.
          </Text>

          <PrimaryButton
            title="Test Permission & Refresh GPS"
            variant="secondary"
            loading={checking}
            onPress={() => void handleCheckGps()}
          />
        </SectionCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary, flex: 1 },
  info: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textSecondary },
  coords: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy },
  privacy: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textMuted },
});
