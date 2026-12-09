import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { LocateFixed } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { useToast } from '@/components/common/ToastHost';
import { NEPAL_DELIVERY_HUBS, NEPAL_PROVINCES, NepalProvince } from '@/constants/nepal';
import {
  useCreateAddressMutation,
  useGetAddressesQuery,
  useUpdateAddressMutation,
} from '@/features/addresses/addressApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { AddressLabel, CustomerAddress } from '@/types/api';
import {
  extractApiErrorMessage,
  isValidNepalPhone,
  normalizeNepalPhone,
} from '@/utils/formatters';

function AddressFormInner({
  editingId,
  initial,
}: {
  editingId: string | null;
  initial?: CustomerAddress;
}) {
  const { colors, radii } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();

  const [createAddress, { isLoading: creating }] = useCreateAddressMutation();
  const [updateAddress, { isLoading: updating }] = useUpdateAddressMutation();

  const [fullName, setFullName] = useState(initial?.fullName || '');
  const [phone, setPhone] = useState(initial?.phone || '');
  const [province, setProvince] = useState<NepalProvince | string>(initial?.province || 'Bagmati');
  const [district, setDistrict] = useState(initial?.district || 'Kathmandu');
  const [municipality, setMunicipality] = useState(initial?.municipality || 'Kathmandu');
  const [wardNumber, setWardNumber] = useState(initial ? String(initial.wardNumber) : '1');
  const [street, setStreet] = useState(initial?.street || '');
  const [houseNumber, setHouseNumber] = useState(initial?.houseNumber || '');
  const [landmark, setLandmark] = useState(initial?.landmark || '');
  const [deliveryInstructions, setDeliveryInstructions] = useState(
    initial?.deliveryInstructions || '',
  );
  const [label, setLabel] = useState<AddressLabel>(initial?.label || 'HOME');
  const [isDefault, setIsDefault] = useState(initial?.isDefault ?? true);
  const [latitude, setLatitude] = useState(initial?.latitude ?? 27.7172);
  const [longitude, setLongitude] = useState(initial?.longitude ?? 85.324);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleProvincePick = (prov: NepalProvince) => {
    setProvince(prov);
    const matchingHub = NEPAL_DELIVERY_HUBS.find((h) => h.province === prov);
    if (matchingHub && !editingId) {
      setDistrict(matchingHub.district);
      setMunicipality(matchingHub.city);
      setLatitude(matchingHub.lat);
      setLongitude(matchingHub.lng);
    }
  };

  const handleUseCurrentGps = async () => {
    setGpsBusy(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        showToast('GPS permission denied. Fill your address manually below.', 'info');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLatitude(pos.coords.latitude);
      setLongitude(pos.coords.longitude);
      try {
        const rev = await Location.reverseGeocodeAsync({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        const place = rev[0];
        if (place) {
          if (place.city || place.subregion) {
            setMunicipality(place.city || place.subregion || municipality);
          }
          if (place.district || place.region) {
            setDistrict(place.district || place.region || district);
          }
          if (place.street || place.name) {
            setStreet(place.street || place.name || street);
          }
        }
      } catch {
        // Coordinates captured even if reverse geocode unavailable
      }
      showToast('Coordinates updated from current GPS location.', 'success');
    } catch {
      showToast('Could not fetch GPS coordinates. Manual entry still works.', 'info');
    } finally {
      setGpsBusy(false);
    }
  };

  const handleSave = async () => {
    setErrorMsg(null);
    if (fullName.trim().length < 2) {
      setErrorMsg('Full name must be at least 2 characters.');
      return;
    }
    const cleanPhone = normalizeNepalPhone(phone);
    if (!isValidNepalPhone(cleanPhone)) {
      setErrorMsg('Enter a valid Nepal phone number (e.g. +97798XXXXXXXX).');
      return;
    }
    const wardNum = Number.parseInt(wardNumber, 10);
    if (!Number.isInteger(wardNum) || wardNum < 1 || wardNum > 35) {
      setErrorMsg('Ward number must be an integer between 1 and 35.');
      return;
    }
    if (!district.trim() || !municipality.trim() || !street.trim()) {
      setErrorMsg('District, municipality, and street are required.');
      return;
    }

    const payload = {
      fullName: fullName.trim(),
      phone: cleanPhone,
      province,
      district: district.trim(),
      municipality: municipality.trim(),
      wardNumber: wardNum,
      street: street.trim(),
      houseNumber: houseNumber.trim() || undefined,
      landmark: landmark.trim() || undefined,
      deliveryInstructions: deliveryInstructions.trim() || undefined,
      latitude,
      longitude,
      label,
      isDefault,
    };

    try {
      if (editingId) {
        await updateAddress({ addressId: editingId, patch: payload }).unwrap();
        showToast('Address updated!', 'success');
      } else {
        await createAddress(payload).unwrap();
        showToast('Delivery address saved!', 'success');
      }
      router.back();
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, 'Failed to save address.'));
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Math.max(insets.bottom, 28) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <ShopixoButton
          title="Optional: Fill Coordinates via Current Location"
          variant="soft"
          size="md"
          loading={gpsBusy}
          icon={<LocateFixed size={16} color={colors.primary} />}
          onPress={() => void handleUseCurrentGps()}
        />

        {errorMsg ? (
          <View style={[styles.errBox, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm }]}>
            <Text style={{ color: colors.danger, fontSize: 12.5, fontWeight: '600' }}>
              {errorMsg}
            </Text>
          </View>
        ) : null}

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
          ]}
        >
          <ShopixoInput
            label="Full Name *"
            value={fullName}
            onChangeText={setFullName}
            placeholder="Recipient full name"
          />
          <ShopixoInput
            label="Nepal Mobile Number *"
            value={phone}
            onChangeText={setPhone}
            placeholder="+97798XXXXXXXX"
            keyboardType="phone-pad"
          />

          <View style={{ gap: 6 }}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Province *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {NEPAL_PROVINCES.map((prov) => {
                const active = province === prov;
                return (
                  <Pressable
                    key={prov}
                    onPress={() => handleProvincePick(prov)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceMuted,
                        borderRadius: radii.pill,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                      {prov}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.rowPair}>
            <ShopixoInput
              label="District *"
              value={district}
              onChangeText={setDistrict}
              containerStyle={{ flex: 1 }}
            />
            <ShopixoInput
              label="Ward (1–35) *"
              value={wardNumber}
              onChangeText={setWardNumber}
              keyboardType="number-pad"
              maxLength={2}
              containerStyle={{ width: 110 }}
            />
          </View>

          <ShopixoInput
            label="Municipality / City *"
            value={municipality}
            onChangeText={setMunicipality}
            placeholder="e.g. Kathmandu"
          />
          <ShopixoInput
            label="Street / Area *"
            value={street}
            onChangeText={setStreet}
            placeholder="e.g. New Baneshwor Chowk"
          />

          <View style={styles.rowPair}>
            <ShopixoInput
              label="House / Bldg"
              value={houseNumber}
              onChangeText={setHouseNumber}
              placeholder="Optional"
              containerStyle={{ flex: 1 }}
            />
            <ShopixoInput
              label="Landmark"
              value={landmark}
              onChangeText={setLandmark}
              placeholder="Near..."
              containerStyle={{ flex: 1 }}
            />
          </View>

          <ShopixoInput
            label="Delivery Instructions"
            value={deliveryInstructions}
            onChangeText={setDeliveryInstructions}
            placeholder="Call on arrival / leave with reception..."
          />

          <View style={{ gap: 6 }}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Address Label</Text>
            <View style={styles.rowPair}>
              {(['HOME', 'OFFICE', 'OTHER'] as const).map((item) => {
                const active = label === item;
                return (
                  <Pressable
                    key={item}
                    onPress={() => setLabel(item)}
                    style={[
                      styles.chip,
                      {
                        flex: 1,
                        alignItems: 'center',
                        backgroundColor: active ? colors.primary : colors.surfaceMuted,
                        borderRadius: radii.md,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : colors.text, fontSize: 12.5, fontWeight: '700' }}>
                      {item}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.switchRow}>
            <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '700' }}>
              Set as Default Delivery Address
            </Text>
            <Switch value={isDefault} onValueChange={setIsDefault} trackColor={{ true: colors.primary }} />
          </View>

          <ShopixoButton
            title={editingId ? 'Save Changes' : 'Save Delivery Address'}
            size="lg"
            fullWidth
            loading={creating || updating}
            onPress={() => void handleSave()}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export default function AddressFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editingId = id ? String(id) : null;
  const { colors } = useThemeTokens();
  const addressesQuery = useGetAddressesQuery(undefined, { skip: !editingId });
  const initial = editingId
    ? addressesQuery.data?.find((a) => a._id === editingId)
    : undefined;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title={editingId ? 'Edit Delivery Address' : 'Add New Address'}
        subtitle="GPS is optional; manual entry works everywhere"
      />
      <AddressFormInner
        key={initial?._id || editingId || 'new'}
        editingId={editingId}
        initial={initial}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 14 },
  errBox: { padding: 10 },
  card: { borderWidth: 1, padding: 16, gap: 14 },
  fieldLabel: { fontSize: 12, fontWeight: '700' },
  chip: { paddingHorizontal: 14, paddingVertical: 8 },
  rowPair: { flexDirection: 'row', gap: 10 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
});
