'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  LifeBuoy,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import {
  CUSTOMER_POLICY_DOCUMENTS,
  CUSTOMER_POLICY_LINKS,
  type CustomerPolicyDocument,
  type CustomerPolicyType,
  type LivePublishedPolicyDto,
  type LiveReturnPolicyDto,
  parsePolicyMarkdownToSections,
} from '@/lib/customer-policies';

interface Props {
  policyKey: CustomerPolicyType | 'ALL';
}

function isSubstantialLivePolicy(live: LivePublishedPolicyDto | undefined): boolean {
  if (!live) return false;
  const trimmed = (live.contentMarkdown || '').trim();
  if (!trimmed) return false;
  if (live.version && live.version !== '1.0.0') return true;
  return trimmed.length >= 280;
}

export function CustomerPolicyDocumentView({ policyKey }: Props) {
  const [livePolicies, setLivePolicies] = useState<LivePublishedPolicyDto[]>([]);
  const [returnConfigs, setReturnConfigs] = useState<LiveReturnPolicyDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [polRes, retRes] = await Promise.all([
          apiRequest<LivePublishedPolicyDto[]>('/policies/published', { skipAuth: true }).catch(
            () => [],
          ),
          apiRequest<LiveReturnPolicyDto[]>('/return-policies', { skipAuth: true }).catch(() => []),
        ]);
        if (!active) return;
        setLivePolicies(Array.isArray(polRes) ? polRes : []);
        setReturnConfigs(Array.isArray(retRes) ? retRes : []);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const globalReturnPolicy = useMemo(
    () => returnConfigs.find((r) => (r as LiveReturnPolicyDto & { isActive?: boolean }).isActive !== false) ?? returnConfigs[0] ?? null,
    [returnConfigs],
  );

  const resolvedDocs = useMemo<CustomerPolicyDocument[]>(() => {
    const keys: CustomerPolicyType[] =
      policyKey === 'ALL'
        ? ['CUSTOMER_TERMS', 'RETURNS_REFUNDS_POLICY', 'CANCELLATION_POLICY', 'PRIVACY_POLICY']
        : [policyKey];

    return keys.map((key) => {
      const base = CUSTOMER_POLICY_DOCUMENTS[key];
      const live = livePolicies.find((p) => p.policyType === key);
      const useLive = isSubstantialLivePolicy(live);

      const sections =
        useLive && live
          ? (() => {
              const parsed = parsePolicyMarkdownToSections(live.contentMarkdown);
              return parsed.length > 0 ? parsed : base.sections;
            })()
          : base.sections;

      const updatedHighlights = [...base.highlights];
      if (key === 'RETURNS_REFUNDS_POLICY' && globalReturnPolicy) {
        if (typeof globalReturnPolicy.returnWindowDays === 'number') {
          updatedHighlights[0] = {
            label: 'Standard Return Window',
            value: `${globalReturnPolicy.returnWindowDays} Days from Delivery`,
          };
        }
        const modes = [
          'Refund',
          globalReturnPolicy.replacementAllowed !== false ? 'Replacement' : null,
          globalReturnPolicy.exchangeAllowed !== false ? 'Variant Exchange' : null,
        ]
          .filter(Boolean)
          .join(', ');
        if (modes) {
          updatedHighlights[1] = { label: 'Resolution Options', value: modes };
        }
      }

      const formattedDate =
        useLive && (live?.publishedAt || live?.effectiveDate)
          ? new Date(live.publishedAt || live.effectiveDate!).toLocaleDateString('en-NP', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
            })
          : base.lastUpdated;

      return {
        ...base,
        title: useLive && live?.title ? live.title : base.title,
        summary: useLive && live?.summary ? live.summary : base.summary,
        version: useLive && live?.version ? live.version : base.version,
        lastUpdated: formattedDate,
        highlights: updatedHighlights,
        sections,
      };
    });
  }, [policyKey, livePolicies, globalReturnPolicy]);

  const activeDoc = resolvedDocs[0];

  return (
    <div className="bg-[#F8FAFC] py-8 sm:py-10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Top Policy Navigation Strip */}
        <div className="mb-6 rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0049C9]">
                Samik Shopping Nepal · Consumer Legal Center
              </p>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#0F172A] sm:text-3xl">
                {policyKey === 'ALL'
                  ? 'Customer Terms, Return, Cancellation & Privacy Policies'
                  : activeDoc.title}
              </h1>
              <p className="mt-1.5 max-w-3xl text-sm text-[#475569]">
                {policyKey === 'ALL'
                  ? 'Review official Samik Shopping Nepal marketplace terms, return and replacement timelines, order cancellation rules, and privacy & account deletion protections.'
                  : activeDoc.subtitle}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-3 py-1 text-xs font-bold text-[#0049C9]">
                <ShieldCheck className="h-3.5 w-3.5" />
                {loading
                  ? 'Syncing live policy...'
                  : `Version ${activeDoc.version} · ${activeDoc.lastUpdated}`}
              </span>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2 border-t border-[#E2E8F0] pt-4">
            <Link
              href="/policies"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                policyKey === 'ALL'
                  ? 'bg-[#00266B] text-white'
                  : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#0049C9] hover:text-[#0049C9]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              All Policies
            </Link>
            {CUSTOMER_POLICY_LINKS.map((item) => {
              const selected = policyKey === item.policyType;
              return (
                <Link
                  key={item.policyType}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                    selected
                      ? 'bg-[#00266B] text-white'
                      : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#0049C9] hover:text-[#0049C9]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Highlights & Quick Controls */}
        <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          {/* Left Sticky Navigation & Account Actions */}
          <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
            {policyKey !== 'ALL' && (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                  In This Policy
                </p>
                <nav aria-label="Policy sections" className="mt-3 space-y-1.5">
                  {activeDoc.sections.map((section) => (
                    <a
                      key={section.id}
                      href={`#${section.id}`}
                      className="block rounded-md px-2.5 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] hover:text-[#00266B]"
                    >
                      {section.heading}
                    </a>
                  ))}
                </nav>
              </div>
            )}

            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm space-y-3">
              <p className="text-xs font-extrabold text-[#0F172A]">Customer Privacy & Controls</p>
              <p className="text-xs leading-relaxed text-[#475569]">
                Need to manage your password, active sessions, or permanently delete your customer
                account?
              </p>
              <Link
                href="/account?tab=security"
                className="inline-flex w-full items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Trash2 className="h-3.5 w-3.5" />
                  Security & Delete Account
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/support"
                className="inline-flex w-full items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-bold text-[#0F172A] hover:border-[#0049C9] hover:text-[#0049C9]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <LifeBuoy className="h-3.5 w-3.5 text-[#0049C9]" />
                  Contact Customer Support
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </aside>

          {/* Main Policy Content Column */}
          <div className="space-y-6">
            {resolvedDocs.map((doc) => (
              <article
                key={doc.policyType}
                className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm sm:p-8"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
                  <div>
                    <span className="inline-block rounded bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#0049C9]">
                      {doc.navLabel}
                    </span>
                    <h2 className="mt-2 text-xl font-extrabold text-[#0F172A] sm:text-2xl">
                      {doc.title}
                    </h2>
                    <p className="mt-1 text-sm text-[#475569]">{doc.summary}</p>
                  </div>
                  <div className="text-right text-xs text-[#64748B]">
                    <p className="font-semibold text-[#0F172A]">Version {doc.version}</p>
                    <p>Updated {doc.lastUpdated}</p>
                  </div>
                </div>

                {/* Key Highlights Grid */}
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {doc.highlights.map((h) => (
                    <div
                      key={h.label}
                      className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5"
                    >
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                        {h.label}
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-[#0F172A]">{h.value}</p>
                    </div>
                  ))}
                </div>

                {/* Live configurable Return Policy Banner when applicable */}
                {doc.policyType === 'RETURNS_REFUNDS_POLICY' && globalReturnPolicy && (
                  <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-900">
                      <RefreshCw className="h-4 w-4 text-emerald-700" />
                      Active Marketplace Return Configuration
                    </div>
                    <p className="mt-1.5 text-xs text-emerald-900">
                      Return window: <strong>{globalReturnPolicy.returnWindowDays ?? 7} days</strong>
                      {' · '}
                      Replacements:{' '}
                      <strong>
                        {globalReturnPolicy.replacementAllowed !== false ? 'Enabled' : 'Restricted'}
                      </strong>
                      {' · '}
                      Variant exchanges:{' '}
                      <strong>
                        {globalReturnPolicy.exchangeAllowed !== false ? 'Enabled' : 'Restricted'}
                      </strong>
                      {globalReturnPolicy.restockingFeePct &&
                      Number(globalReturnPolicy.restockingFeePct) > 0
                        ? ` · Restocking fee: ${globalReturnPolicy.restockingFeePct}%`
                        : ' · Zero standard restocking fee'}
                    </p>
                    {globalReturnPolicy.exclusionsNote && (
                      <p className="mt-1 text-xs text-emerald-800">
                        Exclusions note: {globalReturnPolicy.exclusionsNote}
                      </p>
                    )}
                    {Array.isArray(globalReturnPolicy.allowedReasons) &&
                      globalReturnPolicy.allowedReasons.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {globalReturnPolicy.allowedReasons.map((reason) => (
                            <span
                              key={reason}
                              className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900 border border-emerald-200"
                            >
                              <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                              {reason.replace(/_/g, ' ')}
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                )}

                {/* Sections */}
                <div className="mt-6 space-y-6">
                  {doc.sections.map((section) => (
                    <section key={section.id} id={section.id} className="scroll-mt-24 space-y-2.5">
                      <h3 className="text-base font-extrabold text-[#00266B]">{section.heading}</h3>
                      {(section.paragraphs || []).map((p, idx) => (
                        <p key={idx} className="text-sm leading-relaxed text-[#334155]">
                          {p}
                        </p>
                      ))}
                      {(section.bullets || []).length > 0 && (
                        <ul className="space-y-1.5 pl-4 text-sm text-[#334155]">
                          {section.bullets!.map((b, idx) => (
                            <li key={idx} className="list-disc leading-relaxed">
                              {b}
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>

                {policyKey === 'ALL' && (
                  <div className="mt-6 border-t border-[#E2E8F0] pt-4">
                    <Link
                      href={doc.slug}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0049C9] hover:underline"
                    >
                      Open standalone {doc.navLabel} page
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
