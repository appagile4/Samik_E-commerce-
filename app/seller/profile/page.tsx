'use client';

import React from 'react';
import Link from 'next/link';
import {
  Building2,
  CheckCircle2,
  FileCheck2,
  Landmark,
  Mail,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { SellerStatusBadge, formatDateTime } from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { useGetSellerProfileQuery } from '@/store/sellerApi';

export default function SellerProfilePage() {
  const { user } = useAppContext();
  const profileQuery = useGetSellerProfileQuery();

  const data = (profileQuery.data ?? {}) as {
    account?: Record<string, unknown>;
    profile?: Record<string, unknown>;
    businessDetails?: Record<string, unknown>;
    businessAddress?: Record<string, unknown>;
    pickupAddresses?: Array<Record<string, unknown>>;
    bankDetails?: Record<string, unknown>;
    storeProfile?: Record<string, unknown>;
    documents?: Array<Record<string, unknown>>;
    verification?: Record<string, unknown>;
  };

  const account = data.account ?? {};
  const business = data.businessDetails ?? {};
  const address = data.businessAddress ?? {};
  const bank = data.bankDetails ?? {};
  const docs = data.documents ?? [];
  const statusStr = String(account.status || user?.sellerOnboardingStatus || 'PENDING');

  return (
    <SellerPortalShell
      title="Seller Profile & KYC Verification"
      subtitle="Business identity, tax credentials, verified documents, and masked banking record"
      allowPendingSeller
      actions={
        <Link href="/seller/onboarding">
          <Button size="sm" variant="outline">
            Update Onboarding / KYC
          </Button>
        </Link>
      }
    >
      {profileQuery.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Verification Status Banner */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E8F0FE] text-[#0049C9]">
                {statusStr === 'APPROVED' ? (
                  <ShieldCheck className="h-6 w-6" />
                ) : (
                  <ShieldAlert className="h-6 w-6" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-base font-extrabold text-[#0F172A]">
                    {String(business.displayName || business.legalBusinessName || user?.fullName || 'Seller Account')}
                  </h2>
                  <SellerStatusBadge status={statusStr} />
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  Seller ID:{' '}
                  <span className="font-mono font-semibold text-[#0F172A]">
                    {String(account.sellerCode || account.sellerId || user?.vendorId || 'Draft')}
                  </span>{' '}
                  · Onboarding Progress: {String(account.completionPercentage ?? 0)}%
                </p>
                {Boolean(account.rejectionReason) && (
                  <p className="mt-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-xs font-semibold text-[#B91C1C]">
                    Rejection / Action Note: {String(account.rejectionReason)}
                  </p>
                )}
              </div>
            </div>
            <Link href="/seller/settings">
              <Button size="sm">Manage Security & Settings</Button>
            </Link>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Account & Contact */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
                <CheckCircle2 className="h-4 w-4 text-[#0049C9]" /> Contact & Verification
              </h3>
              <div className="grid gap-2.5 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-[#F8FAFC] px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-[#64748B]">
                    <Mail className="h-3.5 w-3.5" /> Email
                  </span>
                  <span className="font-semibold text-[#0F172A]">
                    {String(account.email || user?.email || '—')} (
                    {user?.emailVerified ? 'Verified' : 'Pending'})
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-[#F8FAFC] px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-[#64748B]">
                    <Phone className="h-3.5 w-3.5" /> Mobile
                  </span>
                  <span className="font-semibold text-[#0F172A]">
                    {String(account.mobileNumber || user?.phone || '—')}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-[#F8FAFC] px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-[#64748B]">
                    <MapPin className="h-3.5 w-3.5" /> Registered Address
                  </span>
                  <span className="text-right font-semibold text-[#0F172A]">
                    {address.city
                      ? `${String(address.addressLine1 || '')}, ${String(address.city)}, ${String(address.state || '')} ${String(address.pinCode || '')}`
                      : 'Not configured'}
                  </span>
                </div>
              </div>
            </div>

            {/* Legal & Tax Business Profile */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
                <Building2 className="h-4 w-4 text-[#0049C9]" /> Business & Tax Registration
              </h3>
              <div className="grid gap-2.5 text-xs">
                <div className="flex justify-between rounded-lg bg-[#F8FAFC] px-3 py-2">
                  <span className="text-[#64748B]">Legal Business Name</span>
                  <span className="font-semibold text-[#0F172A]">
                    {String(business.legalBusinessName || '—')}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-[#F8FAFC] px-3 py-2">
                  <span className="text-[#64748B]">Business Type</span>
                  <span className="font-semibold text-[#0F172A]">
                    {String(business.businessType || '—')}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-[#F8FAFC] px-3 py-2">
                  <span className="text-[#64748B]">PAN Number</span>
                  <span className="font-mono font-semibold text-[#0F172A]">
                    {String(business.panNumber || '—')}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-[#F8FAFC] px-3 py-2">
                  <span className="text-[#64748B]">VAT / GSTIN</span>
                  <span className="font-mono font-semibold text-[#0F172A]">
                    {String(business.gstNumber || business.vatNumber || 'Non-VAT / Exempt')}
                  </span>
                </div>
              </div>
            </div>

            {/* Protected Masked Banking Record */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
                <Landmark className="h-4 w-4 text-[#0049C9]" /> Protected Settlement Bank Account
              </h3>
              <div className="grid gap-2.5 text-xs">
                <div className="flex justify-between rounded-lg bg-[#F8FAFC] px-3 py-2">
                  <span className="text-[#64748B]">Account Holder</span>
                  <span className="font-semibold text-[#0F172A]">
                    {String(bank.accountHolderName || '—')}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-[#F8FAFC] px-3 py-2">
                  <span className="text-[#64748B]">Bank & Branch</span>
                  <span className="font-semibold text-[#0F172A]">
                    {bank.bankName ? `${String(bank.bankName)} (${String(bank.branchName || 'Main')})` : '—'}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-[#F8FAFC] px-3 py-2">
                  <span className="text-[#64748B]">Masked Account No.</span>
                  <span className="font-mono font-bold text-[#0F172A]">
                    {String(bank.maskedAccountNumber || 'Protected / Not saved')}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-[#F8FAFC] px-3 py-2">
                  <span className="text-[#64748B]">Bank Verification</span>
                  <SellerStatusBadge status={String(bank.verificationStatus || 'PENDING')} />
                </div>
              </div>
            </div>

            {/* Submitted KYC Documents */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
                <FileCheck2 className="h-4 w-4 text-[#0049C9]" /> Verification Documents ({docs.length})
              </h3>
              {docs.length === 0 ? (
                <p className="text-xs text-[#64748B]">No KYC documents uploaded yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {docs.map((doc, i) => (
                    <div
                      key={String(doc._id || i)}
                      className="flex items-center justify-between rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] px-3 py-2"
                    >
                      <div>
                        <p className="font-bold text-[#0F172A]">
                          {String(doc.documentType || doc.docType || 'DOCUMENT').replace(/_/g, ' ')}
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          {String(doc.originalFileName || 'Encrypted KYC upload')} ·{' '}
                          {formatDateTime(doc.createdAt as string)}
                        </p>
                      </div>
                      <SellerStatusBadge
                        status={String(doc.status || (doc.verified ? 'VERIFIED' : 'PENDING'))}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </SellerPortalShell>
  );
}
