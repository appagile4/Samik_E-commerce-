'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Bike, KeyRound, ShieldCheck } from 'lucide-react';
import {
  DeliveryPartnerFooter,
  DeliveryPartnerHeader,
} from '@/components/delivery/DeliveryPartnerChrome';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { buildPortalUnauthorizedMessage, isDeliveryPartnerRole } from '@/lib/rbac';
import type { AuthUser } from '@/lib/types';

function DeliveryPartnerLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, setSession, clearSession } = useAppContext();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(
    searchParams.get('message') || null,
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await apiRequest<{
        accessToken: string;
        refreshToken: string;
        user: AuthUser;
      }>('/auth/delivery/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      if (!isDeliveryPartnerRole(res.user.role)) {
        clearSession();
        setErrMsg(buildPortalUnauthorizedMessage(res.user.role, 'DELIVERY'));
        return;
      }

      setSession(res.accessToken, res.refreshToken, res.user);
      router.replace('/delivery/onboarding');
    } catch (err) {
      setErrMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to sign in to Delivery Partner Portal.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <DeliveryPartnerHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="mb-6 text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0049C9] text-white">
            <Bike className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#0F172A]">
            Delivery Partner Login
          </h1>
          <p className="text-xs text-[#475569]">
            Restricted strictly to Delivery Partner accounts for KYC onboarding &amp; application status
          </p>
        </div>

        <Card>
          <CardHeader
            title="Rider Authentication"
            subtitle="Check your KYC onboarding status or download the Rider Mobile App"
          />
          <CardBody className="space-y-4">
            {user && !isDeliveryPartnerRole(user.role) && (
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-semibold text-[#991B1B]">
                {buildPortalUnauthorizedMessage(user.role, 'DELIVERY')}
              </div>
            )}

            {user && isDeliveryPartnerRole(user.role) && (
              <div className="rounded-md border border-[#BCE5DF] bg-[#ECFDF5] p-3 text-xs font-semibold text-[#065F46] flex items-center justify-between gap-2">
                <span>Signed in as {user.email}</span>
                <Link href="/delivery/onboarding">
                  <Button size="sm" variant="primary">
                    Continue KYC
                  </Button>
                </Link>
              </div>
            )}

            {errMsg && (
              <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#991B1B]">
                {errMsg}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-3.5">
              <Input
                label="Delivery Partner Email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="rider@shopixo.np"
                required
              />
              <Input
                label="Password"
                type="password"
                enablePasswordToggle
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your rider password"
                required
              />
              <Button type="submit" fullWidth loading={busy} variant="primary">
                <KeyRound className="h-4 w-4" />
                Sign In as Delivery Partner
              </Button>
            </form>

            <div className="space-y-2 border-t border-[#E2E8F0] pt-4 text-xs text-[#475569]">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#065F46]">
                <ShieldCheck className="h-4 w-4" />
                Backend-enforced role verification prevents non-rider logins.
              </div>
              <div className="flex items-center justify-between pt-1">
                <span>New Delivery Partner?</span>
                <Link
                  href="/delivery-partner/register"
                  className="font-bold text-[#0049C9] hover:underline"
                >
                  Register Rider Account
                </Link>
              </div>
              <Link
                href="/delivery-partner"
                className="inline-flex items-center gap-1 font-semibold text-[#475569] hover:text-[#0F172A]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Delivery Partner Program
              </Link>
            </div>
          </CardBody>
        </Card>
      </main>
      <DeliveryPartnerFooter />
    </div>
  );
}

export default function DeliveryPartnerLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm font-medium text-[#475569]">
          Loading Delivery Partner Login...
        </div>
      }
    >
      <DeliveryPartnerLoginContent />
    </Suspense>
  );
}
