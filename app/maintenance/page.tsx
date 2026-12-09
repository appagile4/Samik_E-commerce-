import React from 'react';

export default function MaintenancePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-xs font-bold uppercase tracking-widest text-[var(--brand-crimson)]">
        503 · Maintenance Mode
      </p>
      <h1 className="mt-2 text-3xl font-extrabold text-[var(--ink-primary)]">
        Scheduled Marketplace Maintenance
      </h1>
      <p className="mt-2 max-w-md text-sm text-[var(--ink-secondary)]">
        Samik Shopping Nepal is performing scheduled platform maintenance (Asia/Kathmandu). Normal service
        will resume shortly.
      </p>
    </div>
  );
}
