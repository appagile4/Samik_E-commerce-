'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useGetPublishedPoliciesQuery } from '@/store/platformApi';

export default function DeliveryPartnerTermsPage() {
  const policiesQuery = useGetPublishedPoliciesQuery();
  const deliveryPolicies = (policiesQuery.data ?? []).filter((p) =>
    p.policyType.startsWith('DELIVERY_'),
  );

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Delivery Partner Agreements &amp; Operational Policies</h1>
          <p className="text-xs text-[var(--ink-secondary)]">Published service rules governing pickups, OTP drops, earnings &amp; COD deposits</p>
        </div>
        <ShieldCheck className="h-6 w-6 text-[#0049C9]" />
      </div>

      {deliveryPolicies.length > 0 ? (
        deliveryPolicies.map((pol) => (
          <Card key={pol.id}>
            <CardHeader title={`${pol.title} (v${pol.version})`} subtitle={`Effective: ${new Date(pol.effectiveDate).toLocaleDateString()}`} />
            <CardBody className="text-xs leading-relaxed text-[var(--ink-secondary)] whitespace-pre-wrap">
              {pol.contentMarkdown}
            </CardBody>
          </Card>
        ))
      ) : (
        <div className="space-y-4">
          <div id="earnings-policy" className="scroll-mt-20">
            <Card>
              <CardHeader title="1. Delivery Partner Agreement &amp; Compensation Models" />
              <CardBody className="text-xs leading-relaxed text-[var(--ink-secondary)] space-y-2">
                <p>Riders operate under configurable Compensation Models (A–G): per-delivery pay, distance slab pay, fixed daily/weekly/monthly retainer salary, or hybrid guaranteed earnings, plus milestone bonus campaigns.</p>
              </CardBody>
            </Card>
          </div>
          <div id="cod-policy" className="scroll-mt-20">
            <Card>
              <CardHeader title="2. Cash on Delivery (COD) Collection &amp; Settlement Policy" />
              <CardBody className="text-xs leading-relaxed text-[var(--ink-secondary)] space-y-2">
                <p>COD amounts collected at customer doorstep must be deposited within 24 hours at the hub or verified bank account. All deliveries require customer 6-digit OTP verification and optional photo proof.</p>
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      <div className="pt-2">
        <Link href="/delivery-partner/register">
          <Button>Agree &amp; Start Delivery Partner Registration</Button>
        </Link>
      </div>
    </div>
  );
}
