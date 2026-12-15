'use client';

import React from 'react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { UniversalNotificationCenter } from '@/components/notifications/UniversalNotificationCenter';

export default function SellerNotificationsPage() {
  return (
    <SellerPortalShell
      title="Seller Alerts & Notifications"
      subtitle="Order updates, low-stock warnings, KYC verification feedback, and payout confirmations"
      allowPendingSeller
    >
      <UniversalNotificationCenter portalLabel="Samik Seller Hub" />
    </SellerPortalShell>
  );
}
