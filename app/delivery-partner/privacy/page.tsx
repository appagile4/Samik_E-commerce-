'use client';

import React from 'react';
import { Lock } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { useGetPublishedPoliciesQuery } from '@/store/platformApi';

export default function DeliveryPartnerPrivacyPage() {
  const policiesQuery = useGetPublishedPoliciesQuery('PRIVACY_POLICY');
  const privacyDoc = (policiesQuery.data ?? [])[0];

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Delivery Partner Privacy &amp; GPS Location Notice</h1>
          <p className="text-xs text-[var(--ink-secondary)]">How KYC identities, masked payout accounts, and active shift coordinates are protected</p>
        </div>
        <Lock className="h-6 w-6 text-[#0049C9]" />
      </div>

      <Card>
        <CardHeader title={privacyDoc ? `${privacyDoc.title} (v${privacyDoc.version})` : 'Data Protection & Location Privacy'} />
        <CardBody className="text-xs leading-relaxed text-[var(--ink-secondary)] space-y-3 whitespace-pre-wrap">
          {privacyDoc ? (
            privacyDoc.contentMarkdown
          ) : (
            <>
              <p>1. GPS coordinates are only collected when you toggle Duty Status to ONLINE during an active shift to route nearby pickups and verify drop-offs.</p>
              <p>2. Citizenship numbers, driving licenses, and bank account numbers are masked in API responses (`****1234`) and uploaded directly via private signed Cloudinary parameters.</p>
              <p>3. Customer phone numbers are masked from historical records once delivery completes.</p>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
