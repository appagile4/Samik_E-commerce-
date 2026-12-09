'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock, LogOut, ShieldAlert } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';
import {
  buildPortalUnauthorizedMessage,
  getPortalDashboardPath,
  getPortalLoginPath,
  getRoleDisplayName,
  isRoleAllowedForPortal,
  type PortalKind,
} from '@/lib/rbac';

interface RoleRouteGuardProps {
  portal: PortalKind;
  portalLabel: string;
  children: React.ReactNode;
  redirectOnMismatch?: boolean;
  clearMismatchedSession?: boolean;
  loginHref?: string;
  registerHref?: string;
  registerLabel?: string;
}

export function RoleRouteGuard({
  portal,
  portalLabel,
  children,
  redirectOnMismatch = false,
  clearMismatchedSession = false,
  loginHref,
  registerHref,
  registerLabel,
}: RoleRouteGuardProps) {
  const router = useRouter();
  const { user, authLoading, clearSession } = useAppContext();

  const resolvedLoginPath = loginHref || getPortalLoginPath(portal);
  const allowed = Boolean(user && isRoleAllowedForPortal(user.role, portal, user.supportDepartment));

  useEffect(() => {
    if (authLoading) return;
    if (!user && redirectOnMismatch) {
      router.replace(resolvedLoginPath);
      return;
    }
    if (user && !isRoleAllowedForPortal(user.role, portal, user.supportDepartment)) {
      const msg = buildPortalUnauthorizedMessage(user.role, portal, user.supportDepartment);
      if (clearMismatchedSession) {
        clearSession();
      }
      if (redirectOnMismatch) {
        const correctLogin = getPortalLoginPath(user.role, user.supportDepartment);
        router.replace(
          `${correctLogin}?unauthorized=1&message=${encodeURIComponent(msg)}`,
        );
      }
    }
  }, [
    authLoading,
    clearMismatchedSession,
    clearSession,
    portal,
    redirectOnMismatch,
    resolvedLoginPath,
    router,
    user,
  ]);

  if (authLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center bg-[#F7F9FC] px-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-5 text-sm font-semibold text-[#475569] shadow-sm">
          Verifying {portalLabel} session and permissions...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-[65vh] items-center justify-center bg-[#F7F9FC] px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-7 text-center shadow-sm space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#EEF3FC] text-[#0049C9]">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-extrabold text-[#0F172A]">
            {portalLabel} Sign-In Required
          </h1>
          <p className="text-xs leading-relaxed text-[#475569]">
            Please authenticate through the dedicated {portalLabel} login page to access this area.
          </p>
          <div className="pt-1 flex flex-wrap justify-center gap-3">
            <Link href={resolvedLoginPath}>
              <Button variant="primary" size="md">
                Go to {portalLabel} Login
              </Button>
            </Link>
            {registerHref && (
              <Link href={registerHref}>
                <Button variant="outline" size="md">
                  {registerLabel || `Register ${portalLabel}`}
                </Button>
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!allowed) {
    const mismatchMsg = buildPortalUnauthorizedMessage(
      user.role,
      portal,
      user.supportDepartment,
    );
    const currentPortalUrl = getPortalDashboardPath(user.role, user.supportDepartment);
    const currentRoleLabel = getRoleDisplayName(user.role, user.supportDepartment);

    return (
      <div className="flex min-h-[65vh] items-center justify-center bg-[#F7F9FC] px-4 py-12">
        <div className="w-full max-w-lg rounded-2xl border border-[#FECACA] bg-white p-7 text-center shadow-sm space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#B91C1C]">
            403 · Unauthorized Portal Access
          </p>
          <h1 className="text-xl font-extrabold text-[#0F172A]">
            Access Blocked for {currentRoleLabel} Account
          </h1>
          <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#991B1B]">
            {mismatchMsg}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link href={currentPortalUrl}>
              <Button variant="primary" size="md">
                Open {currentRoleLabel} Portal
              </Button>
            </Link>
            <Button
              variant="outline"
              size="md"
              onClick={() => {
                clearSession();
                router.push(resolvedLoginPath);
              }}
            >
              <LogOut className="h-4 w-4" />
              Sign Out &amp; Use {portalLabel} Login
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
