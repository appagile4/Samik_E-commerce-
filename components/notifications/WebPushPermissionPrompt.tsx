'use client';

import React, { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, ShieldCheck, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  enableBrowserPushNotifications,
  getBrowserPushEnvironment,
} from '@/lib/push-notifications';
import { resolveFirebaseRuntimeConfig } from '@/lib/firebase/config';
import { fetchBackendPushCapabilities } from '@/lib/firebase/messaging';

const PROMPT_DISMISS_STORAGE_KEY = 'shopixo_web_push_prompt_state_v1';

interface DismissState {
  count: number;
  dismissedUntil: number;
}

function readDismissState(): DismissState {
  if (typeof window === 'undefined') return { count: 0, dismissedUntil: 0 };
  try {
    const raw = window.localStorage.getItem(PROMPT_DISMISS_STORAGE_KEY);
    if (!raw) return { count: 0, dismissedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<DismissState>;
    return {
      count: typeof parsed.count === 'number' ? parsed.count : 0,
      dismissedUntil: typeof parsed.dismissedUntil === 'number' ? parsed.dismissedUntil : 0,
    };
  } catch {
    return { count: 0, dismissedUntil: 0 };
  }
}

function saveDismissState(state: DismissState) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROMPT_DISMISS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage limits
  }
}

interface WebPushPermissionPromptProps {
  userId?: string | null;
  onSubscribed?: () => void;
}

export function WebPushPermissionPrompt({ userId, onSubscribed }: WebPushPermissionPromptProps) {
  const [visible, setVisible] = useState(false);
  const [iosHintMode, setIosHintMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!userId || typeof window === 'undefined') {
      const resetTimer = window.setTimeout(() => setVisible(false), 0);
      return () => window.clearTimeout(resetTimer);
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const env = getBrowserPushEnvironment();
      const dismissState = readDismissState();
      if (dismissState.dismissedUntil > Date.now()) {
        return;
      }

      if (env.requiresIosHomeScreenInstall) {
        if (!cancelled) {
          setIosHintMode(true);
          setVisible(true);
        }
        return;
      }

      if (!env.supported || env.permission !== 'default') {
        return;
      }

      const caps = await fetchBackendPushCapabilities();
      const runtimeCfg = resolveFirebaseRuntimeConfig(caps?.fcmWebVapidKey);
      const canEnablePush =
        Boolean(caps?.fcmConfigured && runtimeCfg.configured) ||
        Boolean(caps?.legacyWebPushReady && caps?.vapidPublicKey);

      if (!canEnablePush || cancelled) {
        return;
      }

      setIosHintMode(false);
      setVisible(true);
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [userId]);

  if (!visible || !userId) return null;

  const handleDismiss = () => {
    const prev = readDismissState();
    const nextCount = prev.count + 1;
    // Snooze 7 days on first dismissal, 30 days on repeat dismissals
    const snoozeDays = nextCount >= 2 ? 30 : 7;
    saveDismissState({
      count: nextCount,
      dismissedUntil: Date.now() + snoozeDays * 24 * 60 * 60 * 1000,
    });
    setVisible(false);
  };

  const handleEnable = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await enableBrowserPushNotifications();
    setBusy(false);

    if (res.ok) {
      setFeedback({ ok: true, text: res.message });
      onSubscribed?.();
      window.setTimeout(() => setVisible(false), 1800);
      return;
    }

    setFeedback({ ok: false, text: res.message });
    if (res.permission === 'denied') {
      // Do not keep asking users who denied browser notifications
      saveDismissState({
        count: 99,
        dismissedUntil: Date.now() + 90 * 24 * 60 * 60 * 1000,
      });
      window.setTimeout(() => setVisible(false), 3200);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Enable Web Push Notifications"
      className="fixed bottom-4 right-4 z-50 w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-[#CBD5E1] bg-white p-4 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF3FC] text-[#0049C9]">
            {iosHintMode ? (
              <Smartphone className="h-5 w-5" />
            ) : (
              <BellRing className="h-5 w-5" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[#0B235B]">
              {iosHintMode ? 'Install App for iPhone Alerts' : 'Enable Instant Browser Alerts'}
            </h3>
            <p className="text-[11px] font-medium text-[#64748B]">
              Samik Real-Time Web Push
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Close notification prompt"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {iosHintMode ? (
        <p className="mt-2.5 text-xs leading-relaxed text-[#475569]">
          On iOS Safari, tap the browser <strong>Share</strong> icon and choose{' '}
          <strong>Add to Home Screen</strong>, then launch Samik from your Home Screen to turn on
          push notifications.
        </p>
      ) : (
        <div className="mt-2.5 space-y-1.5 text-xs text-[#475569]">
          <p className="leading-relaxed">
            Get instant alerts for order status updates, payment &amp; refund confirmations, delivery
            tracking, and support replies — even when this tab is closed.
          </p>
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#0F766E]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            Encrypted delivery via Firebase Cloud Messaging. Change anytime in Settings.
          </p>
        </div>
      )}

      {feedback && (
        <div
          className={`mt-2.5 flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {feedback.ok && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="mt-3.5 flex items-center justify-end gap-2">
        <Button type="button" size="sm" variant="outline" onClick={handleDismiss} disabled={busy}>
          Not Now
        </Button>
        {!iosHintMode && (
          <Button type="button" size="sm" variant="primary" onClick={() => void handleEnable()} disabled={busy}>
            {busy ? 'Enabling...' : 'Enable Notifications'}
          </Button>
        )}
      </div>
    </div>
  );
}
