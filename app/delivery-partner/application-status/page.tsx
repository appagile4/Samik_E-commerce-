'use client';

import React from 'react';
import Link from 'next/link';
import { Bike, CheckCircle2, FileText, Smartphone } from 'lucide-react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { StoreDownloadButtons } from '@/components/delivery/StoreDownloadButtons';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { useGetMyDeliveryProfileQuery } from '@/store/platformApi';

function DeliveryPartnerApplicationStatusContent() {
  const { user } = useAppContext();
  const profileQuery = useGetMyDeliveryProfileQuery(undefined, { skip: !user });
  const app = profileQuery.data?.application as
    | { applicationId?: string; status?: string; currentStep?: number; rejectionReason?: string | null }
    | undefined;
  const partner = profileQuery.data?.partner as { status?: string } | undefined;

  const effStatus = partner?.status || app?.status || 'NOT_STARTED';
  const isApproved = effStatus === 'APPROVED' || effStatus === 'ACTIVE';

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
      <Card>
        <CardHeader
          title="Delivery Partner Application Status"
          subtitle={app?.applicationId ? `Application ID: ${app.applicationId}` : 'Track KYC progress'}
          action={<Badge tone={isApproved ? 'emerald' : 'amber'}>{effStatus}</Badge>}
        />
        <CardBody className="space-y-4 text-xs">
          <p className="text-sm text-[var(--ink-primary)]">
            {!user
              ? 'Register as a Delivery Partner on the web to submit KYC, or sign in inside the Samik Delivery Partner Mobile App once approved.'
              : isApproved
                ? 'Your Delivery Partner profile is approved! Download the official Samik Delivery Partner Mobile App and sign in with your registered email and password to go Online.'
                : effStatus === 'SUBMITTED'
                  ? 'Your registration is complete and currently under Delivery Operations KYC verification. Once approved, sign in on the Samik Delivery Mobile App to begin your service.'
                  : `Your KYC application is at step ${app?.currentStep ?? 1} of 7 (${effStatus}).`}
          </p>
          {app?.rejectionReason && (
            <div className="rounded border border-red-200 bg-red-50 p-3 text-red-700 font-semibold">
              Reason: {app.rejectionReason}
            </div>
          )}
          <div className="flex flex-wrap gap-3 pt-2">
            {!user ? (
              <Link href="/delivery-partner#app-download">
                <Button>
                  <Bike className="h-4 w-4" /> Download Delivery Partner App
                </Button>
              </Link>
            ) : isApproved ? (
              <Link href="/delivery-partner#app-download">
                <Button>
                  <CheckCircle2 className="h-4 w-4" /> Download Rider App to Start
                </Button>
              </Link>
            ) : (
              <Link href="/delivery/onboarding">
                <Button>
                  <FileText className="h-4 w-4" /> View / Resume 7-Step KYC Wizard
                </Button>
              </Link>
            )}
          </div>
        </CardBody>
      </Card>

      <Card className="border-[#BFDBFE] bg-[#EFF6FF]/60">
        <CardBody className="space-y-4 p-6">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0049C9]">
            <Smartphone className="h-5 w-5" />
            <span>Start Your Delivery Service on the Samik Delivery Partner App</span>
          </div>
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            Download the mobile application on iOS or Android and log in with your registered Delivery Partner email &amp; password once KYC verification is complete.
          </p>
          <StoreDownloadButtons dark />
        </CardBody>
      </Card>
    </div>
  );
}

export default function DeliveryPartnerApplicationStatusPage() {
  return (
    <RoleRouteGuard
      portal="DELIVERY"
      portalLabel="Delivery Partner"
      loginHref="/delivery/login"
      registerHref="/delivery-partner/register"
      registerLabel="Register Rider Account"
    >
      <DeliveryPartnerApplicationStatusContent />
    </RoleRouteGuard>
  );
}
