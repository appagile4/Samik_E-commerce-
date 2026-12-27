import { CustomerPolicyDocumentView } from '@/components/legal/CustomerPolicyDocumentView';

export const metadata = {
  title: 'Order Cancellation & Shipping Policy | Samik Shopping Nepal',
  description:
    'Order cancellation eligibility before seller dispatch, automatic prepaid refunds, and hyperlocal shipping policy for Samik Shopping Nepal.',
};

export default function CustomerCancellationPolicyPage() {
  return <CustomerPolicyDocumentView policyKey="CANCELLATION_POLICY" />;
}
