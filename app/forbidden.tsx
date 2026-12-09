import React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#b91c1c]">
        403 · Forbidden
      </p>
      <h1 className="mt-2 text-3xl font-extrabold text-[var(--ink-primary)]">Access Restricted</h1>
      <p className="mt-2 max-w-md text-sm text-[var(--ink-secondary)]">
        Your current role or approval status does not have permission to view this resource.
      </p>
      <Link href="/" className="mt-6">
        <Button>Back to Storefront</Button>
      </Link>
    </div>
  );
}
