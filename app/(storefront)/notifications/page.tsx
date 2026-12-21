'use client';

import React from 'react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { UniversalNotificationCenter } from '@/components/notifications/UniversalNotificationCenter';

export default function StorefrontNotificationsPage() {
  return (
    <RoleRouteGuard portal="CUSTOMER" portalLabel="Samik Customer">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <UniversalNotificationCenter portalLabel="Samik Customer" />
      </div>
    </RoleRouteGuard>
  );
}
