'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { LifeBuoy } from 'lucide-react';
import { PortalShell, type PortalNavItem } from '@/components/layout/PortalShell';
import { useAppContext } from '@/components/providers/AppProviders';
import { RequesterSupportDesk } from '@/components/support-ops/RequesterSupportDesk';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  getPortalDashboardPath,
  isCustomerRole,
  isDeliveryPartnerRole,
  isSellerRole,
  isSupportPortalRole,
} from '@/lib/rbac';

const SUPPORT_NAV: PortalNavItem[] = [
  { href: '/support', label: 'Support & Disputes', icon: LifeBuoy },
];

export default function SupportCenterPage() {
  return (
    <Suspense fallback={null}>
      <SupportCenterContent />
    </Suspense>
  );
}

function SupportCenterContent() {
  const { user, authLoading } = useAppContext();
  const ticketId = useSearchParams().get('ticket');
  const isStaff = isSupportPortalRole(user?.role);

  const audience = isSellerRole(user?.role)
    ? 'SELLER'
    : isDeliveryPartnerRole(user?.role)
      ? 'DELIVERY'
      : isCustomerRole(user?.role)
        ? 'CUSTOMER'
        : null;

  return (
    <PortalShell
      portalTitle="Support Center"
      portalBadge={isStaff ? 'Support Staff' : 'Customer / Partner Help'}
      navItems={SUPPORT_NAV}
    >
      {authLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !user ? (
        <EmptyState
          icon={LifeBuoy}
          title="Sign in to create or inspect support tickets"
          description="Customer, Vendor, and Delivery Partner tickets are linked securely to your orders and account."
          actionLabel="Sign In"
          actionHref="/auth"
        />
      ) : audience ? (
        <div className="mx-auto max-w-5xl">
          <RequesterSupportDesk
            key={`${user.id}:${ticketId ?? ''}`}
            audience={audience}
            initialTicketId={ticketId}
          />
        </div>
      ) : (
        <EmptyState
          icon={LifeBuoy}
          title="Tickets are handled in your own portal"
          description={
            isStaff
              ? 'Open your support portal to read and answer tickets for your department.'
              : 'This page is for customers, sellers and delivery partners who need help.'
          }
          actionLabel="Open My Portal"
          actionHref={getPortalDashboardPath(user.role, user.supportDepartment)}
        />
      )}
    </PortalShell>
  );
}
