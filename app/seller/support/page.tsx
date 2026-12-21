'use client';

import React from 'react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { RequesterSupportDesk } from '@/components/support-ops/RequesterSupportDesk';

export default function SellerSupportPage() {
  return (
    <SellerPortalShell
      title="Seller Help Center & Support Tickets"
      subtitle="Submit KYC, product catalog, settlement & payout queries directly to Seller Support."
    >
      <RequesterSupportDesk audience="SELLER" />
    </SellerPortalShell>
  );
}
