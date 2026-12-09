import React from 'react';
import {
  DeliveryPartnerFooter,
  DeliveryPartnerHeader,
} from '@/components/delivery/DeliveryPartnerChrome';

export default function DeliveryPartnerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <DeliveryPartnerHeader />
      <main className="flex-1">{children}</main>
      <DeliveryPartnerFooter />
    </div>
  );
}
