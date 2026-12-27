import { CustomerPolicyDocumentView } from '@/components/legal/CustomerPolicyDocumentView';

export const metadata = {
  title: 'Customer Policies & Legal Center | Samik Shopping Nepal',
  description:
    'Customer Terms & Conditions, Return & Refund Policy, Order Cancellation Policy, and Privacy Policy for Samik Shopping Nepal.',
};

export default function CustomerAllPoliciesPage() {
  return <CustomerPolicyDocumentView policyKey="ALL" />;
}
