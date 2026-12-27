import { useLocalSearchParams, useRouter } from 'expo-router';
import { Camera, CheckCircle2, Lock, RefreshCcw } from 'lucide-react-native';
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
import { OtpPinModal } from '@/components/OtpPinModal';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { pickImageAsset, uploadSupportOrProofMedia } from '@/services/cloudinaryUpload';
import { captureCurrentCoordinates } from '@/services/locationService';
import {
  useCollectReplacementOldItemMutation,
  useCompleteDeliveryMutation,
  useGetOrderDetailQuery,
} from '@/store/deliveryApi';
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function ReplacementSwapScreen() {
  const { replacementId } = useLocalSearchParams<{ replacementId: string }>();
  const router = useRouter();
  const { colors, radius, spacing, typography, layout } = useAppTheme();

  const { data: job, refetch } = useGetOrderDetailQuery(replacementId || '', {
    skip: !replacementId,
  });

  const [collectOld, { isLoading: collecting }] = useCollectReplacementOldItemMutation();
  const [completeSwap, { isLoading: completing }] = useCompleteDeliveryMutation();

  const [notes, setNotes] = useState('');
  const [oldProofUri, setOldProofUri] = useState<string | null>(null);
  const [oldProofUrl, setOldProofUrl] = useState<string | null>(null);
  const [newProofUrl, setNewProofUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [otpOpen, setOtpOpen] = useState(false);

  const oldCollected = Boolean(job?.oldItemCollected);

  const handleUploadProof = useCallback(async (kind: 'OLD' | 'NEW') => {
    try {
      const file = await pickImageAsset('camera');
      if (!file) return;
      setUploading(true);
      const uploaded = await uploadSupportOrProofMedia(file);
      if (kind === 'OLD') {
        setOldProofUri(file.uri);
        setOldProofUrl(uploaded.secureUrl);
      } else {
        setNewProofUrl(uploaded.secureUrl);
      }
    } catch (err) {
      Alert.alert('Upload Failed', extractApiErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }, []);

  const handleConfirmOldCollected = useCallback(async () => {
    if (!replacementId) return;
    try {
      await collectOld({
        deliveryId: replacementId,
        proofUrl: oldProofUrl || undefined,
        notes: notes.trim() || 'Original item inspected & collected',
      }).unwrap();
      Alert.alert('Step 1 Complete', 'Now hand over the new replacement item and verify customer OTP.');
      void refetch();
    } catch (err) {
      Alert.alert('Collect Failed', extractApiErrorMessage(err));
    }
  }, [collectOld, notes, oldProofUrl, refetch, replacementId]);

  const handleCompleteReplacement = useCallback(
    async (otp: string) => {
      if (!replacementId) return;
      try {
        const coords = await captureCurrentCoordinates();
        await completeSwap({
          deliveryId: replacementId,
          otp,
          deliveryProofUrl: newProofUrl || oldProofUrl || undefined,
          gpsLat: coords?.lat,
          gpsLng: coords?.lng,
        }).unwrap();
        setOtpOpen(false);
        Alert.alert('Swap Completed', 'Replacement exchange finished cleanly.');
        router.replace('/replacements');
      } catch (err) {
        Alert.alert('OTP Verification Failed', extractApiErrorMessage(err));
      }
    },
    [completeSwap, newProofUrl, oldProofUrl, replacementId, router],
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader
        title="2-Step Replacement Swap"
        subtitle={job?.customerName || 'Customer Exchange'}
        rightSlot={job ? <StatusPill label={job.status} /> : null}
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
          <SectionCard style={{ marginBottom: spacing.md }}>
            <View style={[styles.stepHead, { gap: spacing.sm }]}>
              <RefreshCcw size={18} color={colors.brandRoyal} />
              <Text style={[typography.h3, { color: colors.textPrimary, flex: 1 }]}>
                Step 1 · Collect &amp; Inspect Old Item
              </Text>
              <StatusPill label={oldCollected ? 'DONE' : 'PENDING'} />
            </View>

            <Text style={[typography.bodyRegular, { color: colors.textSecondary, marginTop: spacing.xs + 2 }]}>
              Customer drop: {job?.dropAddress}
            </Text>

            {!oldCollected ? (
              <>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Condition notes on returned old item"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    typography.bodyRegular,
                    {
                      marginTop: spacing.md,
                      borderRadius: radius.md,
                      borderColor: colors.borderStrong,
                      backgroundColor: colors.background,
                      paddingHorizontal: spacing.md,
                      color: colors.textPrimary,
                    },
                  ]}
                />
                <Pressable
                  disabled={uploading}
                  onPress={() => void handleUploadProof('OLD')}
                  style={[
                    styles.cameraBtn,
                    {
                      marginTop: spacing.md,
                      borderRadius: radius.md,
                      backgroundColor: colors.brandSky,
                      gap: spacing.sm,
                    },
                  ]}
                >
                  <Camera size={17} color={colors.brandRoyal} />
                  <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
                    {uploading ? 'Uploading...' : 'Photo Proof of Old Item'}
                  </Text>
                  {oldProofUrl ? <CheckCircle2 size={17} color={colors.dutyOnline} /> : null}
                </Pressable>
                {oldProofUri ? (
                  <Image
                    source={{ uri: oldProofUri }}
                    style={[styles.preview, { borderRadius: radius.md, marginTop: spacing.md }]}
                  />
                ) : null}

                <PrimaryButton
                  title="Confirm Old Item Collected"
                  variant="secondary"
                  loading={collecting}
                  onPress={handleConfirmOldCollected}
                  style={{ marginTop: spacing.md }}
                />
              </>
            ) : (
              <View
                style={[
                  styles.doneBanner,
                  {
                    gap: spacing.sm,
                    backgroundColor: colors.successSoft,
                    padding: spacing.md,
                    borderRadius: radius.md,
                    marginTop: spacing.md,
                  },
                ]}
              >
                <CheckCircle2 size={18} color={colors.dutyOnline} />
                <Text style={[typography.caption, { fontWeight: '700', color: colors.success }]}>
                  Old item collected and logged on server.
                </Text>
              </View>
            )}
          </SectionCard>

          <SectionCard style={!oldCollected ? { opacity: 0.65 } : undefined}>
            <View style={[styles.stepHead, { gap: spacing.sm }]}>
              {!oldCollected ? (
                <Lock size={18} color={colors.textMuted} />
              ) : (
                <CheckCircle2 size={18} color={colors.dutyOnline} />
              )}
              <Text style={[typography.h3, { color: colors.textPrimary, flex: 1 }]}>
                Step 2 · Hand Over New Replacement
              </Text>
            </View>

            <Text style={[typography.bodyRegular, { color: colors.textSecondary, marginTop: spacing.xs + 2 }]}>
              {oldCollected
                ? 'Verify customer 6-digit OTP after handing over the new replacement parcel.'
                : 'Unlocks automatically once Step 1 (Collect Old Item) is confirmed.'}
            </Text>

            <Pressable
              disabled={!oldCollected || uploading}
              onPress={() => void handleUploadProof('NEW')}
              style={[
                styles.cameraBtn,
                {
                  marginTop: spacing.md,
                  borderRadius: radius.md,
                  backgroundColor: colors.brandSky,
                  gap: spacing.sm,
                  opacity: !oldCollected ? 0.5 : 1,
                },
              ]}
            >
              <Camera size={17} color={colors.brandRoyal} />
              <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
                Photo Proof of New Handover (Optional)
              </Text>
            </Pressable>

            <PrimaryButton
              title="Verify Customer OTP & Complete Swap"
              variant="success"
              disabled={!oldCollected}
              onPress={() => setOtpOpen(true)}
              style={{ marginTop: spacing.md }}
            />
          </SectionCard>
        </View>
      </ScrollView>

      <OtpPinModal
        visible={otpOpen}
        title="Replacement Completion OTP"
        subtitle="Enter customer 6-digit OTP after completing item swap."
        loading={completing}
        onClose={() => setOtpOpen(false)}
        onSubmit={(otp) => void handleCompleteReplacement(otp)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  stepHead: { flexDirection: 'row', alignItems: 'center' },
  input: {
    height: 46,
    borderWidth: 1,
  },
  cameraBtn: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  preview: { width: '100%', height: 140 },
  doneBanner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
