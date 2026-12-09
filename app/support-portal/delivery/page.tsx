'use client';

import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { SupportPortalDashboard } from '@/components/support-ops/SupportPortalDashboard';

export default function DeliverySupportPortalPage() {
  return (
    <RoleRouteGuard
      portal="DELIVERY_SUPPORT"
      portalLabel="Delivery Partner Support Portal"
      redirectOnMismatch
      loginHref="/delivery-support-login"
    >
      <SupportPortalDashboard departmentCode="DELIVERY_SUPPORT" />
    </RoleRouteGuard>
  );
}
