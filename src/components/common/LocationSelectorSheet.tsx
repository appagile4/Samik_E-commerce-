import * as Location from 'expo-location';
import { router } from 'expo-router';
import { Check, LocateFixed, MapPin, Plus } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { useToast } from '@/components/common/ToastHost';
import { AnimatedBottomSheet } from '@/components/modals/AnimatedBottomSheet';
import { NEPAL_DELIVERY_HUBS } from '@/constants/nepal';
import { useGetAddressesQuery } from '@/features/addresses/addressApi';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import {
  setCustomPinCode,
  setSelectedAddressId,
  setSelectedHubId,
} from '@/features/customer/customerSlice';
import { useThemeTokens } from '@/theme/ThemeProvider';

interface LocationSelectorSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function LocationSelectorSheet({ visible, onClose }: LocationSelectorSheetProps) {
  const { colors, radii } = useThemeTokens();
  const dispatch = useAppDispatch();
  const { showToast } = useToast();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { selectedAddressId, selectedHubId, customPinCode } = useAppSelector((s) => s.customer);

  const { data: addresses = [] } = useGetAddressesQuery(undefined, { skip: !isAuthenticated });
  const [pinDraft, setPinDraft] = useState(customPinCode);
  const [hubSearch, setHubSearch] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);

  const filteredHubs = NEPAL_DELIVERY_HUBS.filter((hub) => {
    const q = hubSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      hub.label.toLowerCase().includes(q) ||
      hub.city.toLowerCase().includes(q) ||
      hub.pinCode.includes(q)
    );
  });

  const handleUseCurrentLocation = async () => {
    setGpsLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        showToast('Location permission denied. Select a hub or enter PIN manually.', 'info');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = pos.coords;

      // Match nearest Shopixo Nepal hub cleanly using squared coordinate delta
      let nearest = NEPAL_DELIVERY_HUBS[0];
      let minDist = Number.POSITIVE_INFINITY;
      for (const hub of NEPAL_DELIVERY_HUBS) {
        const d = (hub.lat - latitude) ** 2 + (hub.lng - longitude) ** 2;
        if (d < minDist) {
          minDist = d;
          nearest = hub;
        }
      }
      dispatch(setSelectedHubId(nearest.id));
      setPinDraft(nearest.pinCode);
      showToast(`Matched nearest delivery zone: ${nearest.city} (${nearest.pinCode})`, 'success');
      onClose();
    } catch {
      showToast('Unable to fetch GPS location. Pick a hub manually below.', 'error');
    } finally {
      setGpsLoading(false);
    }
  };

  return (
    <AnimatedBottomSheet
      visible={visible}
      onClose={onClose}
      title="Choose Delivery Location"
      subtitle="Shipping fee and COD availability depend on your delivery zone"
    >
      <View style={styles.actionsRow}>
        <ShopixoButton
          title="Use Current Location"
          variant="soft"
          size="sm"
          loading={gpsLoading}
          onPress={() => void handleUseCurrentLocation()}
          icon={<LocateFixed size={15} color={colors.primary} />}
          style={{ flex: 1 }}
        />
        {isAuthenticated ? (
          <ShopixoButton
            title="Add Address"
            variant="outline"
            size="sm"
            icon={<Plus size={15} color={colors.text} />}
            onPress={() => {
              onClose();
              router.push('/addresses/form');
            }}
          />
        ) : null}
      </View>

      {isAuthenticated && addresses.length > 0 ? (
        <View style={styles.block}>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            SAVED ADDRESSES
          </Text>
          {addresses.map((addr) => {
            const active = selectedAddressId === addr._id;
            return (
              <Pressable
                key={addr._id}
                onPress={() => {
                  dispatch(setSelectedAddressId(addr._id));
                  showToast(`Delivering to ${addr.municipality}`, 'success');
                  onClose();
                }}
                style={[
                  styles.optionCard,
                  {
                    backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: radii.md,
                  },
                ]}
              >
                <MapPin size={17} color={active ? colors.primary : colors.textSecondary} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.optionTitle, { color: colors.text }]}>
                    {addr.fullName} · {addr.label}
                  </Text>
                  <Text style={[styles.optionSub, { color: colors.textSecondary }]} numberOfLines={2}>
                    {addr.street}, Ward {addr.wardNumber}, {addr.municipality}, {addr.province}
                  </Text>
                </View>
                {active ? <Check size={17} color={colors.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <View style={styles.block}>
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          APPLY PIN CODE
        </Text>
        <View style={styles.pinRow}>
          <ShopixoInput
            value={pinDraft}
            onChangeText={setPinDraft}
            placeholder="e.g. 44600"
            keyboardType="number-pad"
            maxLength={6}
            containerStyle={{ flex: 1 }}
          />
          <ShopixoButton
            title="Apply"
            size="md"
            onPress={() => {
              const cleaned = pinDraft.trim();
              if (!cleaned) return;
              dispatch(setCustomPinCode(cleaned));
              const matchedHub = NEPAL_DELIVERY_HUBS.find((h) => h.pinCode === cleaned);
              if (matchedHub) {
                dispatch(setSelectedHubId(matchedHub.id));
              }
              showToast(`Delivery PIN updated to ${cleaned}`, 'success');
              onClose();
            }}
          />
        </View>
      </View>

      <View style={styles.block}>
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          NEPAL DELIVERY ZONES
        </Text>
        <ShopixoInput
          value={hubSearch}
          onChangeText={setHubSearch}
          placeholder="Search city or PIN code..."
        />
        {filteredHubs.map((hub) => {
          const active = !selectedAddressId && selectedHubId === hub.id;
          return (
            <Pressable
              key={hub.id}
              onPress={() => {
                dispatch(setSelectedHubId(hub.id));
                setPinDraft(hub.pinCode);
                showToast(`Location set to ${hub.city}`, 'success');
                onClose();
              }}
              style={[
                styles.optionCard,
                {
                  backgroundColor: active ? colors.primarySoft : colors.surface,
                  borderColor: active ? colors.primary : colors.border,
                  borderRadius: radii.md,
                },
              ]}
            >
              <MapPin size={16} color={active ? colors.primary : colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionTitle, { color: colors.text }]}>{hub.label}</Text>
                <Text style={[styles.optionSub, { color: colors.textMuted }]}>
                  {hub.province} Province · PIN {hub.pinCode}
                </Text>
              </View>
              {active ? <Check size={17} color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </View>
    </AnimatedBottomSheet>
  );
}

const styles = StyleSheet.create({
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  block: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    padding: 12,
  },
  optionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  optionSub: {
    fontSize: 12,
    marginTop: 2,
  },
  pinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
