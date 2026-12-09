'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LockKeyhole, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import {
  getPortalDashboardPath,
  getRoleDisplayName,
  isStaffAdminRole,
  isSuperAdminRole,
} from '@/lib/rbac';

export default function AdminPortalGatewayPage() {
  const router = useRouter();
  const { user, authLoading, logout } = useAppContext();

  useEffect(() => {
    if (authLoading || !user) return;
    if (isSuperAdminRole(user.role)) {
      router.replace('/super-admin');
      return;
    }
    if (isStaffAdminRole(user.role)) {
      router.replace('/staff-admin');
    }
  }, [authLoading, router, user]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0F172A] px-4 py-12 flex items-center justify-center text-sm font-semibold text-slate-200">
        Checking Admin portal session...
      </div>
    );
  }

  if (user && !isSuperAdminRole(user.role) && !isStaffAdminRole(user.role)) {
    return (
      <div className="min-h-screen bg-[#0F172A] px-4 py-12 flex items-center justify-center">
        <div className="w-full max-w-md rounded-2xl border border-[#FECACA] bg-white p-7 text-center shadow-lg space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#B91C1C]">
            403 · Unauthorized Access
          </p>
          <h1 className="text-xl font-extrabold text-[#0F172A]">
            You are not authorized to access the Admin Panel.
          </h1>
          <p className="text-xs text-[#475569]">
            Your account ({user.email}) is registered as{' '}
            <strong>{getRoleDisplayName(user.role)}</strong>. Admin Panels accept Staff Admin or Super Admin credentials strictly via their assigned panels.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            <Link href={getPortalDashboardPath(user.role)}>
              <Button variant="primary" size="sm">
                Go to {getRoleDisplayName(user.role)} Portal
              </Button>
            </Link>
            <Button size="sm" variant="danger" onClick={() => void logout()}>
              Sign Out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0F172A] px-4 py-12 flex items-center justify-center">
      <div className="w-full max-w-3xl space-y-6">
        <div className="text-center text-white space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0049C9] text-white shadow-lg">
            <LockKeyhole className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            Samik Admin Portal Selection
          </h1>
          <p className="text-xs text-slate-300">
            Super Admin and Staff Admin operate on strictly separated login &amp; dashboard panels.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <Card className="bg-white border-0 shadow-lg">
            <CardHeader
              title="Super Admin Panel"
              subtitle="Root governance, Banners, RBAC provisioning & Finance oversight"
              action={<ShieldCheck className="h-5 w-5 text-[#0049C9]" />}
            />
            <CardBody className="space-y-4 text-xs text-[#475569]">
              <p>
                Accessible strictly to <strong>SUPER_ADMIN</strong> accounts. Staff Admins, Sellers, Customers, and Delivery Partners are blocked by backend guards.
              </p>
              <Link href="/super-admin" className="block">
                <Button fullWidth variant="primary">
                  Open Super Admin Login
                </Button>
              </Link>
            </CardBody>
          </Card>

          <Card className="bg-white border-0 shadow-lg">
            <CardHeader
              title="Staff Admin Panel"
              subtitle="Departmental Operations, KYC Review, Moderation & Support"
              action={<Users className="h-5 w-5 text-[#0F766E]" />}
            />
            <CardBody className="space-y-4 text-xs text-[#475569]">
              <p>
                Accessible strictly to <strong>STAFF_ADMIN</strong> and departmental staff roles created by Super Admin. UI &amp; APIs enforce assigned permissions only.
              </p>
              <Link href="/staff-admin" className="block">
                <Button fullWidth variant="accent">
                  Open Staff Admin Login
                </Button>
              </Link>
            </CardBody>
          </Card>
        </div>

        <div className="text-center">
          <Link href="/" className="text-xs font-semibold text-slate-300 hover:text-white underline">
            Return to Samik Shopping Storefront
          </Link>
        </div>
      </div>
    </div>
  );
}
