'use client';

import React, { useState } from 'react';
import { Smartphone } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';

const IOS_APP_URL = process.env.NEXT_PUBLIC_DELIVERY_APP_IOS_URL || '';
const ANDROID_APP_URL = process.env.NEXT_PUBLIC_DELIVERY_APP_ANDROID_URL || '';

export function StoreDownloadButtons({ dark = true }: { dark?: boolean }) {
  const [infoOpen, setInfoOpen] = useState<'IOS' | 'ANDROID' | null>(null);

  const handleOpen = (platform: 'IOS' | 'ANDROID') => {
    const targetUrl = platform === 'IOS' ? IOS_APP_URL : ANDROID_APP_URL;
    if (targetUrl) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    setInfoOpen(platform);
  };

  const btnClass = dark
    ? 'inline-flex items-center gap-3 rounded-xl bg-[#0F172A] px-4 py-2.5 text-left text-white shadow-sm ring-1 ring-white/15 transition-all hover:bg-[#1E293B] cursor-pointer'
    : 'inline-flex items-center gap-3 rounded-xl bg-white px-4 py-2.5 text-left text-[#0F172A] shadow-sm ring-1 ring-[#CBD5E1] transition-all hover:bg-[#F8FAFC] cursor-pointer';

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => handleOpen('IOS')} className={btnClass}>
          <svg viewBox="0 0 24 24" className="h-6 w-6 fill-current shrink-0" aria-hidden="true">
            <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.79-.96 2.84 1.04.08 2.08-.52 2.72-1.3z" />
          </svg>
          <div>
            <p className="text-[10px] font-medium leading-none opacity-80">Download on the</p>
            <p className="text-sm font-bold leading-tight">App Store</p>
          </div>
        </button>

        <button type="button" onClick={() => handleOpen('ANDROID')} className={btnClass}>
          <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true">
            <path fill="#34A853" d="M3.61 1.814L13.793 12 3.61 22.186a1.75 1.75 0 0 1-.464-1.22V3.034c0-.476.178-.905.464-1.22z" />
            <path fill="#4285F4" d="M17.27 8.523l-3.477 3.477 3.477 3.477 3.928-2.253c.72-.413.72-1.999 0-2.412l-3.928-2.289z" />
            <path fill="#FBBC05" d="M3.61 22.186L13.793 12l3.477 3.477-12.567 7.21a1.72 1.72 0 0 1-1.093-.501z" />
            <path fill="#EA4335" d="M17.27 8.523L4.703 1.313a1.72 1.72 0 0 0-1.093.501L13.793 12l3.477-3.477z" />
          </svg>
          <div>
            <p className="text-[10px] font-medium uppercase leading-none opacity-80">Get it on</p>
            <p className="text-sm font-bold leading-tight">Google Play</p>
          </div>
        </button>
      </div>

      <Modal
        open={Boolean(infoOpen)}
        onClose={() => setInfoOpen(null)}
        title={`Samik Delivery Partner App (${infoOpen === 'IOS' ? 'Apple App Store' : 'Google Play Store'})`}
      >
        <div className="space-y-3 text-xs text-[var(--ink-secondary)]">
          <div className="flex items-center gap-2 text-[#0049C9] font-bold">
            <Smartphone className="h-5 w-5" />
            <span>Samik Delivery Boy Mobile Application</span>
          </div>
          <p>
            Download the official Samik Delivery Partner Mobile App on the Apple App Store or Google Play Store and sign in with your verified Delivery Partner email &amp; password (`Shopixo_App` iOS &amp; Android build) to start accepting deliveries and earning payouts.
          </p>
          <p className="rounded bg-[var(--surface-canvas)] p-2.5 font-mono text-[11px] border border-[var(--border-hairline)]">
            Store distribution link can be configured via NEXT_PUBLIC_DELIVERY_APP_
            {infoOpen === 'IOS' ? 'IOS' : 'ANDROID'}_URL when published to App Store / Play Console.
          </p>
        </div>
      </Modal>
    </>
  );
}
