'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Lock } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/Button';

export interface BottomSheetModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  mode?: 'form' | 'inspect';
  size?: 'md' | 'lg' | 'xl';
  badge?: React.ReactNode;
  headerActions?: React.ReactNode;
  saveLabel?: string;
  discardLabel?: string;
  submitVariant?: ButtonProps['variant'];
  saveDisabled?: boolean;
  saving?: boolean;
  statusHint?: string;
  footerActions?: React.ReactNode;
  onSave?: () => void | Promise<void>;
  onDiscard: () => void;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<BottomSheetModalProps['size']>, string> = {
  md: 'max-w-2xl',
  lg: 'max-w-4xl',
  xl: 'max-w-5xl',
};

export function BottomSheetModal({
  open,
  title,
  subtitle,
  mode = 'form',
  size = 'lg',
  badge,
  headerActions,
  saveLabel = 'Save Changes',
  discardLabel,
  submitVariant = 'primary',
  saveDisabled = false,
  saving = false,
  statusHint,
  footerActions,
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

  const resolvedDiscardLabel =
    discardLabel ?? (mode === 'inspect' ? 'Close' : 'Discard');

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!saving && !saveDisabled && onSave) {
      void onSave();
    }
  };

  const lockPillText =
    mode === 'inspect' ? 'Use Close or an action below' : 'Save or Discard to close';

  const footerContent = (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5 sm:px-6 transition-colors ${
        lockedHint ? 'ring-2 ring-inset ring-amber-400 bg-amber-50/70' : ''
      }`}
    >
      <p className="text-xs text-[#64748B]">
        {lockedHint
          ? mode === 'inspect'
            ? 'Sheet stays open to prevent accidental loss. Click Close or choose an action.'
            : `Changes are preserved. Click ${saveLabel} or ${resolvedDiscardLabel} below to close.`
          : statusHint ||
            (mode === 'inspect'
              ? 'Sheet stays anchored until you close or apply an action.'
              : 'Changes stay open safely until you Save or Discard.')}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={saving}
          onClick={onDiscard}
        >
          {resolvedDiscardLabel}
        </Button>
        {mode === 'inspect' ? (
          footerActions
        ) : (
          <Button
            type="submit"
            size="sm"
            variant={submitVariant}
            disabled={saveDisabled}
            loading={saving}
          >
            {saveLabel}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          {/* Backdrop does NOT close the sheet until explicit Save/Action or Discard/Close */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setLockedHint(true)}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1.5px]"
          />

          <motion.div
            initial={{ y: '100%', opacity: 0.92 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.92 }}
            transition={{ type: 'spring', damping: 32, stiffness: 340, mass: 0.85 }}
            onClick={(e) => e.stopPropagation()}
            className={`relative z-10 flex max-h-[92vh] w-full ${SIZE_CLASSES[size]} flex-col overflow-hidden rounded-t-2xl border-x border-t border-[#E2E8F0] bg-white shadow-[0_-12px_40px_-8px_rgba(15,23,42,0.18)]`}
          >
            {/* Drag handle indicator */}
            <div className="flex justify-center bg-white pt-2.5 pb-1">
              <div className="h-1 w-10 rounded-full bg-slate-300" />
            </div>

            {/* Sheet Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:px-6">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold tracking-tight text-[#0F172A]">{title}</h3>
                  {badge}
                </div>
                {subtitle && <p className="text-xs text-[#64748B] leading-relaxed">{subtitle}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {headerActions}
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    lockedHint
                      ? 'border-amber-400 bg-amber-50 text-amber-800'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
                  }`}
                >
                  <Lock className="h-3 w-3 shrink-0" />
                  {lockPillText}
                </span>
              </div>
            </div>

            {/* Scrollable Body + Sticky Action Footer */}
            {mode === 'form' ? (
              <form onSubmit={handleFormSubmit} className="flex min-h-0 flex-1 flex-col">
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
                  {children}
                </div>
                {footerContent}
              </form>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
                  {children}
                </div>
                {footerContent}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
