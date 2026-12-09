'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAppContext } from '@/components/providers/AppProviders';
import { buildPortalUnauthorizedMessage } from '@/lib/rbac';

export default function LegacyVendorRedirectPage() {
  const router = useRouter();
  const { user, authLoading } = useAppContext();

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/seller/login');
      return;
    }
    if (user.role !== 'VENDOR') {
      const msg = buildPortalUnauthorizedMessage(user.role, 'SELLER');
      router.replace(`/seller/login?unauthorized=1&message=${encodeURIComponent(msg)}`);
      return;
    }
    const isApproved =
      user.sellerOnboardingStatus === 'APPROVED' || Boolean(user.vendorId);
    router.replace(isApproved ? '/seller/dashboard' : '/seller/onboarding');
  }, [authLoading, router, user]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] text-sm font-medium text-[#475569]">
      Redirecting to Samik Seller Hub...
    </div>
  );
}
