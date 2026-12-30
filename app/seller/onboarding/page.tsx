'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileText, LayoutDashboard, Package, ShieldAlert } from 'lucide-react';
import { PortalShell, type PortalNavItem } from '@/components/layout/PortalShell';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { useAppContext } from '@/components/providers/AppProviders';
import {
  Step4BusinessDetails,
  Step5Documents,
  Step6And7Addresses,
} from '@/components/seller-onboarding/SellerBusinessSteps';
import {
  Step1AccountSection,
  Step2EmailOtpSection,
  Step3MobileOtpSection,
} from '@/components/seller-onboarding/SellerOtpSteps';
import {
  Step8BankDetails,
  Step9StoreProfile,
  Step10ProductInfo,
  Step11Agreements,
  Step12ReviewAndSubmit,
} from '@/components/seller-onboarding/SellerStoreAndSubmitSteps';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import type { SellerBundleResponse } from '@/lib/seller-onboarding-types';

const SELLER_PORTAL_NAV: PortalNavItem[] = [
  { href: '/seller/dashboard', label: 'Seller Dashboard', icon: LayoutDashboard },
  { href: '/seller/onboarding', label: '12-Step Seller Onboarding', icon: FileText },
  { href: '/support', label: 'Seller Support', icon: Package },
];

const WIZARD_STEPS = [
  { step: 1, title: 'Account' },
  { step: 2, title: 'Email OTP' },
  { step: 3, title: 'Mobile OTP' },
  { step: 4, title: 'Business' },
  { step: 5, title: 'Documents' },
  { step: 6, title: 'Biz Address' },
  { step: 7, title: 'Pickup Hub' },
  { step: 8, title: 'Bank Info' },
  { step: 9, title: 'Store Profile' },
  { step: 10, title: 'Products' },
  { step: 11, title: 'Agreements' },
  { step: 12, title: 'Review' },
] as const;

