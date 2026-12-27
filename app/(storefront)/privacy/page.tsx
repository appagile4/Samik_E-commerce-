import { CustomerPolicyDocumentView } from '@/components/legal/CustomerPolicyDocumentView';

export const metadata = {
  title: 'Privacy Policy | Samik Shopping Nepal',
  description:
    'Privacy Policy and self-service data deletion protections for Samik Shopping Nepal customers.',
};

export default function CustomerPrivacyPolicyPage() {
  return <CustomerPolicyDocumentView policyKey="PRIVACY_POLICY" />;
}
