'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function SellerRegisterRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/seller/onboarding');
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] text-sm font-semibold text-[#475569]">
      Opening Samik Seller Registration...
    </div>
  );
}
