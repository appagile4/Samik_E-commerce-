import { CustomerPolicyDocumentView } from '@/components/legal/CustomerPolicyDocumentView';

export const metadata = {
  title: 'Return, Replacement & Refund Policy | Samik Shopping Nepal',
  description:
    'Return windows, reverse pickup, QC inspection, size/variant exchange, and refund processing timelines at Samik Shopping Nepal.',
};

export default function CustomerReturnPolicyPage() {
  return <CustomerPolicyDocumentView policyKey="RETURNS_REFUNDS_POLICY" />;
}
