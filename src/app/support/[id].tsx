import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { Send } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { BadgePill, ErrorStateView } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import { OrderCardSkeleton } from '@/components/skeletons/ShimmerBox';
import {
  useGetSupportTicketByIdQuery,
  useRateCustomerTicketMutation,
  useReopenCustomerTicketMutation,
  useReplySupportTicketMutation,
} from '@/features/support/supportApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage, formatDateTime, formatStatusLabel } from '@/utils/formatters';

export default function SupportTicketDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ticketId = String(id || '');
  const { colors, radii } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const [replyBody, setReplyBody] = useState('');

  const ticketQuery = useGetSupportTicketByIdQuery(ticketId, { skip: !ticketId });
  const [sendReply, { isLoading: sending }] = useReplySupportTicketMutation();
  const [reopenTicket, { isLoading: reopening }] = useReopenCustomerTicketMutation();
  const [rateTicket, { isLoading: ratingBusy }] = useRateCustomerTicketMutation();
  const ticket = ticketQuery.data;

  const handleSend = async () => {
    if (replyBody.trim().length < 2) {
      showToast('Enter a reply message.', 'error');
      return;
    }
    try {
      await sendReply({ ticketId, body: replyBody.trim() }).unwrap();
      setReplyBody('');
      showToast('Reply sent!', 'success');
    } catch (err) {
      showToast(extractApiErrorMessage(err, 'Could not send reply.'), 'error');
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader
        title={ticket?.ticketNumber || 'Support Ticket'}
        subtitle={ticket ? `${ticket.category} · ${formatStatusLabel(ticket.status)}` : undefined}
      />

      {ticketQuery.isLoading ? (
        <View style={{ padding: 16 }}>
          <OrderCardSkeleton />
        </View>
      ) : ticketQuery.isError || !ticket ? (
        <View style={{ padding: 16 }}>
          <ErrorStateView
            message={extractApiErrorMessage(ticketQuery.error)}
            onRetry={() => void ticketQuery.refetch()}
          />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scroll}
            refreshControl={
              <RefreshControl
                refreshing={ticketQuery.isFetching}
                onRefresh={() => void ticketQuery.refetch()}
              />
            }
          >
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
              ]}
            >
              <View style={styles.rowBetween}>
                <BadgePill label={ticket.priority} tone="primary" />
                <BadgePill label={formatStatusLabel(ticket.status)} tone="warning" />
              </View>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>
                {ticket.subject}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13.5, lineHeight: 20 }}>
                {ticket.description}
              </Text>
              {ticket.attachments?.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {ticket.attachments.map((uri) => (
                    <Image key={uri} source={{ uri }} style={{ width: 68, height: 68, borderRadius: 10 }} />
                  ))}
                </View>
              ) : null}
              {ticket.slaDueAt ? (
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                  SLA target: {formatDateTime(ticket.slaDueAt)}
                </Text>
              ) : null}
            </View>

            <Text style={{ color: colors.text, fontSize: 14.5, fontWeight: '800' }}>
              Conversation Thread
            </Text>

            {(ticket.messages || []).length === 0 ? (
              <Text style={{ color: colors.textMuted, fontSize: 12.5 }}>
                No replies yet. Our support staff will respond to this ticket shortly.
              </Text>
            ) : (
              (ticket.messages || []).map((msg, idx) => {
                const isMe = (msg.senderRole || '').toUpperCase() === 'CUSTOMER';
                return (
                  <View
                    key={`${msg.createdAt}-${idx}`}
                    style={[
                      styles.msgBubble,
                      {
                        backgroundColor: isMe ? colors.primarySoft : colors.surface,
                        borderColor: isMe ? colors.primary : colors.border,
                        borderRadius: radii.md,
                        alignSelf: isMe ? 'flex-end' : 'flex-start',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: isMe ? colors.primary : colors.textSecondary,
                        fontSize: 11,
                        fontWeight: '800',
                      }}
                    >
                      {isMe ? 'You' : msg.senderRole || 'Shopixo Support'}
                    </Text>
                    <Text style={{ color: colors.text, fontSize: 13.5, lineHeight: 19 }}>
                      {msg.body}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 10.5 }}>
                      {formatDateTime(msg.createdAt)}
                    </Text>
                  </View>
                );
              })
            )}

            {(ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
                ]}
              >
                <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: '800' }}>
                  Need Further Help or Want to Rate Support?
                </Text>
                <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
                  <ShopixoButton
                    title="Reopen Ticket"
                    size="sm"
                    variant="outline"
                    loading={reopening}
                    onPress={async () => {
                      try {
                        await reopenTicket({ ticketId, reason: 'Follow-up needed from mobile app' }).unwrap();
                        showToast('Ticket reopened cleanly!', 'success');
                      } catch (err) {
                        showToast(extractApiErrorMessage(err, 'Could not reopen ticket.'), 'error');
                      }
                    }}
                  />
                  <ShopixoButton
                    title="Rate 5★ Helpful"
                    size="sm"
                    variant="primary"
                    loading={ratingBusy}
                    onPress={async () => {
                      try {
                        await rateTicket({ ticketId, rating: 5 }).unwrap();
                        showToast('Thank you for your feedback!', 'success');
                      } catch (err) {
                        showToast(extractApiErrorMessage(err, 'Rating submission failed.'), 'error');
                      }
                    }}
                  />
                </View>
              </View>
            ) : null}
          </ScrollView>

          <View
            style={[
              styles.replyBar,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.border,
                paddingBottom: Math.max(insets.bottom, 10),
              },
            ]}
          >
            <ShopixoInput
              value={replyBody}
              onChangeText={setReplyBody}
              placeholder="Write a message..."
              containerStyle={{ flex: 1 }}
            />
            <ShopixoButton
              title="Send"
              size="md"
              loading={sending}
              icon={<Send size={14} color="#FFFFFF" />}
              onPress={() => void handleSend()}
            />
          </View>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 28 },
  card: { borderWidth: 1, padding: 14, gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  msgBubble: { borderWidth: 1, padding: 12, gap: 4, maxWidth: '86%' },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: 1,
  },
});
