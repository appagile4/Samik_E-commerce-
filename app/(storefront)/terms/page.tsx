import { CustomerPolicyDocumentView } from '@/components/legal/CustomerPolicyDocumentView';

export const metadata = {
  title: 'Customer Terms & Conditions | Samik Shopping Nepal',
  description:
    'Customer marketplace terms governing Samik Shopping Nepal orders, NPR billing, payments, deliveries, reviews, and account deletion.',
};

export default function CustomerTermsPage() {
  return <CustomerPolicyDocumentView policyKey="CUSTOMER_TERMS" />;
}
