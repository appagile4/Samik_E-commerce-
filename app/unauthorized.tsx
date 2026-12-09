import React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';

export default function UnauthorizedPage() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-xs font-bold uppercase tracking-widest text-[var(--brand-crimson)]">
        401 · Session Required
      </p>
      <h1 className="mt-2 text-3xl font-extrabold text-[var(--ink-primary)]">
        Authentication Required
      </h1>
      <p className="mt-2 max-w-md text-sm text-[var(--ink-secondary)]">
        Your session may have expired. Sign in again to continue securely.
      </p>
      <Link href="/auth" className="mt-6">
        <Button>Sign In</Button>
      </Link>
    </div>
  );
}
