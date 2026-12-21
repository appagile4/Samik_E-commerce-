import { useLocalSearchParams, useRouter } from 'expo-router';
import { Camera, CheckCircle2, Lock, RefreshCcw } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Image,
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
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function ReplacementSwapScreen() {
  const { replacementId } = useLocalSearchParams<{ replacementId: string }>();
  const router = useRouter();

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

  const handleUploadProof = async (kind: 'OLD' | 'NEW') => {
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
  };

  const handleConfirmOldCollected = async () => {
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
  };

  const handleCompleteReplacement = async (otp: string) => {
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
  };

  return (
    <View style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}>
      <ScreenHeader
        title="2-Step Replacement Swap"
        subtitle={job?.customerName || 'Customer Exchange'}
        dark
        rightSlot={job ? <StatusPill label={job.status} /> : null}
      />

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <SectionCard style={{ marginBottom: SPACING.md }}>
          <View style={styles.stepHead}>
            <RefreshCcw size={18} color={SHOPIXO_COLORS.brandRoyal} />
            <Text style={styles.stepTitle}>Step 1 · Collect & Inspect Old Item</Text>
            <StatusPill label={oldCollected ? 'DONE' : 'PENDING'} />
          </View>

          <Text style={styles.subText}>
            Customer drop: {job?.dropAddress}
          </Text>

          {!oldCollected ? (
            <>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Condition notes on returned old item"
                style={styles.input}
              />
              <Pressable
                disabled={uploading}
                onPress={() => void handleUploadProof('OLD')}
                style={styles.cameraBtn}
              >
                <Camera size={17} color={SHOPIXO_COLORS.brandNavy} />
                <Text style={styles.cameraText}>
                  {uploading ? 'Uploading...' : 'Photo Proof of Old Item'}
                </Text>
                {oldProofUrl ? (
                  <CheckCircle2 size={17} color={SHOPIXO_COLORS.dutyOnline} />
                ) : null}
              </Pressable>
              {oldProofUri ? (
                <Image source={{ uri: oldProofUri }} style={styles.preview} />
              ) : null}

              <PrimaryButton
                title="Confirm Old Item Collected"
                variant="secondary"
                loading={collecting}
                onPress={() => void handleConfirmOldCollected()}
                style={{ marginTop: SPACING.md }}
              />
            </>
          ) : (
            <View style={styles.doneBanner}>
              <CheckCircle2 size={18} color={SHOPIXO_COLORS.dutyOnline} />
              <Text style={styles.doneText}>
                Old item collected and logged on server.
              </Text>
            </View>
          )}
        </SectionCard>

        <SectionCard style={!oldCollected ? { opacity: 0.65 } : undefined}>
          <View style={styles.stepHead}>
            {!oldCollected ? (
              <Lock size={18} color={SHOPIXO_COLORS.textMuted} />
            ) : (
              <CheckCircle2 size={18} color={SHOPIXO_COLORS.dutyOnline} />
            )}
            <Text style={styles.stepTitle}>Step 2 · Hand Over New Replacement</Text>
          </View>

          <Text style={styles.subText}>
            {oldCollected
              ? 'Verify customer 6-digit OTP after handing over the new replacement parcel.'
              : 'Unlocks automatically once Step 1 (Collect Old Item) is confirmed.'}
          </Text>

          <Pressable
            disabled={!oldCollected || uploading}
            onPress={() => void handleUploadProof('NEW')}
            style={[styles.cameraBtn, !oldCollected && { opacity: 0.5 }]}
          >
            <Camera size={17} color={SHOPIXO_COLORS.brandNavy} />
            <Text style={styles.cameraText}>Photo Proof of New Handover (Optional)</Text>
          </Pressable>

          <PrimaryButton
            title="Verify Customer OTP & Complete Swap"
            variant="success"
            disabled={!oldCollected}
            onPress={() => setOtpOpen(true)}
            style={{ marginTop: SPACING.md }}
          />
        </SectionCard>
      </ScrollView>

      <OtpPinModal
        visible={otpOpen}
        title="Replacement Completion OTP"
        subtitle="Enter customer 6-digit OTP after completing item swap."
        loading={completing}
        onClose={() => setOtpOpen(false)}
        onSubmit={(otp) => void handleCompleteReplacement(otp)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  stepTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary, flex: 1 },
  subText: {
    ...TYPOGRAPHY.bodyRegular,
    color: SHOPIXO_COLORS.textSecondary,
    marginTop: SPACING.xs + 2,
  },
  input: {
    marginTop: SPACING.md,
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.bodyRegular,
  },
  cameraBtn: {
    marginTop: SPACING.md,
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  cameraText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.brandNavy },
  preview: { width: '100%', height: 140, borderRadius: RADIUS.md, marginTop: SPACING.md },
  doneBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: SHOPIXO_COLORS.successSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginTop: SPACING.md,
  },
  doneText: { ...TYPOGRAPHY.caption, fontWeight: '700', color: SHOPIXO_COLORS.success },
});
