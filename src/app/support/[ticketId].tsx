import { useLocalSearchParams } from 'expo-router';
import { Paperclip, RefreshCw, Send, Star } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LoadingCardSkeleton } from '@/components/LoadingSkeleton';
import { PrimaryButton } from '@/components/PrimaryButton';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusPill } from '@/components/StatusPill';
import { pickImageAsset, uploadSupportOrProofMedia } from '@/services/cloudinaryUpload';
import {
  useGetSupportTicketDetailQuery,
  useReopenSupportTicketMutation,
  useReplySupportTicketMutation,
  useSubmitSupportCsatMutation,
} from '@/store/deliveryApi';
import { RADIUS, SHOPIXO_COLORS, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { extractApiErrorMessage, formatDateTime } from '@/utils/formatters';

export default function SupportTicketDetailScreen() {
  const { ticketId } = useLocalSearchParams<{ ticketId: string }>();
  const {
    data: ticket,
    isLoading,
    isFetching,
    refetch,
  } = useGetSupportTicketDetailQuery(ticketId || '', { skip: !ticketId });

  const [replyTicket, { isLoading: replying }] = useReplySupportTicketMutation();
  const [reopenTicket, { isLoading: reopening }] = useReopenSupportTicketMutation();
  const [submitCsat] = useSubmitSupportCsatMutation();

  const [replyText, setReplyText] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);

  const handleAttach = async () => {
    try {
      const file = await pickImageAsset('gallery');
      if (!file) return;
      const uploaded = await uploadSupportOrProofMedia(file);
      setAttachments((prev) => [...prev, uploaded.secureUrl]);
    } catch (err) {
      Alert.alert('Upload Failed', extractApiErrorMessage(err));
    }
  };

  const handleSendReply = async () => {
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
  };

  const handleRate = async (rating: number) => {
    if (!ticketId) return;
    try {
      await submitCsat({ id: ticketId, rating }).unwrap();
      Alert.alert('Thank You', 'Support feedback submitted.');
      void refetch();
    } catch (err) {
      Alert.alert('Feedback Error', extractApiErrorMessage(err));
    }
  };

  const isClosed = ticket?.status === 'CLOSED' || ticket?.status === 'RESOLVED';

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: SHOPIXO_COLORS.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader
        title={ticket?.ticketNumber || 'Support Chat'}
        subtitle={ticket?.category}
        dark
        rightSlot={ticket ? <StatusPill label={ticket.status} /> : null}
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} />
        }
      >
        {isLoading || !ticket ? (
          <LoadingCardSkeleton count={3} />
        ) : (
          <>
            <SectionCard style={{ marginBottom: SPACING.md }}>
              <Text style={styles.subject}>{ticket.subject}</Text>
              <Text style={styles.meta}>
                Updated {formatDateTime(ticket.updatedAt)} · Priority {ticket.priority}
              </Text>
            </SectionCard>

            <View style={{ gap: SPACING.sm, marginBottom: SPACING.lg }}>
              {(ticket.messages || []).map((msg, idx) => {
                const isPartner =
                  msg.senderRole === 'DELIVERY_PARTNER' || msg.senderRole === 'USER';
                return (
                  <View
                    key={msg._id || idx}
                    style={[
                      styles.bubble,
                      isPartner ? styles.bubbleMine : styles.bubbleAgent,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sender,
                        isPartner && { color: 'rgba(255,255,255,0.75)' },
                      ]}
                    >
                      {msg.senderName || msg.senderRole} · {formatDateTime(msg.createdAt)}
                    </Text>
                    <Text
                      style={[
                        styles.msgBody,
                        isPartner && { color: SHOPIXO_COLORS.white },
                      ]}
                    >
                      {msg.body}
                    </Text>
                  </View>
                );
              })}
            </View>

            {isClosed ? (
              <SectionCard style={{ marginBottom: SPACING.lg }}>
                <Text style={styles.csatTitle}>Rate Support Resolution</Text>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Pressable key={star} onPress={() => void handleRate(star)}>
                      <Star
                        size={28}
                        color={SHOPIXO_COLORS.accentAmber}
                        fill={
                          (ticket.csatRating || 0) >= star
                            ? SHOPIXO_COLORS.accentAmber
                            : 'transparent'
                        }
                      />
                    </Pressable>
                  ))}
                </View>
                <PrimaryButton
                  title="Reopen Ticket"
                  variant="outline"
                  icon={<RefreshCw size={16} color={SHOPIXO_COLORS.brandNavy} />}
                  loading={reopening}
                  onPress={() =>
                    void reopenTicket({ id: ticket._id, reason: 'Follow-up needed' })
                  }
                  style={{ marginTop: SPACING.md }}
                />
              </SectionCard>
            ) : null}
          </>
        )}
      </ScrollView>

      {!isClosed ? (
        <View style={styles.composer}>
          <Pressable onPress={() => void handleAttach()} style={styles.composerIconBtn}>
            <Paperclip size={18} color={SHOPIXO_COLORS.brandNavy} />
          </Pressable>
          <TextInput
            value={replyText}
            onChangeText={setReplyText}
            placeholder="Write reply to Delivery Support..."
            style={styles.composerInput}
          />
          <Pressable
            disabled={replying}
            onPress={() => void handleSendReply()}
            style={styles.sendBtn}
          >
            <Send size={18} color={SHOPIXO_COLORS.white} />
          </Pressable>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  subject: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary },
  meta: { ...TYPOGRAPHY.caption, color: SHOPIXO_COLORS.textMuted, marginTop: 4 },
  bubble: {
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    maxWidth: '88%',
  },
  bubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: SHOPIXO_COLORS.brandNavy,
  },
  bubbleAgent: {
    alignSelf: 'flex-start',
    backgroundColor: SHOPIXO_COLORS.surface,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.border,
  },
  sender: { ...TYPOGRAPHY.micro, color: SHOPIXO_COLORS.textMuted, marginBottom: 4 },
  msgBody: { ...TYPOGRAPHY.bodyRegular, color: SHOPIXO_COLORS.textPrimary },
  csatTitle: { ...TYPOGRAPHY.h3, color: SHOPIXO_COLORS.textPrimary, textAlign: 'center' },
  starsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: SPACING.md,
    marginTop: SPACING.md,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    backgroundColor: SHOPIXO_COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: SHOPIXO_COLORS.border,
  },
  composerIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: SHOPIXO_COLORS.brandSky,
    justifyContent: 'center',
    alignItems: 'center',
  },
  composerInput: {
    flex: 1,
    height: 42,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: SHOPIXO_COLORS.borderStrong,
    backgroundColor: SHOPIXO_COLORS.background,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.bodyRegular,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: SHOPIXO_COLORS.brandRoyal,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
