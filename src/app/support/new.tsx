import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { ImagePlus, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { useToast } from '@/components/common/ToastHost';
import { useGetMyOrdersQuery } from '@/features/orders/orderApi';
import {
  useGetSignedUploadParamsMutation,
  uploadFileWithSignedParams,
} from '@/features/returns/returnApi';
import { useCreateSupportTicketMutation } from '@/features/support/supportApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage } from '@/utils/formatters';

const TICKET_CATEGORIES = ['ORDER', 'PAYMENT', 'RETURN', 'DELIVERY', 'ACCOUNT', 'GENERAL'] as const;
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;

export default function NewSupportTicketScreen() {
  const params = useLocalSearchParams<{ category?: string; orderId?: string }>();
  const { colors, radii } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();

  const [category, setCategory] = useState(
    (params.category && TICKET_CATEGORIES.includes(params.category as (typeof TICKET_CATEGORIES)[number])
      ? params.category
      : 'ORDER') as string,
  );
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [orderId, setOrderId] = useState(String(params.orderId || ''));
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  const ordersQuery = useGetMyOrdersQuery();
  const [getSignedUpload] = useGetSignedUploadParamsMutation();
  const [createTicket, { isLoading: creating }] = useCreateSupportTicketMutation();

  const handleAttachPhoto = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('Photo library access is needed to attach screenshots.', 'error');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      setUploading(true);
      const mimeType = asset.mimeType || 'image/jpeg';
      const signed = await getSignedUpload({
        subFolder: 'customer-support',
        visibility: 'PUBLIC',
        mimeType,
        sizeBytes: asset.fileSize && asset.fileSize > 0 ? asset.fileSize : 400000,
      }).unwrap();
      const secureUrl = await uploadFileWithSignedParams(signed, {
        uri: asset.uri,
        name: asset.fileName || `ticket-${Date.now()}.jpg`,
        mimeType,
      });
      setAttachments((prev) => [...prev, secureUrl]);
      showToast('Screenshot uploaded!', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Attachment upload failed.'), 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    if (subject.trim().length < 4) {
      showToast('Enter a clear ticket subject.', 'error');
      return;
    }
    if (description.trim().length < 10) {
      showToast('Provide at least 10 characters describing the issue.', 'error');
      return;
    }

    try {
      const created = await createTicket({
        category,
        priority,
        orderId: orderId.trim() || undefined,
        subject: subject.trim(),
        description: description.trim(),
        attachments: attachments.length > 0 ? attachments : undefined,
      }).unwrap();
      showToast(`Ticket ${created.ticketNumber} created!`, 'success');
      router.replace({ pathname: '/support/[id]', params: { id: created._id } });
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Failed to submit support ticket.'), 'error');
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Create Support Ticket" subtitle="Attach screenshots & link an order" />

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
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>CATEGORY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {TICKET_CATEGORIES.map((c) => {
                const active = category === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[
                      styles.chip,
                      { backgroundColor: active ? colors.primary : colors.surfaceMuted, borderRadius: radii.pill },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                      {c}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={[styles.label, { color: colors.textSecondary }]}>PRIORITY</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {PRIORITIES.map((p) => {
                const active = priority === p;
                return (
                  <Pressable
                    key={p}
                    onPress={() => setPriority(p)}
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
                    <Text style={{ color: active ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '700' }}>
                      {p}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {(ordersQuery.data || []).length > 0 ? (
              <View style={{ gap: 6 }}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>
                  LINK ORDER (OPTIONAL)
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {(ordersQuery.data || []).slice(0, 6).map((ord) => {
                    const active = orderId === ord.id;
                    return (
                      <Pressable
                        key={ord.id}
                        onPress={() => setOrderId(active ? '' : ord.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.primarySoft : colors.surfaceMuted,
                            borderColor: active ? colors.primary : colors.border,
                            borderWidth: 1,
                            borderRadius: radii.md,
                          },
                        ]}
                      >
                        <Text style={{ color: active ? colors.primary : colors.text, fontSize: 12, fontWeight: '700' }}>
                          #{ord.orderNumber}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            <ShopixoInput label="Subject *" value={subject} onChangeText={setSubject} placeholder="Brief summary of the issue" />
            <ShopixoInput
              label="Description *"
              value={description}
              onChangeText={setDescription}
              placeholder="Explain exact order, item, or payment details..."
              multiline
              numberOfLines={4}
              style={{ minHeight: 92, textAlignVertical: 'top' }}
            />

            <ShopixoButton
              title="Attach Screenshot (Cloudinary)"
              variant="soft"
              size="sm"
              loading={uploading}
              icon={<ImagePlus size={15} color={colors.primary} />}
              onPress={() => void handleAttachPhoto()}
            />

            {attachments.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {attachments.map((url) => (
                  <View key={url} style={{ position: 'relative' }}>
                    <Image source={{ uri: url }} style={{ width: 64, height: 64, borderRadius: 10 }} />
                    <Pressable
                      onPress={() => setAttachments((prev) => prev.filter((u) => u !== url))}
                      style={[styles.rmBtn, { backgroundColor: colors.danger }]}
                    >
                      <Trash2 size={11} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}

            <ShopixoButton
              title="Submit Support Ticket"
              size="lg"
              fullWidth
              loading={creating}
              onPress={() => void handleSubmit()}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16 },
  card: { borderWidth: 1, padding: 16, gap: 12 },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  chip: { paddingHorizontal: 12, paddingVertical: 8 },
  rmBtn: {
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
