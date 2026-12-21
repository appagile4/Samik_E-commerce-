'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import {
  DeliveryPartnerFooter,
  DeliveryPartnerHeader,
} from '@/components/delivery/DeliveryPartnerChrome';
import { RequesterSupportDesk } from '@/components/support-ops/RequesterSupportDesk';
import { Button } from '@/components/ui/Button';

export default function DeliveryPartnerSupportPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <DeliveryPartnerHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-[#0F172A]">
              Delivery Partner Help &amp; Dispute Center
            </h1>
            <p className="text-xs text-[#475569]">
              Payment, earnings, penalty disputes, KYC &amp; app support routed directly to Delivery Partner Support.
            </p>
          </div>
          <Link href="/delivery/onboarding">
            <Button size="sm" variant="outline">
              <ArrowLeft className="h-4 w-4" /> Back to Rider Status
            </Button>
          </Link>
        </div>

        <RoleRouteGuard
          portal="DELIVERY"
          portalLabel="Delivery Partner Help Center"
          loginHref="/delivery/login"
        >
          <RequesterSupportDesk audience="DELIVERY" />
        </RoleRouteGuard>
      </main>
      <DeliveryPartnerFooter />
    </div>
  );
}
