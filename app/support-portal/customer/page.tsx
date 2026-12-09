'use client';

import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { SupportPortalDashboard } from '@/components/support-ops/SupportPortalDashboard';

export default function CustomerSupportPortalPage() {
  return (
    <RoleRouteGuard
      portal="CUSTOMER_SUPPORT"
      portalLabel="Customer Support Portal"
      redirectOnMismatch
      loginHref="/customer-support-login"
    >
      <SupportPortalDashboard departmentCode="CUSTOMER_SUPPORT" />
    </RoleRouteGuard>
  );
}
