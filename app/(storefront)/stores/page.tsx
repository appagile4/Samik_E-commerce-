'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Public store directory is disabled on the customer storefront;
 * redirect any direct /stores visits to the product catalog.
 */
export default function StoresRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/products');
  }, [router]);

  return null;
}
