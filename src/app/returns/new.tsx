import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { Camera, ImagePlus, ShieldCheck, Trash2 } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { BadgePill, EmptyStateView } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import { RETURN_REASON_OPTIONS } from '@/constants/nepal';
import { useGetAddressesQuery } from '@/features/addresses/addressApi';
import { useGetPublicProductDetailQuery } from '@/features/catalog/catalogApi';
import { useGetMyOrdersQuery } from '@/features/orders/orderApi';
import {
  useCreateReplacementRequestMutation,
  useGetReturnPoliciesQuery,
  useGetSignedUploadParamsMutation,
  useSubmitReturnRequestMutation,
  uploadFileWithSignedParams,
} from '@/features/returns/returnApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import type { OrderItemRecord } from '@/types/api';
import { extractApiErrorMessage, formatNPR } from '@/utils/formatters';

export default function NewReturnOrExchangeScreen() {
  const params = useLocalSearchParams<{ orderId?: string; suborderId?: string }>();
  const { colors, radii } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();

  const ordersQuery = useGetMyOrdersQuery();
  const addressesQuery = useGetAddressesQuery();
  const policiesQuery = useGetReturnPoliciesQuery();
  const [getSignedUpload] = useGetSignedUploadParamsMutation();
  const [submitReturn, { isLoading: submittingReturn }] = useSubmitReturnRequestMutation();
  const [createReplacement, { isLoading: submittingReplace }] =
    useCreateReplacementRequestMutation();

  const deliveredEntries = useMemo(() => {
    const out: {
      orderId: string;
      orderNumber: string;
      suborderId: string;
      item: OrderItemRecord;
    }[] = [];
    for (const order of ordersQuery.data || []) {
      for (const sub of order.suborders || []) {
        if ((sub.status || '').toUpperCase() === 'DELIVERED') {
          for (const item of sub.items || []) {
            out.push({
              orderId: order.id,
              orderNumber: order.orderNumber,
              suborderId: sub.id,
              item,
            });
          }
        }
      }
    }
    return out;
  }, [ordersQuery.data]);

  const [selectedSuborderId, setSelectedSuborderId] = useState(String(params.suborderId || ''));
  const [selectedItemId, setSelectedItemId] = useState('');
  const [resolutionType, setResolutionType] = useState<'REFUND' | 'REPLACEMENT' | 'EXCHANGE'>(
    'REFUND',
  );
  const [refundPreference, setRefundPreference] = useState<'ORIGINAL_METHOD' | 'WALLET'>(
    'ORIGINAL_METHOD',
  );
  const [reason, setReason] = useState<string>(RETURN_REASON_OPTIONS[0]);
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [targetVariantId, setTargetVariantId] = useState('');
  const [selectedPickupAddrId] = useState('');
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const activeEntry = useMemo(
    () =>
      deliveredEntries.find(
        (e) =>
          e.suborderId === selectedSuborderId &&
          (!selectedItemId || e.item.id === selectedItemId),
      ) || deliveredEntries[0],
    [deliveredEntries, selectedSuborderId, selectedItemId],
  );

  const productDetailQuery = useGetPublicProductDetailQuery(
    activeEntry?.item?.productId || '',
    { skip: !activeEntry?.item?.productId },
  );

  const availableVariants = useMemo(
    () =>
      (productDetailQuery.data?.variants || []).filter(
        (v) => v.status === 'ACTIVE' && v.isAvailable,
      ),
    [productDetailQuery.data],
  );

  const defaultAddr = useMemo(() => {
    const list = addressesQuery.data || [];
    return list.find((a) => a.isDefault) || list[0];
  }, [addressesQuery.data]);

  const effectivePickupAddrId = selectedPickupAddrId || defaultAddr?._id || '';
  const effectiveTargetVariantId =
    targetVariantId ||
    (resolutionType === 'EXCHANGE'
      ? availableVariants.find((v) => v._id !== activeEntry?.item?.variantId)?._id
      : '') ||
    '';

  const policy = (policiesQuery.data || []).find((p) => p.isActive);

  const handlePickEvidence = async (fromCamera: boolean) => {
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showToast('Camera permission is needed to take photo evidence.', 'error');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          showToast('Photo library permission is needed to attach evidence.', 'error');
          return;
        }
      }

      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images', 'videos'],
            quality: 0.8,
          });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setUploadingMedia(true);

      const mimeType = asset.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg');
      const fileSize = asset.fileSize && asset.fileSize > 0 ? asset.fileSize : 512000;
      const signed = await getSignedUpload({
        subFolder: 'customer-returns',
        visibility: 'PUBLIC',
        mimeType,
        sizeBytes: fileSize,
      }).unwrap();

      const uploadedUrl = await uploadFileWithSignedParams(signed, {
        uri: asset.uri,
        name: asset.fileName || `evidence-${Date.now()}.${mimeType.includes('video') ? 'mp4' : 'jpg'}`,
        mimeType,
      });

      setEvidenceUrls((prev) => [...prev, uploadedUrl]);
      showToast('Evidence uploaded securely!', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Could not upload evidence media.'), 'error');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSubmit = async () => {
    if (!activeEntry) return;
    const qty = Math.max(1, Number.parseInt(quantity, 10) || 1);
    const pickupAddress = (addressesQuery.data || []).find((a) => a._id === effectivePickupAddrId);

    if (resolutionType === 'EXCHANGE' && !effectiveTargetVariantId) {
      showToast('Select the target variant you want to exchange for.', 'error');
      return;
    }

    try {
      if (resolutionType === 'REFUND') {
        await submitReturn({
          suborderId: activeEntry.suborderId,
          orderItemId: activeEntry.item.id,
          quantity: qty,
          reason,
          description: description.trim() || undefined,
          evidenceUrls: evidenceUrls.length > 0 ? evidenceUrls : undefined,
          resolutionType: 'REFUND',
          refundPreference,
          pickupAddressJson: pickupAddress
            ? (pickupAddress as unknown as Record<string, unknown>)
            : undefined,
        }).unwrap();
      } else {
        const retRes = await submitReturn({
          suborderId: activeEntry.suborderId,
          orderItemId: activeEntry.item.id,
          quantity: qty,
          reason,
          description: description.trim() || undefined,
          evidenceUrls: evidenceUrls.length > 0 ? evidenceUrls : undefined,
          resolutionType,
          refundPreference,
          targetVariantId:
            resolutionType === 'EXCHANGE'
              ? effectiveTargetVariantId
              : activeEntry.item.variantId || effectiveTargetVariantId || undefined,
          pickupAddressJson: pickupAddress
            ? (pickupAddress as unknown as Record<string, unknown>)
            : undefined,
        }).unwrap();

        if (!retRes.replacementRequest && (effectiveTargetVariantId || activeEntry.item.variantId)) {
          await createReplacement({
            returnRequestId: retRes.returnRequest.id,
            suborderId: activeEntry.suborderId,
            orderItemId: activeEntry.item.id,
            requestType: resolutionType,
            originalVariantId: activeEntry.item.variantId || '',
            targetVariantId: effectiveTargetVariantId || activeEntry.item.variantId || '',
            quantity: qty,
            reason,
          }).unwrap();
        }
      }

      showToast(`${resolutionType} request submitted!`, 'success');
      router.replace('/returns');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Failed to submit return request.'), 'error');
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Request Return / Exchange" subtitle="Reverse pickup & refund resolution" />

      {deliveredEntries.length === 0 && !ordersQuery.isLoading ? (
        <View style={{ padding: 18 }}>
          <EmptyStateView
            icon={<ShieldCheck size={24} color={colors.primary} />}
            title="No delivered items eligible"
            message="Only delivered orders can be submitted for return, replacement, or variant exchange."
            actionLabel="Back to Orders"
            onAction={() => router.back()}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingBottom: Math.max(insets.bottom, 28) },
          ]}
        >
          {policy ? (
            <View style={[styles.policyBox, { backgroundColor: colors.primarySoft, borderRadius: radii.md }]}>
              <Text style={{ color: colors.primaryDark, fontSize: 12.5, fontWeight: '800' }}>
                Active Policy: {policy.returnWindowDays}-day return window ·{' '}
                {policy.evidenceRequired ? 'Photo/Video evidence required' : 'Evidence optional'}
              </Text>
              {policy.exclusionsNote ? (
                <Text style={{ color: colors.primaryDark, fontSize: 11.5 }}>{policy.exclusionsNote}</Text>
              ) : null}
            </View>
          ) : null}

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
            <Text style={[styles.label, { color: colors.text }]}>1. Select Delivered Item</Text>
            {deliveredEntries.map((entry) => {
              const active =
                activeEntry?.suborderId === entry.suborderId && activeEntry?.item.id === entry.item.id;
              return (
                <Pressable
                  key={`${entry.suborderId}-${entry.item.id}`}
                  onPress={() => {
                    setSelectedSuborderId(entry.suborderId);
                    setSelectedItemId(entry.item.id);
                    setTargetVariantId('');
                  }}
                  style={[
                    styles.choiceBox,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
                      borderColor: active ? colors.primary : colors.border,
                      borderRadius: radii.md,
                    },
                  ]}
                >
                  <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '700' }}>
                    {entry.item.productTitle}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11.5 }}>
                    Order #{entry.orderNumber} · {entry.item.variantLabel || 'Standard'} · Qty{' '}
                    {entry.item.quantity} · {formatNPR(entry.item.unitSellingPrice)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
            <Text style={[styles.label, { color: colors.text }]}>2. Preferred Resolution</Text>
            <View style={styles.rowGap}>
              {(['REFUND', 'REPLACEMENT', 'EXCHANGE'] as const).map((type) => {
                const active = resolutionType === type;
                return (
                  <Pressable
                    key={type}
                    onPress={() => setResolutionType(type)}
                    style={[
                      styles.pillChoice,
                      {
                        flex: 1,
                        backgroundColor: active ? colors.primary : colors.surfaceMuted,
                        borderRadius: radii.md,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : colors.text,
                        fontSize: 12,
                        fontWeight: '800',
                      }}
                    >
                      {type}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {resolutionType === 'REFUND' ? (
              <View style={styles.rowGap}>
                {(['ORIGINAL_METHOD', 'WALLET'] as const).map((pref) => {
                  const active = refundPreference === pref;
                  return (
                    <Pressable
                      key={pref}
                      onPress={() => setRefundPreference(pref)}
                      style={[
                        styles.pillChoice,
                        {
                          flex: 1,
                          backgroundColor: active ? colors.successSoft : colors.surfaceMuted,
                          borderColor: active ? colors.success : colors.border,
                          borderWidth: 1,
                          borderRadius: radii.md,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? colors.success : colors.textSecondary,
                          fontSize: 11.5,
                          fontWeight: '700',
                        }}
                      >
                        {pref === 'ORIGINAL_METHOD' ? 'Original Payment' : 'Marketplace Wallet'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {resolutionType === 'EXCHANGE' && availableVariants.length > 0 ? (
              <View style={{ gap: 6 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Target Variant for Exchange (Price diff calculated by backend)
                </Text>
                {availableVariants.map((v) => {
                  const active = effectiveTargetVariantId === v._id;
                  return (
                    <Pressable
                      key={v._id}
                      onPress={() => setTargetVariantId(v._id)}
                      style={[
                        styles.choiceBox,
                        {
                          backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
                          borderColor: active ? colors.primary : colors.border,
                          borderRadius: radii.sm,
                        },
                      ]}
                    >
                      <View style={styles.rowBetween}>
                        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12.5 }}>
                          {v.variantName}
                        </Text>
                        <BadgePill label={formatNPR(v.discountPrice || v.sellingPrice)} tone="primary" />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
            <Text style={[styles.label, { color: colors.text }]}>3. Reason &amp; Evidence Photos</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {RETURN_REASON_OPTIONS.map((opt) => {
                const active = reason === opt;
                return (
                  <Pressable
                    key={opt}
                    onPress={() => setReason(opt)}
                    style={[
                      styles.reasonChip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceMuted,
                        borderRadius: radii.pill,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                      {opt}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <ShopixoInput
              label="Quantity"
              value={quantity}
              onChangeText={setQuantity}
              keyboardType="number-pad"
            />
            <ShopixoInput
              label="Issue Description"
              value={description}
              onChangeText={setDescription}
              placeholder="Explain packaging damage, wrong variant, or missing item..."
              multiline
              numberOfLines={3}
              style={{ minHeight: 74, textAlignVertical: 'top' }}
            />

            <View style={styles.rowGap}>
              <ShopixoButton
                title="Gallery Photo/Video"
                variant="soft"
                size="sm"
                loading={uploadingMedia}
                icon={<ImagePlus size={15} color={colors.primary} />}
                style={{ flex: 1 }}
                onPress={() => void handlePickEvidence(false)}
              />
              <ShopixoButton
                title="Take Photo"
                variant="outline"
                size="sm"
                loading={uploadingMedia}
                icon={<Camera size={15} color={colors.text} />}
                style={{ flex: 1 }}
                onPress={() => void handlePickEvidence(true)}
              />
            </View>

            {evidenceUrls.length > 0 ? (
              <View style={styles.evidenceRow}>
                {evidenceUrls.map((url) => (
                  <View key={url} style={styles.evidenceThumbWrap}>
                    <Image source={{ uri: url }} style={styles.evidenceThumb} contentFit="cover" />
                    <Pressable
                      onPress={() => setEvidenceUrls((prev) => prev.filter((u) => u !== url))}
                      style={[styles.removeMediaBtn, { backgroundColor: colors.danger }]}
                    >
                      <Trash2 size={11} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          <ShopixoButton
            title="Submit Return / Exchange Request"
            size="lg"
            fullWidth
            loading={submittingReturn || submittingReplace}
            disabled={!activeEntry}
            onPress={() => void handleSubmit()}
          />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 14 },
  policyBox: { padding: 12, gap: 4 },
  card: { borderWidth: 1, padding: 14, gap: 12 },
  label: { fontSize: 14.5, fontWeight: '800' },
  choiceBox: { borderWidth: 1, padding: 12, gap: 3 },
  rowGap: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pillChoice: { paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center' },
  reasonChip: { paddingHorizontal: 13, paddingVertical: 8 },
  evidenceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  evidenceThumbWrap: { position: 'relative' },
  evidenceThumb: { width: 68, height: 68, borderRadius: 10 },
  removeMediaBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
