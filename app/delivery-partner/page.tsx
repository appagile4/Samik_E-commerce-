'use client';

import React from 'react';
import Link from 'next/link';
import { Award, Bike, CheckCircle2, Clock, FileCheck2, ShieldCheck, Smartphone, Wallet } from 'lucide-react';
import { StoreDownloadButtons } from '@/components/delivery/StoreDownloadButtons';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { useGetPublishedPoliciesQuery } from '@/store/platformApi';

export default function DeliveryPartnerLandingPage() {
  const policiesQuery = useGetPublishedPoliciesQuery();
  const deliveryPolicies = (policiesQuery.data ?? []).filter((p) =>
    p.policyType.startsWith('DELIVERY_'),
  );

  return (
    <div className="bg-[#F8FAFC]">
      <section className="bg-[#0049C9] text-white py-14 px-4 sm:px-6">
        <div className="mx-auto max-w-6xl grid gap-8 md:grid-cols-[1.3fr_0.7fr] items-center">
          <div className="space-y-5">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#FFEA05] px-3.5 py-1 text-xs font-extrabold text-[#00266B]">
              <Bike className="h-4 w-4" /> Samik Shopping Delivery Network
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
              Deliver Across Nepal. Earn Fixed Salaries, Per-Order Payouts &amp; Weekly Bonuses.
            </h1>
            <p className="text-sm sm:text-base text-white/85 max-w-2xl">
              Join Samik Shopping as a verified Delivery Partner. Complete 7-step KYC registration, download the Samik Delivery Partner Mobile App on iOS or Android, go Online, and start earning weekly payouts.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link href="/delivery-partner/register">
                <Button variant="accent" size="lg">
                  Register as New Rider
                </Button>
              </Link>
              <Link href="/delivery/login">
                <Button variant="secondary" size="lg">
                  Delivery Partner Login
                </Button>
              </Link>
              <Link href="/delivery-partner/application-status">
                <Button variant="outline" size="lg" className="border-white text-white hover:bg-white/10">
                  Check Application Status
                </Button>
              </Link>
            </div>
          </div>

          <Card className="bg-white text-slate-900 border-0 shadow-xl">
            <CardHeader title="Fast Onboarding Checklist" subtitle="Complete 7 steps online" />
            <CardBody className="space-y-2.5 text-xs">
              {[
                '1. Personal Info & Emergency Contact',
                '2. Province, District, Ward & Operating Zone',
                '3. Vehicle Details (Cycle / Bike / Scooter / Van)',
                '4. Government ID & Driving License KYC',
                '5. Payout Bank Account Details',
                '6. Work Shift & Distance Preferences',
                '7. Submit KYC & Download Rider App to Start Service',
              ].map((s) => (
                <div key={s} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0049C9]" />
                  <span>{s}</span>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
      </section>

      <section id="earnings" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 space-y-10">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Wallet,
              title: 'Multiple Pay Models (A-G)',
              desc: 'Per-delivery, distance-based, base + km, fixed daily/weekly/monthly salary, or hybrid guaranteed earnings.',
            },
            {
              icon: Award,
              title: 'Milestone Incentives',
              desc: 'Weekly 50-delivery sprints, monthly loyalty bonuses, peak hour allowances & joining bonuses.',
            },
            {
              icon: Clock,
              title: 'Flexible Shifts',
              desc: 'Toggle online/offline anytime with live task offer timers and nearby store pickup prioritization.',
            },
            {
              icon: FileCheck2,
              title: 'COD Transparency',
              desc: 'Record cash & QR COD collections cleanly per delivery with automated reconciliation.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title}>
                <CardBody className="space-y-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-[#0049C9]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-bold">{item.title}</h3>
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{item.desc}</p>
                </CardBody>
              </Card>
            );
          })}
        </div>

        {/* Dedicated App Download Section */}
        <div id="app-download" className="scroll-mt-20">
          <Card className="border-[#BFDBFE] bg-gradient-to-r from-[#EFF6FF] to-white">
            <CardBody className="flex flex-wrap items-center justify-between gap-6 p-6 sm:p-8">
              <div className="max-w-xl space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0049C9] px-3 py-1 text-[11px] font-bold text-white">
                  <Smartphone className="h-3.5 w-3.5" /> Official Samik Rider Mobile App
                </span>
                <h2 className="text-2xl font-extrabold text-[#0F172A]">
                  Download the Delivery Partner App on App Store &amp; Google Play
                </h2>
                <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
                  Complete your 7-step KYC registration, wait for approval, then download the Samik Delivery Boy App and sign in with your account to accept orders, verify OTP drops, and start earning across Nepal.
                </p>
              </div>
              <StoreDownloadButtons dark />
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Published Delivery Partner Policies &amp; Agreements"
            subtitle="Transparent terms managed under Admin Policy Versioning"
            action={<ShieldCheck className="h-5 w-5 text-[#0049C9]" />}
          />
          <CardBody className="space-y-3">
            {deliveryPolicies.length === 0 ? (
              <p className="text-xs text-[var(--ink-secondary)]">
                Standard Delivery Partner Agreement, Earnings Policy, Incentive Policy, and COD Handling terms are presented inside Step 7 of onboarding.
              </p>
            ) : (
              deliveryPolicies.map((pol) => (
                <div key={pol.id} className="rounded-md border border-[var(--border-hairline)] p-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold">{pol.title}</h4>
                    <span className="text-xs font-mono text-[#0049C9]">v{pol.version}</span>
                  </div>
                  {pol.summary && <p className="mt-1 text-xs text-[var(--ink-secondary)]">{pol.summary}</p>}
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </section>
    </div>
  );
}
