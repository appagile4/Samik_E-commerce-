'use client';

import React, { Suspense, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAppContext } from '@/components/providers/AppProviders';
import { Skeleton } from '@/components/ui/Skeleton';
import { getPortalDashboardPath, isSupportPortalRole } from '@/lib/rbac';

type LinkKind = 'order' | 'return' | 'ticket';

/**
 * Notifications link to /orders/<id>, /returns/<id> and /support/<id> for the mobile apps too. On
 * the website those records live inside a list page that depends on who is signed in.
 */
function resolveTarget(kind: LinkKind, id: string, role?: string, department?: string | null) {
  const ref = encodeURIComponent(id);
  if (kind === 'ticket') {
    // Support staff work on tickets inside their own portal
    return isSupportPortalRole(role)
      ? getPortalDashboardPath(role, department)
      : `/support?ticket=${ref}`;
  }
  if (role === 'DELIVERY_PARTNER') return '/delivery';
  if (role && role !== 'CUSTOMER') return getPortalDashboardPath(role, department);
  return kind === 'order' ? `/orders?order=${ref}` : `/orders?return=${ref}`;
}

function RedirectContent({ kind }: { kind: LinkKind }) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, authLoading } = useAppContext();

  useEffect(() => {
    if (authLoading) return;
    router.replace(resolveTarget(kind, String(id), user?.role, user?.supportDepartment));
  }, [authLoading, id, kind, router, user?.role, user?.supportDepartment]);

  return <Skeleton className="h-48 w-full" />;
}

export function NotificationLinkRedirect({ kind }: { kind: LinkKind }) {
  return (
    <div className="mx-auto max-w-6xl p-8">
      <Suspense fallback={<Skeleton className="h-48 w-full" />}>
        <RedirectContent kind={kind} />
      </Suspense>
    </div>
  );
}
