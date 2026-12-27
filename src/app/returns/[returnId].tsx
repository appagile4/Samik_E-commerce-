import { useLocalSearchParams, useRouter } from 'expo-router';
import { Camera, CheckCircle2, Navigation } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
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
  useCompleteDeliveryMutation,
  useConfirmPickupMutation,
  useGetOrderDetailQuery,
  useUpdateOrderStatusMutation,
} from '@/store/deliveryApi';
import { useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage } from '@/utils/formatters';

export default function ReturnPickupFlowScreen() {
  const { returnId } = useLocalSearchParams<{ returnId: string }>();
  const router = useRouter();
  const { colors, radius, spacing, typography, layout } = useAppTheme();

  const { data: job, refetch } = useGetOrderDetailQuery(returnId || '', {
    skip: !returnId,
  });
  const [confirmPickup, { isLoading: picking }] = useConfirmPickupMutation();
  const [updateStatus, { isLoading: updating }] = useUpdateOrderStatusMutation();
  const [completeReturn, { isLoading: completing }] = useCompleteDeliveryMutation();

  const [sealIntact, setSealIntact] = useState(true);
  const [itemMatched, setItemMatched] = useState(true);
  const [proofUri, setProofUri] = useState<string | null>(null);
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [otpOpen, setOtpOpen] = useState(false);

  const handlePhoto = useCallback(async () => {
    try {
      const file = await pickImageAsset('camera');
      if (!file) return;
      setUploading(true);
      const uploaded = await uploadSupportOrProofMedia(file);
      setProofUri(file.uri);
      setProofUrl(uploaded.secureUrl);
    } catch (err) {
      Alert.alert('Upload Failed', extractApiErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }, []);

  const handleConfirmCustomerPickup = useCallback(async () => {
    if (!returnId) return;
    if (!sealIntact || !itemMatched) {
      Alert.alert(
        'Condition Verification Needed',
        'Verify returned item matches manifest and packaging condition before pickup.',
      );
      return;
    }
    try {
      await confirmPickup({
        deliveryId: returnId,
        pickupProofUrl: proofUrl || undefined,
      }).unwrap();
      await updateStatus({ deliveryId: returnId, status: 'RETURN_IN_TRANSIT' })
        .unwrap()
        .catch(() => null);
      void refetch();
      Alert.alert('Return Collected', 'Proceed to seller/warehouse drop location.');
    } catch (err) {
      Alert.alert('Pickup Error', extractApiErrorMessage(err));
    }
  }, [confirmPickup, itemMatched, proofUrl, refetch, returnId, sealIntact, updateStatus]);

  const handleCompleteHandover = useCallback(
    async (otp: string) => {
      if (!returnId) return;
      try {
        const coords = await captureCurrentCoordinates();
        await completeReturn({
          deliveryId: returnId,
          otp,
          deliveryProofUrl: proofUrl || undefined,
          gpsLat: coords?.lat,
          gpsLng: coords?.lng,
        }).unwrap();
        setOtpOpen(false);
        Alert.alert('Return Handed Over', 'Reverse delivery completed.');
        router.replace('/returns');
      } catch (err) {
        Alert.alert('Handover Failed', extractApiErrorMessage(err));
      }
    },
    [completeReturn, proofUrl, returnId, router],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader
        title="Return Pickup Flow"
        subtitle={job?.deliveryNumber || 'Reverse Logistics'}
        rightSlot={job ? <StatusPill label={job.status} /> : null}
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
      >
        <View style={layout.contentContainerStyle}>
          <SectionCard style={{ marginBottom: spacing.md }}>
            <Text style={[typography.micro, { color: colors.textMuted }]}>
              Customer Pickup Point
            </Text>
            <Text style={[typography.bodyRegular, { color: colors.textPrimary, marginTop: 2 }]}>
              {job?.pickupAddress}
            </Text>
            <View
              style={{
                height: 1,
                backgroundColor: colors.border,
                marginVertical: spacing.md,
              }}
            />
            <Text style={[typography.micro, { color: colors.textMuted }]}>
              Warehouse / Seller Return Drop
            </Text>
            <Text style={[typography.bodyRegular, { color: colors.textPrimary, marginTop: 2 }]}>
              {job?.dropAddress}
            </Text>

            <PrimaryButton
              title="Open Navigation Map"
              variant="outline"
              icon={<Navigation size={16} color={colors.textPrimary} />}
              onPress={() => router.push(`/orders/${returnId}/map` as never)}
              style={{ marginTop: spacing.md }}
            />
          </SectionCard>

          <SectionCard>
            <Text style={[typography.h3, { color: colors.textPrimary, marginBottom: spacing.md }]}>
              Step 1 · Item Condition Inspection
            </Text>
            <View style={[styles.checkRow, { marginBottom: spacing.sm }]}>
              <Text style={[typography.bodyRegular, { color: colors.textPrimary, flex: 1 }]}>
                Returned item matches product manifest
              </Text>
              <Switch
                value={itemMatched}
                onValueChange={setItemMatched}
                trackColor={{ true: colors.dutyOnline, false: colors.borderStrong }}
              />
            </View>
            <View style={[styles.checkRow, { marginBottom: spacing.sm }]}>
              <Text style={[typography.bodyRegular, { color: colors.textPrimary, flex: 1 }]}>
                Tags / accessories / box condition verified
              </Text>
              <Switch
                value={sealIntact}
                onValueChange={setSealIntact}
                trackColor={{ true: colors.dutyOnline, false: colors.borderStrong }}
              />
            </View>

            <Pressable
              disabled={uploading}
              onPress={handlePhoto}
              style={[
                styles.cameraBtn,
                {
                  gap: spacing.sm,
                  borderRadius: radius.md,
                  backgroundColor: colors.brandSky,
                  marginTop: spacing.sm,
                },
              ]}
            >
              <Camera size={18} color={colors.brandRoyal} />
              <Text style={[typography.caption, { fontWeight: '700', color: colors.brandRoyal }]}>
                {uploading ? 'Uploading photo...' : 'Capture Returned Item Photo'}
              </Text>
              {proofUrl ? <CheckCircle2 size={18} color={colors.dutyOnline} /> : null}
            </Pressable>

            {proofUri ? (
              <Image
                source={{ uri: proofUri }}
                style={[styles.preview, { borderRadius: radius.md, marginTop: spacing.md }]}
              />
            ) : null}

            <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
              <PrimaryButton
                title="Mark Return Picked Up"
                variant="secondary"
                loading={picking || updating}
                onPress={handleConfirmCustomerPickup}
              />
              <PrimaryButton
                title="Warehouse Handover OTP & Complete"
                variant="success"
                onPress={() => setOtpOpen(true)}
              />
            </View>
          </SectionCard>
        </View>
      </ScrollView>

      <OtpPinModal
        visible={otpOpen}
        title="Warehouse / Seller Handover OTP"
        subtitle="Enter the 6-digit return drop confirmation OTP."
        loading={completing}
        onClose={() => setOtpOpen(false)}
        onSubmit={(otp) => void handleCompleteHandover(otp)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  cameraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 46,
  },
  preview: { width: '100%', height: 150 },
});
