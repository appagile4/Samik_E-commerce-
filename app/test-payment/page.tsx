import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { TestPaymentView } from '@/components/checkout/TestPaymentView';

export const metadata: Metadata = {
  title: 'Test Payment | Samik Shopping',
  robots: { index: false, follow: false },
};

export default function TestPaymentPage() {
  return (
    <Suspense fallback={null}>
      <TestPaymentView />
    </Suspense>
  );
}
