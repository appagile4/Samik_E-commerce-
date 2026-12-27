import { useRouter } from 'expo-router';
import { Camera, MapPin } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { pickImageAsset, uploadPrivateKycDocument } from '@/services/cloudinaryUpload';
import {
  useGetProfileQuery,
  useGetPublicZonesQuery,
  useSubmitOnboardingStepMutation,
} from '@/store/deliveryApi';
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import type { DeliveryPartnerProfile, DeliveryZone } from '@/types/delivery';
import { extractApiErrorMessage } from '@/utils/formatters';

function PersonalDetailsForm({
  profile,
  zones,
}: {
  profile?: DeliveryPartnerProfile;
  zones: DeliveryZone[];
}) {
  const router = useRouter();
  const { colors, radius, spacing, typography, layout } = useAppTheme();
  const [submitStep, { isLoading }] = useSubmitOnboardingStepMutation();

  const existingP = profile?.application?.personalInfo;
  const existingL = profile?.application?.locationInfo;

  const [fullName, setFullName] = useState(
    existingP?.fullName || profile?.partner?.fullName || '',
  );
  const [mobile] = useState(existingP?.mobile || profile?.partner?.mobile || '');
  const [email] = useState(existingP?.email || profile?.partner?.email || '');
  const [dateOfBirth, setDateOfBirth] = useState(existingP?.dateOfBirth || '');
  const [gender, setGender] = useState(existingP?.gender || '');
  const [profilePhotoUri, setProfilePhotoUri] = useState(
    existingP?.profilePhotoUrl || profile?.partner?.profilePhotoUrl || '',
  );
  const [profilePhotoPublicId, setProfilePhotoPublicId] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [residentialAddress, setResidentialAddress] = useState(
    existingL?.residentialAddress || '',
  );
  const [city, setCity] = useState(existingL?.city || '');
  const [stateProvince, setStateProvince] = useState(existingL?.state || '');
  const [pinCode, setPinCode] = useState(existingL?.pinCode || '');
  const [preferredZoneId, setPreferredZoneId] = useState(
    existingL?.preferredZoneId || '',
  );
  const [emergencyContactName, setEmergencyContactName] = useState(
    existingP?.emergencyContactName || '',
  );
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(
    existingP?.emergencyContactPhone || '',
  );

  const handleUploadPhoto = useCallback(async (source: 'camera' | 'gallery') => {
    try {
      const picked = await pickImageAsset(source);
      if (!picked) return;
      setUploadingPhoto(true);
      const uploaded = await uploadPrivateKycDocument('PROFILE_PHOTO', picked);
      setProfilePhotoUri(picked.uri);
      setProfilePhotoPublicId(uploaded.publicId);
    } catch (err) {
      Alert.alert('Upload Failed', extractApiErrorMessage(err));
    } finally {
      setUploadingPhoto(false);
    }
  }, []);

  const handleSave = useCallback(async () => {
    if (
      !fullName.trim() ||
      !residentialAddress.trim() ||
      !city.trim() ||
      !emergencyContactName.trim() ||
      !emergencyContactPhone.trim()
    ) {
      Alert.alert(
        'Missing Fields',
        'Full name, residential address, city, and emergency contact details are required.',
      );
      return;
    }

    const chosenZone = zones.find((z) => z._id === preferredZoneId);

    try {
      await submitStep({
        step: 1,
        personalInfo: {
          fullName: fullName.trim(),
          mobile: mobile.trim(),
          email: email.trim(),
          dateOfBirth: dateOfBirth.trim() || undefined,
          gender: gender.trim() || undefined,
          emergencyContactName: emergencyContactName.trim(),
          emergencyContactPhone: emergencyContactPhone.trim(),
        },
        locationInfo: {
          residentialAddress: residentialAddress.trim(),
          city: city.trim(),
          state: stateProvince.trim() || undefined,
          pinCode: pinCode.trim() || undefined,
          preferredZoneId: preferredZoneId || undefined,
          preferredZoneName: chosenZone?.name || undefined,
        },
        documents: profilePhotoPublicId
          ? [
              {
                docType: 'PROFILE_PHOTO',
                cloudinaryPublicId: profilePhotoPublicId,
                originalFileName: 'profile_photo.jpg',
              },
            ]
          : undefined,
      }).unwrap();

      router.push('/onboarding/vehicle-details');
    } catch (err) {
      Alert.alert('Save Error', extractApiErrorMessage(err));
    }
  }, [
    city,
    dateOfBirth,
    email,
    emergencyContactName,
    emergencyContactPhone,
    fullName,
    gender,
    mobile,
    pinCode,
    preferredZoneId,
    profilePhotoPublicId,
    residentialAddress,
    router,
    stateProvince,
    submitStep,
    zones,
  ]);

  const inputStyle = [
    styles.input,
    typography.bodyRegular,
    {
      borderRadius: radius.md,
      borderColor: colors.borderStrong,
      backgroundColor: colors.background,
      paddingHorizontal: spacing.md,
      color: colors.textPrimary,
    },
  ];

  const labelStyle = [
    typography.caption,
    {
      fontWeight: '700' as const,
      color: colors.textPrimary,
      marginTop: spacing.md,
      marginBottom: spacing.xs,
    },
  ];

  return (
    <SectionCard>
      <View
        style={[
          styles.photoRow,
          {
            gap: spacing.md,
            paddingBottom: spacing.md,
            borderBottomColor: colors.border,
          },
        ]}
      >
        {profilePhotoUri ? (
          <Image source={{ uri: profilePhotoUri }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatarPlaceholder, { backgroundColor: colors.brandSky }]}>
            <Camera size={24} color={colors.brandRoyal} />
          </View>
        )}
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text style={[typography.body, { fontWeight: '700', color: colors.textPrimary }]}>
            Profile Photograph
          </Text>
          <View style={[styles.photoBtns, { gap: spacing.sm }]}>
            <Pressable
              disabled={uploadingPhoto}
              onPress={() => void handleUploadPhoto('camera')}
              style={[
                styles.chipBtn,
                {
                  backgroundColor: colors.surfaceMuted,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs + 2,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
                {uploadingPhoto ? 'Uploading...' : 'Camera'}
              </Text>
            </Pressable>
            <Pressable
              disabled={uploadingPhoto}
              onPress={() => void handleUploadPhoto('gallery')}
              style={[
                styles.chipBtn,
                {
                  backgroundColor: colors.surfaceMuted,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs + 2,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
                Gallery
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      <Text style={labelStyle}>Full Name *</Text>
      <TextInput
        value={fullName}
        onChangeText={setFullName}
        placeholder="Full legal name"
        placeholderTextColor={colors.textMuted}
        style={inputStyle}
      />

      <Text style={labelStyle}>Date of Birth (YYYY-MM-DD)</Text>
      <TextInput
        value={dateOfBirth}
        onChangeText={setDateOfBirth}
        placeholder="1998-05-14"
        placeholderTextColor={colors.textMuted}
        style={inputStyle}
      />

      <Text style={labelStyle}>Gender (Optional)</Text>
      <View style={[styles.genderRow, { gap: spacing.sm }]}>
        {['MALE', 'FEMALE', 'OTHER'].map((g) => {
          const active = gender === g;
          return (
            <Pressable
              key={g}
              onPress={() => setGender(g)}
              style={[
                styles.genderChip,
                {
                  paddingVertical: spacing.sm,
                  borderRadius: radius.md,
                  backgroundColor: active ? colors.brandNavy : colors.surfaceMuted,
                  borderColor: active ? colors.brandNavy : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  typography.caption,
                  { fontWeight: '700', color: active ? colors.white : colors.textSecondary },
                ]}
              >
                {g}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={labelStyle}>Residential Address *</Text>
      <TextInput
        value={residentialAddress}
        onChangeText={setResidentialAddress}
        placeholder="Street, ward, house/landmark"
        placeholderTextColor={colors.textMuted}
        style={inputStyle}
      />

      <View style={{ flexDirection: layout.isCompact ? 'column' : 'row', gap: layout.isCompact ? 0 : spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text style={labelStyle}>City *</Text>
          <TextInput
            value={city}
            onChangeText={setCity}
            placeholder="Kathmandu"
            placeholderTextColor={colors.textMuted}
            style={inputStyle}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={labelStyle}>State / Province</Text>
          <TextInput
            value={stateProvince}
            onChangeText={setStateProvince}
            placeholder="Bagmati"
            placeholderTextColor={colors.textMuted}
            style={inputStyle}
          />
        </View>
      </View>

      <Text style={labelStyle}>PIN / Postal Code</Text>
      <TextInput
        value={pinCode}
        onChangeText={setPinCode}
        placeholder="44600"
        placeholderTextColor={colors.textMuted}
        keyboardType="number-pad"
        style={inputStyle}
      />

      {zones.length > 0 ? (
        <>
          <Text style={labelStyle}>Preferred Delivery Zone</Text>
          <View style={[styles.zoneWrap, { gap: spacing.sm }]}>
            {zones.map((zone) => {
              const selected = preferredZoneId === zone._id;
              return (
                <Pressable
                  key={zone._id}
                  onPress={() => setPreferredZoneId(zone._id)}
                  style={[
                    styles.zonePill,
                    {
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.sm,
                      borderRadius: radius.pill,
                      borderColor: selected ? colors.brandNavy : colors.borderStrong,
                      backgroundColor: selected ? colors.brandNavy : colors.surface,
                    },
                  ]}
                >
                  <MapPin
                    size={13}
                    color={selected ? colors.white : colors.brandRoyal}
                  />
                  <Text
                    style={[
                      typography.caption,
                      { fontWeight: '700', color: selected ? colors.white : colors.textPrimary },
                    ]}
                  >
                    {zone.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      <Text style={labelStyle}>Emergency Contact Name *</Text>
      <TextInput
        value={emergencyContactName}
        onChangeText={setEmergencyContactName}
        placeholder="Parent / spouse / guardian"
        placeholderTextColor={colors.textMuted}
        style={inputStyle}
      />

      <Text style={labelStyle}>Emergency Contact Phone *</Text>
      <TextInput
        value={emergencyContactPhone}
        onChangeText={setEmergencyContactPhone}
        placeholder="+97798XXXXXXXX"
        placeholderTextColor={colors.textMuted}
        keyboardType="phone-pad"
        style={inputStyle}
      />

      <PrimaryButton
        title="Save & Select Vehicle"
        onPress={handleSave}
        loading={isLoading}
        style={{ marginTop: spacing.xl }}
      />
    </SectionCard>
  );
}

export default function PersonalDetailsScreen() {
  const { colors, spacing, layout } = useAppTheme();
  const { data: profile } = useGetProfileQuery();
  const { data: zones = [] } = useGetPublicZonesQuery();

  const formKey = profile?.application?.updatedAt || profile?.partner?._id || 'init';

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader
        title="Step 1 · Personal Info"
        subtitle="Identity & Operational Zone"
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={layout.contentContainerStyle}>
          <PersonalDetailsForm key={formKey} profile={profile} zones={zones} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
  },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  avatarPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoBtns: { flexDirection: 'row' },
  chipBtn: {},
  input: { height: 46, borderWidth: 1 },
  genderRow: { flexDirection: 'row' },
  genderChip: { flex: 1, alignItems: 'center', borderWidth: 1 },
  zoneWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  zonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
  },
});
