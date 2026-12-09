import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { CheckCircle2, ExternalLink, RefreshCw, ShieldCheck, XCircle } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { WebView, WebViewNavigation } from 'react-native-webview';
import { useAppDispatch } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { ScreenHeader } from '@/components/common/ScreenHeader';
import { ShopixoInput } from '@/components/common/ShopixoInput';
import { BadgePill } from '@/components/common/StateViews';
import { useToast } from '@/components/common/ToastHost';
import {
  useInitiatePaymentMutation,
  useRetryPaymentMutation,
  useVerifyPaymentMutation,
} from '@/features/checkout/checkoutApi';
import { resetCheckout } from '@/features/checkout/checkoutSlice';
import { useGetPaymentByIdQuery } from '@/features/payments/paymentApi';
import { useThemeTokens } from '@/theme/ThemeProvider';
import { extractApiErrorMessage, formatNPR, formatStatusLabel } from '@/utils/formatters';

function buildAutoSubmitHtml(actionUrl: string, fields: Record<string, string | number>): string {
  const inputs = Object.entries(fields)
    .map(([k, v]) => {
      const escKey = String(k).replace(/"/g, '&quot;');
      const escVal = String(v).replace(/"/g, '&quot;');
      return `<input type="hidden" name="${escKey}" value="${escVal}" />`;
    })
    .join('\n');

  return `<!DOCTYPE html>
  <html><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;color:#0F172A;">
    <form id="payForm" action="${actionUrl.replace(/"/g, '&quot;')}" method="POST">
      ${inputs}
      <p>Redirecting securely to payment gateway...</p>
    </form>
    <script>document.getElementById('payForm').submit();</script>
  </body></html>`;
}

export default function PaymentVerificationScreen() {
  const params = useLocalSearchParams<{
    orderId: string;
    paymentId?: string;
    provider?: string;
    redirectUrl?: string;
    providerRef?: string;
    formFieldsJson?: string;
  }>();

  const orderId = String(params.orderId || '');
  const { colors, radii, shadows } = useThemeTokens();
  const dispatch = useAppDispatch();
  const { showToast } = useToast();

  const [paymentId, setPaymentId] = useState(String(params.paymentId || ''));
  const [provider, setProvider] = useState(String(params.provider || 'ESEWA'));
  const [redirectUrl, setRedirectUrl] = useState(String(params.redirectUrl || ''));
  const [providerRef, setProviderRef] = useState(String(params.providerRef || ''));
  const [formFieldsJson, setFormFieldsJson] = useState(String(params.formFieldsJson || ''));
  const [showGatewayWebView, setShowGatewayWebView] = useState(
    Boolean(params.redirectUrl) && Platform.OS !== 'web',
  );
  const [statusError, setStatusError] = useState<string | null>(null);

  const paymentQuery = useGetPaymentByIdQuery(paymentId, { skip: !paymentId });
  const [initiatePayment, { isLoading: initiating }] = useInitiatePaymentMutation();
  const [retryPayment, { isLoading: retrying }] = useRetryPaymentMutation();
  const [verifyPayment, { isLoading: verifying }] = useVerifyPaymentMutation();

  const parsedFields = useMemo<Record<string, string | number> | null>(() => {
    if (!formFieldsJson) return null;
    try {
      return JSON.parse(formFieldsJson) as Record<string, string | number>;
    } catch {
      return null;
    }
  }, [formFieldsJson]);

  const currentPaymentStatus = paymentQuery.data?.status || 'PENDING';
  const isPaid = currentPaymentStatus === 'PAID';
  const isFailed = currentPaymentStatus === 'FAILED' || currentPaymentStatus === 'CANCELLED';

  const handleLaunchCheckout = async () => {
    setStatusError(null);
    let url = redirectUrl;
    let fields = parsedFields;
    let activePayId = paymentId;

    if (!activePayId || (!url && !fields)) {
      try {
        const res = await initiatePayment({ orderId, provider }).unwrap();
        activePayId = res.paymentId;
        setPaymentId(res.paymentId);
        setProviderRef(res.providerRef || '');
        url = res.redirectUrl || '';
        setRedirectUrl(url);
        if (res.formFields) {
          fields = res.formFields;
          setFormFieldsJson(JSON.stringify(res.formFields));
        }
      } catch (err) {
        setStatusError(extractApiErrorMessage(err, 'Failed to start payment session.'));
        return;
      }
    }

    if (Platform.OS === 'web') {
      if (url) {
        await WebBrowser.openBrowserAsync(url);
      } else {
        showToast('Gateway requires HTML form POST; use Verify Reference after completing gateway step.', 'info');
      }
      return;
    }

    if (url || (fields && redirectUrl)) {
      setShowGatewayWebView(true);
    } else {
      showToast('No hosted checkout URL returned by this gateway sandbox.', 'info');
    }
  };

  const handleVerifyWithBackend = async (refOverride?: string, payloadObj?: Record<string, unknown>) => {
    setStatusError(null);
    if (!paymentId) {
      setStatusError('Missing paymentId. Launch or initiate payment first.');
      return;
    }
    const finalRef = (refOverride || providerRef).trim();
    if (!finalRef) {
      setStatusError('Missing gateway transaction reference (`providerRef`).');
      return;
    }

    try {
      const res = await verifyPayment({
        paymentId,
        providerRef: finalRef,
        payload: payloadObj,
      }).unwrap();

      const updatedStatus =
        (res?.payment as { status?: string } | undefined)?.status || res?.status;
      await paymentQuery.refetch();

      if (updatedStatus === 'PAID' || res?.alreadyVerified) {
        dispatch(resetCheckout());
        showToast('Payment verified successfully!', 'success');
        router.replace({ pathname: '/orders/success', params: { orderId } });
      } else {
        showToast(`Payment status: ${updatedStatus || 'PENDING'}.`, 'info');
      }
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Payment verification failed or pending webhook.');
      setStatusError(msg);
      showToast(msg, 'error');
    }
  };

  const handleRetryWithProvider = async (nextProvider: string) => {
    setStatusError(null);
    try {
      const res = paymentId
        ? await retryPayment({ paymentId, provider: nextProvider }).unwrap()
        : await initiatePayment({ orderId, provider: nextProvider }).unwrap();

      setPaymentId(res.paymentId);
      setProvider(nextProvider);
      setProviderRef(res.providerRef || '');
      setRedirectUrl(res.redirectUrl || '');
      setFormFieldsJson(res.formFields ? JSON.stringify(res.formFields) : '');
      showToast(`Started attempt via ${nextProvider}`, 'info');
      if (res.redirectUrl && Platform.OS !== 'web') {
        setShowGatewayWebView(true);
      }
    } catch (err) {
      setStatusError(extractApiErrorMessage(err, 'Could not retry payment.'));
    }
  };

  const handleWebViewNav = (navState: WebViewNavigation) => {
    const url = navState.url || '';
    if (!url) return;

    // Intercept backend success or failure redirect targets (configured in server env)
    if (url.includes('/checkout/payment/') || url.includes('success') || url.includes('pidx=') || url.includes('data=')) {
      try {
        const parsed = new URL(url);
        const qp: Record<string, string> = {};
        parsed.searchParams.forEach((v, k) => {
          qp[k] = v;
        });
        const detectedRef = qp.pidx || qp.refId || qp.transaction_uuid || providerRef;
        if (url.includes('fail') || url.includes('cancel')) {
          setShowGatewayWebView(false);
          setStatusError('Gateway returned cancelled or failed state. You can retry payment below.');
          return;
        }
        if (qp.data || qp.pidx || qp.refId) {
          setShowGatewayWebView(false);
          void handleVerifyWithBackend(detectedRef, qp);
        }
      } catch {
        // ignore invalid intermediate URLs
      }
    }
  };

  if (showGatewayWebView && Platform.OS !== 'web' && redirectUrl) {
    const source =
      parsedFields && Object.keys(parsedFields).length > 0
        ? { html: buildAutoSubmitHtml(redirectUrl, parsedFields) }
        : { uri: redirectUrl };

    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <ScreenHeader
          title={`${provider} Checkout`}
          subtitle="Secure Gateway Session"
          rightAction={
            <ShopixoButton
              title="Close"
              size="sm"
              variant="outline"
              onPress={() => setShowGatewayWebView(false)}
            />
          }
        />
        <WebView
          source={source}
          onNavigationStateChange={handleWebViewNav}
          startInLoadingState
          javaScriptEnabled
        />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScreenHeader title="Complete Payment" subtitle="Server-verified transaction status" />

      <ScrollView contentContainerStyle={styles.scroll}>
        <View
          style={[
            styles.card,
            shadows.card,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
          ]}
        >
          <View style={styles.rowBetween}>
            <View style={styles.inline}>
              <ShieldCheck size={20} color={colors.primary} />
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>
                {provider} Payment
              </Text>
            </View>
            <BadgePill
              label={formatStatusLabel(currentPaymentStatus)}
              tone={isPaid ? 'success' : isFailed ? 'danger' : 'warning'}
            />
          </View>

          {paymentQuery.data ? (
            <Text style={{ color: colors.text, fontSize: 22, fontWeight: '900' }}>
              {formatNPR(paymentQuery.data.amount, paymentQuery.data.currency || 'NPR')}
            </Text>
          ) : null}

          <Text style={{ color: colors.textSecondary, fontSize: 12.5, lineHeight: 19 }}>
            Order ID: {orderId}
            {'\n'}Payment Reference: {paymentId || 'Not yet initialized'}
          </Text>

          {statusError ? (
            <View style={[styles.errBox, { backgroundColor: colors.dangerSoft, borderRadius: radii.sm }]}>
              <XCircle size={16} color={colors.danger} />
              <Text style={{ color: colors.danger, fontSize: 12.5, flex: 1, fontWeight: '600' }}>
                {statusError}
              </Text>
            </View>
          ) : null}

          {!isPaid ? (
            <>
              <ShopixoButton
                title={`Open ${provider} Hosted Checkout`}
                size="lg"
                fullWidth
                loading={initiating}
                icon={<ExternalLink size={16} color="#FFFFFF" />}
                onPress={() => void handleLaunchCheckout()}
              />

              <ShopixoInput
                label="Gateway Transaction Reference (`providerRef`)"
                value={providerRef}
                onChangeText={setProviderRef}
                placeholder="Paste gateway pidx / refId to verify"
                helperText="Verification calls POST /payments/verify directly on your backend."
              />

              <View style={styles.rowGap}>
                <ShopixoButton
                  title="Verify Payment Status"
                  variant="soft"
                  size="md"
                  loading={verifying}
                  style={{ flex: 1 }}
                  onPress={() => void handleVerifyWithBackend()}
                />
                <ShopixoButton
                  title="Refresh"
                  variant="outline"
                  size="md"
                  loading={paymentQuery.isFetching}
                  icon={<RefreshCw size={15} color={colors.text} />}
                  onPress={() => void paymentQuery.refetch()}
                />
              </View>

              <View style={[styles.retryBlock, { borderTopColor: colors.border }]}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Retry with another gateway
                </Text>
                <View style={styles.rowGap}>
                  {(['ESEWA', 'KHALTI', 'FONEPAY'] as const).map((gw) => (
                    <ShopixoButton
                      key={gw}
                      title={gw}
                      size="sm"
                      variant={gw === provider ? 'primary' : 'outline'}
                      loading={retrying}
                      style={{ flex: 1 }}
                      onPress={() => void handleRetryWithProvider(gw)}
                    />
                  ))}
                </View>
              </View>
            </>
          ) : (
            <View style={styles.paidBox}>
              <CheckCircle2 size={32} color={colors.success} />
              <Text style={{ color: colors.success, fontSize: 16, fontWeight: '800' }}>
                Payment Verified &amp; Confirmed!
              </Text>
              <ShopixoButton
                title="View Order Confirmation"
                size="lg"
                fullWidth
                onPress={() =>
                  router.replace({ pathname: '/orders/success', params: { orderId } })
                }
              />
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16 },
  card: { borderWidth: 1, padding: 16, gap: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  errBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  rowGap: { flexDirection: 'row', gap: 10 },
  retryBlock: { borderTopWidth: 1, paddingTop: 12, gap: 8 },
  paidBox: { alignItems: 'center', gap: 10, paddingVertical: 8 },
});
