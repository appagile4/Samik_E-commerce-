import { useRouter } from 'expo-router';
import { Camera, MapPin } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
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
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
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

  const handleUploadPhoto = async (source: 'camera' | 'gallery') => {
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
  };

  const handleSave = async () => {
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
  };

  return (
    <SectionCard>
      <View style={styles.photoRow}>
        {profilePhotoUri ? (
          <Image source={{ uri: profilePhotoUri }} style={styles.avatar} />
        ) : (
          <View style={styles.avatarPlaceholder}>
            <Camera size={24} color={SHOPIXO_COLORS.brandNavy} />
          </View>
        )}
        <View style={{ flex: 1, gap: SPACING.xs }}>
          <Text style={styles.photoTitle}>Profile Photograph</Text>
          <View style={styles.photoBtns}>
            <Pressable
              disabled={uploadingPhoto}
              onPress={() => void handleUploadPhoto('camera')}
              style={styles.chipBtn}
            >
              <Text style={styles.chipText}>
                {uploadingPhoto ? 'Uploading...' : 'Camera'}
              </Text>
            </Pressable>
            <Pressable
              disabled={uploadingPhoto}
              onPress={() => void handleUploadPhoto('gallery')}
              style={styles.chipBtn}
            >
              <Text style={styles.chipText}>Gallery</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <Text style={styles.label}>Full Name *</Text>
      <TextInput
        value={fullName}
        onChangeText={setFullName}
        placeholder="Full legal name"
        style={styles.input}
      />

      <Text style={styles.label}>Date of Birth (YYYY-MM-DD)</Text>
      <TextInput
        value={dateOfBirth}
        onChangeText={setDateOfBirth}
        placeholder="1998-05-14"
        style={styles.input}
      />

      <Text style={styles.label}>Gender (Optional)</Text>
      <View style={styles.genderRow}>
        {['MALE', 'FEMALE', 'OTHER'].map((g) => (
          <Pressable
            key={g}
            onPress={() => setGender(g)}
            style={[styles.genderChip, gender === g && styles.genderActive]}
          >
            <Text style={[styles.genderText, gender === g && styles.genderTextActive]}>
              {g}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Residential Address *</Text>
      <TextInput
        value={residentialAddress}
        onChangeText={setResidentialAddress}
        placeholder="Street, ward, house/landmark"
        style={styles.input}
      />

      <View style={styles.row2}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>City *</Text>
          <TextInput
            value={city}
            onChangeText={setCity}
            placeholder="Kathmandu"
            style={styles.input}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>State / Province</Text>
          <TextInput
            value={stateProvince}
            onChangeText={setStateProvince}
            placeholder="Bagmati"
            style={styles.input}
          />
        </View>
      </View>

      <Text style={styles.label}>PIN / Postal Code</Text>
      <TextInput
        value={pinCode}
        onChangeText={setPinCode}
        placeholder="44600"
        keyboardType="number-pad"
        style={styles.input}
      />

      {zones.length > 0 ? (
        <>
          <Text style={styles.label}>Preferred Delivery Zone</Text>
          <View style={styles.zoneWrap}>
            {zones.map((zone) => {
              const selected = preferredZoneId === zone._id;
              return (
                <Pressable
                  key={zone._id}
                  onPress={() => setPreferredZoneId(zone._id)}
                  style={[styles.zonePill, selected && styles.zonePillActive]}
                >
                  <MapPin
                    size={13}
                    color={selected ? SHOPIXO_COLORS.white : SHOPIXO_COLORS.brandNavy}
                  />
                  <Text
                    style={[
                      styles.zonePillText,
                      selected && { color: SHOPIXO_COLORS.white },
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

      <Text style={styles.label}>Emergency Contact Name *</Text>
      <TextInput
        value={emergencyContactName}
        onChangeText={setEmergencyContactName}
        placeholder="Parent / spouse / guardian"
        style={styles.input}
      />

      <Text style={styles.label}>Emergency Contact Phone *</Text>
      <TextInput
        value={emergencyContactPhone}
        onChangeText={setEmergencyContactPhone}
        placeholder="+97798XXXXXXXX"
        keyboardType="phone-pad"
        style={styles.input}
      />

      <PrimaryButton
        title="Save & Select Vehicle"
        onPress={handleSave}
        loading={isLoading}
        style={{ marginTop: SPACING.xl }}
      />
    </SectionCard>
  );
}

export default function PersonalDetailsScreen() {
  const { data: profile } = useGetProfileQuery();
  const { data: zones = [] } = useGetPublicZonesQuery();

  const formKey = profile?.application?.updatedAt || profile?.partner?._id || 'init';

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader
        title="Step 1 · Personal Info"
        subtitle="Identity & Operational Zone"
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <PersonalDetailsForm key={formKey} profile={profile} zones={zones} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: SHOPIXO_COLORS.border,
  },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  avatarPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoTitle: { ...TYPOGRAPHY.body, fontWeight: '700', color: SHOPIXO_COLORS.textPrimary },
  photoBtns: { flexDirection: 'row', gap: SPACING.sm },
  chipBtn: {
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.pill,
  },
  chipText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy },
  label: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.textPrimary,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  input: {
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textPrimary,
  },
  row2: { flexDirection: 'row', gap: SPACING.md },
  genderRow: { flexDirection: 'row', gap: SPACING.sm },
  genderChip: {
    flex: 1,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.surfaceMuted,
    alignItems: 'center',
  },
  genderActive: { backgroundColor: SHOPIXO_COLORS.brandNavy },
  genderText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.textSecondary },
  genderTextActive: { color: SHOPIXO_COLORS.white },
  zoneWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  zonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.surface,
  },
  zonePillActive: {
    backgroundColor: SHOPIXO_COLORS.brandNavy,
    borderColor: SHOPIXO_COLORS.brandNavy,
  },
  zonePillText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: SHOPIXO_COLORS.brandNavy,
  },
});
