'use client';

import React from 'react';
import { Lock } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { useGetPublishedPoliciesQuery } from '@/store/platformApi';

export default function SellerPrivacyAndTaxPage() {
  const policiesQuery = useGetPublishedPoliciesQuery('PRIVACY_POLICY');
  const privacyDoc = (policiesQuery.data ?? [])[0];

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Seller Data Privacy &amp; Tax Compliance Policy</h1>
          <p className="text-xs text-[var(--ink-secondary)]">Protection of PAN/VAT KYC documents, masked bank accounts &amp; transaction records</p>
        </div>
        <Lock className="h-6 w-6 text-[#0049C9]" />
      </div>

      <Card>
        <CardHeader title={privacyDoc ? `${privacyDoc.title} (v${privacyDoc.version})` : 'Seller KYC & Bank Data Protection'} />
        <CardBody className="text-xs leading-relaxed text-[var(--ink-secondary)] space-y-3 whitespace-pre-wrap">
          {privacyDoc ? (
            privacyDoc.contentMarkdown
          ) : (
            <>
              <p>1. Bank account numbers are encrypted at rest in PostgreSQL (`SellerBankAccount`) and exposed in dashboards only in masked form (`****1234`).</p>
              <p>2. Sensitive PAN/VAT and cancelled cheque documents are stored using signed private Cloudinary upload parameters accessible only to authorized verification admins.</p>
              <p>3. Financial ledger statements remain preserved cleanly for statutory Nepal tax audits and marketplace reconciliation.</p>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
