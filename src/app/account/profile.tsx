import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Camera } from 'lucide-react-native';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { useToast } from '@/components/common/ToastHost';
import { useGetMyProfileQuery, useUpdateMyProfileMutation } from '@/features/customer/customerApi';
import {
  useGetSignedUploadParamsMutation,
  uploadFileWithSignedParams,
} from '@/features/returns/returnApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import {
  extractApiErrorMessage,
  normalizeNepalPhone,
  validateCustomerProfileFields,
} from '@/utils/formatters';

const GENDERS = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'] as const;

export default function EditCustomerProfileScreen() {
  const { colors, radii } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();

  const profileQuery = useGetMyProfileQuery();
  const [updateProfile, { isLoading: saving }] = useUpdateMyProfileMutation();
  const [getSignedUpload] = useGetSignedUploadParamsMutation();

  const [fullNameDraft, setFullNameDraft] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const [genderDraft, setGenderDraft] = useState<(typeof GENDERS)[number] | null>(null);
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ fullName?: string; phone?: string }>({});

  const profile = profileQuery.data;
  const fullName = fullNameDraft ?? profile?.fullName ?? '';
  const phone = phoneDraft ?? profile?.phone ?? '';
  const gender = genderDraft ?? profile?.gender ?? 'PREFER_NOT_TO_SAY';
  const avatarUrl = avatarDraft ?? profile?.avatarUrl ?? '';

  const handleChangeAvatar = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('Photo library access is required to choose an avatar.', 'error');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      setUploadingAvatar(true);
      const mimeType = asset.mimeType || 'image/jpeg';
      const signed = await getSignedUpload({
        subFolder: 'customer-avatars',
        visibility: 'PUBLIC',
        mimeType,
        sizeBytes: asset.fileSize && asset.fileSize > 0 ? asset.fileSize : 300000,
      }).unwrap();
      const uploaded = await uploadFileWithSignedParams(signed, {
        uri: asset.uri,
        name: asset.fileName || `avatar-${Date.now()}.jpg`,
        mimeType,
      });
      setAvatarDraft(uploaded);
      showToast('Avatar uploaded! Tap Save Profile to confirm.', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Avatar upload failed.'), 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async () => {
    const errors = validateCustomerProfileFields({ fullName, phone });
    setFieldErrors(errors);
    if (errors.fullName || errors.phone) {
      showToast(errors.fullName || errors.phone || 'Please check your profile details.', 'error');
      return;
    }
    try {
      await updateProfile({
        fullName: fullName.trim(),
        phone: phone.trim() ? normalizeNepalPhone(phone) : undefined,
        gender,
        avatarUrl: avatarUrl.trim() || undefined,
      }).unwrap();
      showToast('Profile saved!', 'success');
      router.back();
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Could not update profile.'), 'error');
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Edit Profile" subtitle={profile?.email} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 28) }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.avatarSection}>
            <Pressable
              onPress={() => void handleChangeAvatar()}
              style={[styles.avatarCircle, { backgroundColor: colors.primarySoft }]}
            >
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatarImg} contentFit="cover" />
              ) : (
                <Text style={{ color: colors.primary, fontSize: 28, fontWeight: '900' }}>
                  {(fullName || 'S').charAt(0).toUpperCase()}
                </Text>
              )}
              <View style={[styles.camBadge, { backgroundColor: colors.primary }]}>
                <Camera size={14} color="#FFFFFF" />
              </View>
            </Pressable>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              {uploadingAvatar ? 'Uploading to Cloudinary...' : 'Tap photo to update profile picture'}
            </Text>
          </View>

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
            <ShopixoInput
              label="Full Name"
              value={fullName}
              error={fieldErrors.fullName}
              maxLength={80}
              onBlur={() => {
                const errs = validateCustomerProfileFields({ fullName, phone });
                setFieldErrors((prev) => ({ ...prev, fullName: errs.fullName }));
              }}
              onChangeText={(val) => {
                setFullNameDraft(val);
                if (fieldErrors.fullName) {
                  const errs = validateCustomerProfileFields({ fullName: val, phone });
                  setFieldErrors((prev) => ({ ...prev, fullName: errs.fullName }));
                }
              }}
            />
            <ShopixoInput
              label="Phone Number"
              value={phone}
              error={fieldErrors.phone}
              maxLength={20}
              placeholder="+97798XXXXXXXX"
              keyboardType="phone-pad"
              onBlur={() => {
                const errs = validateCustomerProfileFields({ fullName, phone });
                setFieldErrors((prev) => ({ ...prev, phone: errs.phone }));
              }}
              onChangeText={(val) => {
                setPhoneDraft(val);
                if (fieldErrors.phone) {
                  const errs = validateCustomerProfileFields({ fullName, phone: val });
                  setFieldErrors((prev) => ({ ...prev, phone: errs.phone }));
                }
              }}
            />
            <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
              Gender
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {GENDERS.map((g) => {
                const active = gender === g;
                return (
                  <Pressable
                    key={g}
                    onPress={() => setGenderDraft(g)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceMuted,
                        borderRadius: radii.pill,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                      {g.replace(/_/g, ' ')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <ShopixoButton
              title="Save Profile"
              size="lg"
              fullWidth
              loading={saving}
              onPress={() => void handleSave()}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 16 },
  avatarSection: { alignItems: 'center', gap: 8, paddingVertical: 6 },
  avatarCircle: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  avatarImg: { width: 92, height: 92, borderRadius: 46 },
  camBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  card: { borderWidth: 1, padding: 16, gap: 14 },
  chip: { paddingHorizontal: 12, paddingVertical: 7 },
});