export default function SellerOnboardingWizardPage() {
  const router = useRouter();
  const { user, refreshUser, refreshSession } = useAppContext();
  const queryClient = useQueryClient();

  const [manualStep, setManualStep] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const isVendor = user?.role === 'VENDOR';

  const statusQuery = useQuery({
    queryKey: ['seller-onboarding-status', user?.id],
    queryFn: () => apiRequest<SellerBundleResponse>('/seller/onboarding-status'),
    enabled: Boolean(user && isVendor),
    retry: false,
  });

  const bundle = statusQuery.data;

  const computedDefaultStep = (() => {
    if (!user || !isVendor) return 1;
    if (!bundle) return 2;
    if (!bundle.verification.emailVerified) return 2;
    if (!bundle.verification.mobileVerified) return 3;
    return Math.min(12, Math.max(4, bundle.account.currentStep || 4));
  })();

  const activeStep = manualStep ?? computedDefaultStep;

  useEffect(() => {
    if (bundle?.account.status === 'APPROVED') {
      const goDashboard = async () => {
        if (!user?.vendorId) {
          await refreshSession();
        }
        router.replace('/seller/dashboard');
      };
      void goDashboard();
    }
  }, [bundle?.account.status, refreshSession, router, user?.vendorId]);

  const invalidateOnboarding = async () => {
    await queryClient.invalidateQueries({ queryKey: ['seller-onboarding-status'] });
  };

  const handleSaveStep = async (endpoint: string, body: unknown, nextStep: number) => {
    setBusy(true);
    setErrorMsg(null);
    setOkMsg(null);
    try {
      await apiRequest(endpoint, { method: 'POST', body: JSON.stringify(body) });
      await invalidateOnboarding();
      setManualStep(nextStep);
      setOkMsg('Progress saved cleanly. You can save and continue later anytime.');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to save step');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitFinal = async () => {
    setBusy(true);
    setErrorMsg(null);
    setOkMsg(null);
    try {
      await apiRequest('/seller/submit', { method: 'POST' });
      await invalidateOnboarding();
      setOkMsg(
        'Congratulations! Your Seller Hub onboarding application has been submitted for Admin verification.',
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Submission validation failed');
    } finally {
      setBusy(false);
    }
  };

  const canEnterStep = (stepNumber: number): boolean => {
    if (!user || !isVendor) return stepNumber === 1;
    if (stepNumber <= 3) return true;
    return Boolean(bundle?.verification.emailVerified && bundle?.verification.mobileVerified);
  };

  return (
    <PortalShell
      portalTitle="Samik Seller Hub"
      portalBadge="12-Step Seller Onboarding"
      navItems={SELLER_PORTAL_NAV}
      signInHref="/seller/login"
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-[#0F172A]">
              Become a Seller · Onboarding Wizard
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Complete dual OTP verification, business KYC, bank encryption & policy agreements.
              Save and resume anytime.
            </p>
          </div>
          {bundle && (
            <div className="flex items-center gap-2">
              <Badge
                tone={
                  bundle.account.status === 'APPROVED'
                    ? 'emerald'
                    : bundle.account.status === 'REJECTED' || bundle.account.status === 'SUSPENDED'
                      ? 'danger'
                      : 'blue'
                }
              >
                {bundle.account.status} · {bundle.completionPercentage}% COMPLETE
              </Badge>
            </div>
          )}
        </div>

        {/* Flipkart-style 12-Step Progress Tracker */}
        <div className="rounded-lg border border-[var(--border-hairline)] bg-white p-4 space-y-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[#0049C9] transition-all duration-300"
              style={{
                width: `${bundle ? bundle.completionPercentage : user && isVendor ? 8 : 0}%`,
              }}
            />
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-12">
            {WIZARD_STEPS.map((s) => {
              const unlocked = canEnterStep(s.step);
              const current = activeStep === s.step;
              return (
                <button
                  key={s.step}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => {
                    setErrorMsg(null);
                    setManualStep(s.step);
                  }}
                  className={`rounded-md border px-2 py-2 text-center text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    current
                      ? 'border-[#0049C9] bg-[#0049C9] text-white'
                      : unlocked
                        ? 'border-[var(--border-hairline)] bg-[#F8FAFC] text-[#0F172A] hover:border-[#0049C9]'
                        : 'border-[var(--border-hairline)] bg-slate-50 text-slate-400'
                  }`}
                >
                  <span className="block font-mono text-[10px] opacity-80">#{s.step}</span>
                  <span className="block truncate">{s.title}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Status Feedback Banners */}
        {bundle?.account.status === 'APPROVED' && (
          <Card className="border-emerald-300 bg-emerald-50">
            <CardBody className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-emerald-950">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                <span>
                  Seller account APPROVED! Your storefront and product catalog are active.
                </span>
              </div>
              <Link href="/seller/dashboard">
                <Button size="sm">Open Live Seller Dashboard</Button>
              </Link>
            </CardBody>
          </Card>
        )}

        {bundle?.account.adminRequestMessage && bundle.account.status === 'PENDING_DOCUMENTS' && (
          <div className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="font-bold">Admin Requested Document Re-upload / Clarification</p>
              <p className="mt-0.5">{bundle.account.adminRequestMessage}</p>
            </div>
          </div>
        )}

        {bundle?.account.rejectionReason &&
          (bundle.account.status === 'REJECTED' || bundle.account.status === 'SUSPENDED') && (
            <div className="flex items-start gap-2.5 rounded-md border border-red-300 bg-red-50 p-4 text-xs text-red-900">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
              <div>
                <p className="font-bold">Status: {bundle.account.status}</p>
                <p className="mt-0.5">Reason: {bundle.account.rejectionReason}</p>
              </div>
            </div>
          )}

        {errorMsg && <ErrorState title="Action Required" message={errorMsg} />}
        {okMsg && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
            {okMsg}
          </div>
        )}

        {/* Active Step View: reject already-signed-in non-VENDOR accounts cleanly */}
        {user && !isVendor ? (
          <RoleRouteGuard portal="SELLER" portalLabel="Seller Hub" loginHref="/seller/login">
            <div />
          </RoleRouteGuard>
        ) : !user || activeStep === 1 ? (
          <Step1AccountSection
            onRegisteredOrSignedIn={(signedInUser) => {
              if (
                signedInUser?.sellerOnboardingStatus === 'APPROVED' ||
                signedInUser?.vendorId
              ) {
                router.replace('/seller/dashboard');
                return;
              }
              void refreshUser();
              void invalidateOnboarding();
              setManualStep(2);
            }}
          />
        ) : statusQuery.isError ? (
          <ErrorState
            title="Unable to load your seller application"
            message={statusQuery.error.message}
            onRetry={() => void statusQuery.refetch()}
          />
        ) : statusQuery.isLoading || !bundle ? (
          <Skeleton className="h-80 w-full" />
        ) : activeStep === 2 ? (
          <Step2EmailOtpSection
            email={bundle.account.email}
            emailVerified={bundle.verification.emailVerified}
            onVerified={invalidateOnboarding}
            onNext={() => setManualStep(3)}
          />
        ) : activeStep === 3 ? (
          <Step3MobileOtpSection
            mobile={bundle.account.mobile}
            mobileVerified={bundle.verification.mobileVerified}
            emailVerified={bundle.verification.emailVerified}
            onVerified={invalidateOnboarding}
            onNext={() => setManualStep(4)}
          />
        ) : !bundle.verification.emailVerified || !bundle.verification.mobileVerified ? (
          <Card>
            <CardBody className="p-6 text-center space-y-3">
              <p className="text-sm font-bold text-[#0F172A]">
                Complete Both Email & Mobile OTP Verifications First
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                Email verified: {bundle.verification.emailVerified ? 'Yes' : 'No'} · Mobile verified:{' '}
                {bundle.verification.mobileVerified ? 'Yes' : 'No'}
              </p>
              <div className="flex justify-center gap-3">
                {!bundle.verification.emailVerified && (
                  <Button size="sm" onClick={() => setManualStep(2)}>
                    Verify Email OTP (Step 2)
                  </Button>
                )}
                {!bundle.verification.mobileVerified && (
                  <Button size="sm" onClick={() => setManualStep(3)}>
                    Verify Mobile OTP (Step 3)
                  </Button>
                )}
              </div>
            </CardBody>
          </Card>
        ) : (
          <div key={`${bundle.account._id}:${bundle.account.updatedAt || activeStep}`}>
            {activeStep === 4 && (
              <Step4BusinessDetails
                bundle={bundle}
                onSave={handleSaveStep}
                onPrev={() => setManualStep(3)}
                busy={busy}
              />
            )}
            {activeStep === 5 && (
              <Step5Documents
                bundle={bundle}
                onUploaded={invalidateOnboarding}
                onPrev={() => setManualStep(4)}
                onNext={() => setManualStep(6)}
              />
            )}
            {(activeStep === 6 || activeStep === 7) && (
              <Step6And7Addresses
                step={activeStep}
                bundle={bundle}
                onSave={handleSaveStep}
                onPrev={() => setManualStep(activeStep - 1)}
                busy={busy}
              />
            )}
            {activeStep === 8 && (
              <Step8BankDetails
                bundle={bundle}
                onSave={handleSaveStep}
                onPrev={() => setManualStep(7)}
                busy={busy}
              />
            )}
            {activeStep === 9 && (
              <Step9StoreProfile
                bundle={bundle}
                onSave={handleSaveStep}
                onPrev={() => setManualStep(8)}
                busy={busy}
              />
            )}
            {activeStep === 10 && (
              <Step10ProductInfo
                bundle={bundle}
                onSave={handleSaveStep}
                onPrev={() => setManualStep(9)}
                busy={busy}
              />
            )}
            {activeStep === 11 && (
              <Step11Agreements
                bundle={bundle}
                onSave={handleSaveStep}
                onPrev={() => setManualStep(10)}
                busy={busy}
              />
            )}
            {activeStep === 12 && (
              <Step12ReviewAndSubmit
                bundle={bundle}
                onSubmitApplication={handleSubmitFinal}
                onJumpStep={(step) => setManualStep(step)}
                onPrev={() => setManualStep(11)}
                busy={busy}
              />
            )}
          </div>
        )}
      </div>
    </PortalShell>
  );
}
