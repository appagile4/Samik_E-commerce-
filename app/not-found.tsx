import React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-xs font-bold uppercase tracking-widest text-[var(--brand-crimson)]">
        404 · Not Found
      </p>
      <h1 className="mt-2 text-3xl font-extrabold text-[var(--ink-primary)]">
        This page could not be found
      </h1>
      <p className="mt-2 max-w-md text-sm text-[var(--ink-secondary)]">
        The product, store, or portal route you requested may have been moved or unpublished.
      </p>
      <div className="mt-6 flex gap-3">
        <Link href="/">
          <Button>Return Home</Button>
        </Link>
        <Link href="/products">
          <Button variant="outline">Browse Marketplace</Button>
        </Link>
      </div>
    </div>
  );
}
