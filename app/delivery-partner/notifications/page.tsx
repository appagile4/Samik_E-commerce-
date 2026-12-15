'use client';

import React from 'react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import {
  DeliveryPartnerFooter,
  DeliveryPartnerHeader,
} from '@/components/delivery/DeliveryPartnerChrome';
import { UniversalNotificationCenter } from '@/components/notifications/UniversalNotificationCenter';

export default function DeliveryPartnerNotificationsPage() {
  return (
    <RoleRouteGuard portal="DELIVERY" portalLabel="Shopixo Delivery Partner">
      <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
        <DeliveryPartnerHeader />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
          <UniversalNotificationCenter portalLabel="Shopixo Delivery Partner" />
        </main>
        <DeliveryPartnerFooter />
      </div>
    </RoleRouteGuard>
  );
}
