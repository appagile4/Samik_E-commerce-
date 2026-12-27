import { useLocalSearchParams } from 'expo-router';
import { Paperclip, RefreshCw, Send, Star } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { useManualRefresh } from '@/hooks/useManualRefresh';
import { pickImageAsset, uploadSupportOrProofMedia } from '@/services/cloudinaryUpload';
import {
  useGetSupportTicketDetailQuery,
  useReopenSupportTicketMutation,
  useReplySupportTicketMutation,
  useSubmitSupportCsatMutation,
} from '@/store/deliveryApi';
import { KEYBOARD_BEHAVIOR, useAppTheme } from '@/theme/useAppTheme';
import { extractApiErrorMessage, formatDateTime } from '@/utils/formatters';

export default function SupportTicketDetailScreen() {
  const { ticketId } = useLocalSearchParams<{ ticketId: string }>();
  const insets = useSafeAreaInsets();
  const { colors, radius, spacing, typography, layout } = useAppTheme();

  const {
    data: ticket,
    isLoading,
    refetch,
  } = useGetSupportTicketDetailQuery(ticketId || '', { skip: !ticketId });

  const { refreshing, onRefresh } = useManualRefresh(refetch);

  const [replyTicket, { isLoading: replying }] = useReplySupportTicketMutation();
  const [reopenTicket, { isLoading: reopening }] = useReopenSupportTicketMutation();
  const [submitCsat] = useSubmitSupportCsatMutation();

  const [replyText, setReplyText] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);

  const handleAttach = useCallback(async () => {
    try {
      const file = await pickImageAsset('gallery');
      if (!file) return;
      const uploaded = await uploadSupportOrProofMedia(file);
      setAttachments((prev) => [...prev, uploaded.secureUrl]);
    } catch (err) {
      Alert.alert('Upload Failed', extractApiErrorMessage(err));
    }
  }, []);

  const handleSendReply = useCallback(async () => {
    if (!ticketId || (!replyText.trim() && attachments.length === 0)) return;
    try {
      await replyTicket({
        id: ticketId,
        body: replyText.trim() || 'Attached supporting file',
        attachments: attachments.length > 0 ? attachments : undefined,
      }).unwrap();
      setReplyText('');
      setAttachments([]);
      void refetch();
    } catch (err) {
      Alert.alert('Reply Error', extractApiErrorMessage(err));
    }
  }, [attachments, refetch, replyText, replyTicket, ticketId]);

  const handleRate = useCallback(
    async (rating: number) => {
      if (!ticketId) return;
      try {
        await submitCsat({ id: ticketId, rating }).unwrap();
        Alert.alert('Thank You', 'Support feedback submitted.');
        void refetch();
      } catch (err) {
        Alert.alert('Feedback Error', extractApiErrorMessage(err));
      }
    },
    [refetch, submitCsat, ticketId],
  );

  const isClosed = ticket?.status === 'CLOSED' || ticket?.status === 'RESOLVED';

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={KEYBOARD_BEHAVIOR}
    >
      <ScreenHeader
        title={ticket?.ticketNumber || 'Support Chat'}
        subtitle={ticket?.category}
        rightSlot={ticket ? <StatusPill label={ticket.status} /> : null}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: layout.horizontalPadding,
          paddingTop: spacing.lg,
          paddingBottom: spacing.xxxl,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brandRoyal}
          />
        }
      >
        <View style={layout.contentContainerStyle}>
          {isLoading && !ticket ? (
            <LoadingCardSkeleton count={3} />
          ) : !ticket ? (
            <SectionCard>
              <Text style={[typography.bodyRegular, { color: colors.textSecondary }]}>
                Support ticket details unavailable.
              </Text>
            </SectionCard>
          ) : (
            <>
              <SectionCard style={{ marginBottom: spacing.md }}>
                <Text style={[typography.h3, { color: colors.textPrimary }]}>
                  {ticket.subject}
                </Text>
                <Text style={[typography.caption, { color: colors.textMuted, marginTop: 4 }]}>
                  Updated {formatDateTime(ticket.updatedAt)} · Priority {ticket.priority}
                </Text>
              </SectionCard>

              <View style={{ gap: spacing.sm, marginBottom: spacing.lg }}>
                {(ticket.messages || []).map((msg, idx) => {
                  const isPartner =
                    msg.senderRole === 'DELIVERY_PARTNER' || msg.senderRole === 'USER';
                  return (
                    <View
                      key={msg._id || idx}
                      style={[
                        styles.bubble,
                        { borderRadius: radius.lg, padding: spacing.md },
                        isPartner
                          ? { alignSelf: 'flex-end', backgroundColor: colors.brandNavy }
                          : {
                              alignSelf: 'flex-start',
                              backgroundColor: colors.surface,
                              borderWidth: 1,
                              borderColor: colors.border,
                            },
                      ]}
                    >
                      <Text
                        style={[
                          typography.micro,
                          {
                            color: isPartner ? 'rgba(255,255,255,0.75)' : colors.textMuted,
                            marginBottom: 4,
                          },
                        ]}
                      >
                        {msg.senderName || msg.senderRole} · {formatDateTime(msg.createdAt)}
                      </Text>
                      <Text
                        style={[
                          typography.bodyRegular,
                          { color: isPartner ? colors.white : colors.textPrimary },
                        ]}
                      >
                        {msg.body}
                      </Text>
                    </View>
                  );
                })}
              </View>

              {isClosed ? (
                <SectionCard style={{ marginBottom: spacing.lg }}>
                  <Text
                    style={[typography.h3, { color: colors.textPrimary, textAlign: 'center' }]}
                  >
                    Rate Support Resolution
                  </Text>
                  <View style={[styles.starsRow, { gap: spacing.md, marginTop: spacing.md }]}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Pressable key={star} onPress={() => void handleRate(star)}>
                        <Star
                          size={28}
                          color={colors.accentAmber}
                          fill={
                            (ticket.csatRating || 0) >= star
                              ? colors.accentAmber
                              : 'transparent'
                          }
                        />
                      </Pressable>
                    ))}
                  </View>
                  <PrimaryButton
                    title="Reopen Ticket"
                    variant="outline"
                    icon={<RefreshCw size={16} color={colors.textPrimary} />}
                    loading={reopening}
                    onPress={() =>
                      void reopenTicket({ id: ticket._id, reason: 'Follow-up needed' })
                    }
                    style={{ marginTop: spacing.md }}
                  />
                </SectionCard>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>

      {!isClosed ? (
        <View
          style={[
            styles.composer,
            {
              gap: spacing.sm,
              paddingHorizontal: layout.horizontalPadding,
              paddingTop: spacing.md,
              paddingBottom: Math.max(spacing.md, insets.bottom),
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
            },
          ]}
        >
          <View style={[layout.contentContainerStyle, styles.composerInner, { gap: spacing.sm }]}>
            <Pressable
              onPress={handleAttach}
              style={[styles.composerIconBtn, { backgroundColor: colors.brandSky }]}
            >
              <Paperclip size={18} color={colors.brandRoyal} />
            </Pressable>
            <TextInput
              value={replyText}
              onChangeText={setReplyText}
              placeholder="Write reply to Delivery Support..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.composerInput,
                typography.bodyRegular,
                {
                  borderRadius: radius.md,
                  borderColor: colors.borderStrong,
                  backgroundColor: colors.background,
                  paddingHorizontal: spacing.md,
                  color: colors.textPrimary,
                },
              ]}
            />
            <Pressable
              disabled={replying}
              onPress={handleSendReply}
              style={[styles.sendBtn, { backgroundColor: colors.brandRoyal }]}
            >
              <Send size={18} color={colors.white} />
            </Pressable>
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  bubble: { maxWidth: '88%' },
  starsRow: { flexDirection: 'row', justifyContent: 'center' },
  composer: { borderTopWidth: 1 },
  composerInner: { flexDirection: 'row', alignItems: 'center' },
  composerIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  composerInput: { flex: 1, height: 42, borderWidth: 1 },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
