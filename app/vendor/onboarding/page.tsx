'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LegacyVendorOnboardingRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/seller/onboarding');
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] text-sm font-medium text-[#475569]">
      Redirecting to Seller Onboarding...
    </div>
  );
}
