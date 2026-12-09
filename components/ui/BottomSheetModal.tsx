'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export interface BottomSheetModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  saveLabel?: string;
  discardLabel?: string;
  saving?: boolean;
  onSave: () => void | Promise<void>;
  onDiscard: () => void;
  children: React.ReactNode;
}

export function BottomSheetModal({
  open,
  title,
  subtitle,
  saveLabel = 'Save Changes',
  discardLabel = 'Discard',
  saving = false,
  onSave,
  onDiscard,
  children,
}: BottomSheetModalProps) {
  const [lockedHint, setLockedHint] = useState(false);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setLockedHint(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown, true);
      setLockedHint(false);
    };
  }, [open]);

  useEffect(() => {
    if (!lockedHint) return;
    const timer = setTimeout(() => setLockedHint(false), 1800);
    return () => clearTimeout(timer);
  }, [lockedHint]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!saving) {
      void onSave();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          {/* Backdrop does NOT close the sheet until Save or Discard */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setLockedHint(true)}
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ y: '100%', opacity: 0.85 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.85 }}
            transition={{ type: 'spring', damping: 30, stiffness: 320, mass: 0.9 }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border-x border-t border-[#E2E8F0] bg-white shadow-2xl"
          >
            {/* Drag handle bar */}
            <div className="flex justify-center bg-white pt-3 pb-1">
              <div className="h-1.5 w-12 rounded-full bg-slate-300" />
            </div>

            {/* Sheet header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-6 py-3.5">
              <div>
                <h3 className="text-base font-extrabold text-[#0F172A]">{title}</h3>
                {subtitle && <p className="text-xs text-[#64748B]">{subtitle}</p>}
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                  lockedHint
                    ? 'border-amber-400 bg-amber-50 text-amber-800'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
                }`}
              >
                <Lock className="h-3 w-3" />
                Save or Discard to close
              </span>
            </div>

            {/* Scrollable body + sticky Save/Discard footer */}
            <form onSubmit={handleFormSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>

              <div
                className={`flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4 transition-all ${
                  lockedHint ? 'ring-2 ring-inset ring-amber-400 bg-amber-50/70' : ''
                }`}
              >
                <p className="text-xs text-[#64748B]">
                  {lockedHint
                    ? 'Changes are preserved. Click Save Changes or Discard below to close.'
                    : 'Changes stay open safely until you Save or Discard.'}
                </p>
                <div className="flex items-center gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={onDiscard}
                  >
                    {discardLabel}
                  </Button>
                  <Button type="submit" loading={saving}>
                    {saveLabel}
                  </Button>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
