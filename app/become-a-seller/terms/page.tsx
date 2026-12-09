'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { useGetPublishedPoliciesQuery } from '@/store/platformApi';

export default function SellerTermsAndPoliciesPage() {
  const policiesQuery = useGetPublishedPoliciesQuery();
  const sellerPolicies = (policiesQuery.data ?? []).filter((p) =>
    ['SELLER_AGREEMENT', 'PAYMENT_POLICY', 'RETURNS_REFUNDS_POLICY', 'ADVERTISEMENT_TERMS', 'PROHIBITED_PRODUCTS_POLICY', 'DISPUTE_RESOLUTION_POLICY'].includes(
      p.policyType,
    ),
  );

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">
            Seller Terms, Conditions &amp; Marketplace Policies
          </h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Governing rules for Seller KYC onboarding, commissions, wallet settlements, returns &amp; sponsored ads
          </p>
        </div>
        <ShieldCheck className="h-6 w-6 text-[#0049C9]" />
      </div>

      {sellerPolicies.length > 0 ? (
        sellerPolicies.map((pol) => (
          <Card key={pol.id}>
            <CardHeader
              title={`${pol.title} (v${pol.version})`}
              subtitle={`Effective: ${new Date(pol.effectiveDate).toLocaleDateString()}`}
            />
            <CardBody className="text-xs leading-relaxed text-[var(--ink-secondary)] whitespace-pre-wrap">
              {pol.contentMarkdown}
            </CardBody>
          </Card>
        ))
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader title="1. Seller Marketplace Agreement &amp; KYC Verification" />
            <CardBody className="text-xs leading-relaxed text-[var(--ink-secondary)] space-y-2">
              <p>Sellers must complete OTP verification, submit valid PAN/VAT business credentials, link a verifiable bank account, and accept platform terms prior to product listing or payout eligibility.</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="2. Commission, Wallet Hold &amp; Bank Settlements" />
            <CardBody className="text-xs leading-relaxed text-[var(--ink-secondary)] space-y-2">
              <p>Applicable category/product commissions and disclosed platform fees are netted automatically per delivered suborder in the PostgreSQL Double-Entry Ledger. Balances release from Pending to Available after hold clearance and settle via weekly batches or seller withdrawals.</p>
            </CardBody>
          </Card>

          <div id="returns-policy" className="scroll-mt-24">
            <Card>
              <CardHeader title="3. Customer Returns, Warehouse QC Inspection &amp; Seller Disputes" />
              <CardBody className="text-xs leading-relaxed text-[var(--ink-secondary)] space-y-2">
                <p>Returned products undergo mandatory warehouse inspection checking SKU, condition, serial/IMEI, and packaging. Sellers may escalate wrong-item or customer-damaged returns via dispute review.</p>
              </CardBody>
            </Card>
          </div>

          <div id="prohibited-items" className="scroll-mt-24">
            <Card>
              <CardHeader title="4. Prohibited Products &amp; Brand Authenticity Policy" />
              <CardBody className="text-xs leading-relaxed text-[var(--ink-secondary)] space-y-2">
                <p>Counterfeit items, stolen goods, expired consumables, illegal substances, weapons, and unauthorized restricted electronics are strictly prohibited and result in immediate store suspension.</p>
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      <div className="pt-2">
        <Link href="/seller/onboarding">
          <Button size="lg">
            Agree &amp; Open Seller Registration <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>
    </div>
  );
}
