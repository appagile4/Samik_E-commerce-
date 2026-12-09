'use client';

import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { SupportPortalDashboard } from '@/components/support-ops/SupportPortalDashboard';

export default function SellerSupportPortalPage() {
  return (
    <RoleRouteGuard
      portal="SELLER_SUPPORT"
      portalLabel="Seller Support Portal"
      redirectOnMismatch
      loginHref="/seller-support-login"
    >
      <SupportPortalDashboard departmentCode="SELLER_SUPPORT" />
    </RoleRouteGuard>
  );
}
