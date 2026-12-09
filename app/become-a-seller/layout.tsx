import React from 'react';
import {
  SellerMarketingFooter,
  SellerMarketingHeader,
} from '@/components/seller/SellerMarketingChrome';

export default function BecomeASellerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <SellerMarketingHeader />
      <main className="flex-1">{children}</main>
      <SellerMarketingFooter />
    </div>
  );
}
