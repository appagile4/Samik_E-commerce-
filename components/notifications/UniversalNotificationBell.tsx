'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck, ExternalLink, Sparkles } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { resolveSafeNotificationRoute } from '@/lib/firebase/config';
import {
  useGetMyNotificationCenterQuery,
  useGetUnreadNotificationCountQuery,
  useMarkAllUserNotificationsReadMutation,
  useMarkUserNotificationReadMutation,
  useTrackUserNotificationClickMutation,
} from '@/store/notificationCenterApi';

interface UniversalNotificationBellProps {
  centerHref?: string;
  onOpenCenter?: () => void;
  lightText?: boolean;
  label?: string;
}

export function UniversalNotificationBell({
  centerHref,
  onOpenCenter,
  lightText = false,
  label,
}: UniversalNotificationBellProps) {
  const router = useRouter();
  const { user, notifications: liveNotifications } = useAppContext();
  const [open, setOpen] = useState(false);

  const unreadQuery = useGetUnreadNotificationCountQuery(undefined, {
    skip: !user?.id,
    pollingInterval: 30_000,
  });

  const recentQuery = useGetMyNotificationCenterQuery(
    { page: 1, limit: 10 },
    { skip: !user?.id || !open, refetchOnMountOrArgChange: true },
  );

  const [markRead] = useMarkUserNotificationReadMutation();
  const [markAllRead, { isLoading: markingAll }] = useMarkAllUserNotificationsReadMutation();
  const [trackClick] = useTrackUserNotificationClickMutation();

  const mergedItems = useMemo(() => {
    const server = recentQuery.data?.items ?? [];
    const seen = new Set(server.map((item) => item._id));
    const extras = liveNotifications
      .filter((n) => n._id && !seen.has(n._id))
      .map((n) => ({
        _id: n._id || '',
        title: n.title,
        body: n.body,
        category: n.category || 'REALTIME',
        priority: (n.priority || 'NORMAL') as 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT',
        isRead: false,
        actionUrl: n.actionUrl ? resolveSafeNotificationRoute(n.actionUrl) : (null as string | null),
        createdAt: n.createdAt || new Date().toISOString(),
        metadata: undefined as Record<string, unknown> | undefined,
      }));
    return [...extras, ...server].slice(0, 10);
  }, [recentQuery.data?.items, liveNotifications]);

  const unreadBadge = Math.max(
    unreadQuery.data?.unreadCount ?? 0,
    recentQuery.data?.unreadCount ?? 0,
  );

  if (!user) return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        className={`relative flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition cursor-pointer ${
          lightText
            ? 'text-white/90 hover:bg-white/15 hover:text-white'
            : 'text-[#334155] hover:bg-slate-100 hover:text-[#0049C9]'
        }`}
      >
        <Bell className="h-5 w-5 stroke-[1.8]" />
        {label ? <span className="hidden sm:inline">{label}</span> : null}
        {unreadBadge > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FFEA05] px-1 text-[10px] font-extrabold text-[#00266B]">
            {unreadBadge > 99 ? '99+' : unreadBadge}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-[#E2E8F0] bg-white p-3.5 text-slate-900 shadow-2xl z-50">
            <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#0049C9]" />
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#0049C9]">
                  Notifications {unreadBadge > 0 ? `(${unreadBadge} unread)` : ''}
                </p>
              </div>
              {unreadBadge > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0049C9] hover:underline cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                </button>
              )}
            </div>

            {recentQuery.isLoading ? (
              <p className="py-5 text-center text-xs text-slate-500">Loading alerts...</p>
            ) : mergedItems.length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-500">
                No notifications yet. Live updates appear here automatically.
              </p>
            ) : (
              <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {mergedItems.map((n) => (
                  <li key={n._id}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        if (n._id) {
                          if (n.actionUrl) {
                            void trackClick(n._id);
                          } else if (!n.isRead) {
                            void markRead(n._id);
                          }
                        }
                        if (n.actionUrl) {
                          router.push(resolveSafeNotificationRoute(n.actionUrl));
                        } else if (onOpenCenter) {
                          onOpenCenter();
                        } else if (centerHref) {
                          router.push(centerHref);
                        }
                      }}
                      className={`w-full rounded-lg border p-2.5 text-left text-xs transition cursor-pointer ${
                        n.isRead
                          ? 'border-slate-200 bg-slate-50/70 hover:bg-slate-100'
                          : 'border-[#0049C9]/30 bg-blue-50/70 hover:bg-blue-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-slate-900 line-clamp-1">{n.title}</p>
                        {n.priority === 'URGENT' || n.priority === 'HIGH' ? (
                          <span className="shrink-0 rounded bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-700">
                            {n.priority}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-slate-600 line-clamp-2">{n.body}</p>
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                        <span>{n.category || 'UPDATE'}</span>
                        <span>
                          {n.createdAt ? new Date(n.createdAt).toLocaleString() : 'Just now'}
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-3 border-t border-slate-100 pt-2.5 flex items-center justify-between">
              {onOpenCenter ? (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenCenter();
                  }}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-[#EFF6FF] py-1.5 text-xs font-bold text-[#0049C9] hover:bg-blue-100 cursor-pointer"
                >
                  Open Full Notification Center &amp; Preferences <ExternalLink className="h-3 w-3" />
                </button>
              ) : centerHref ? (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    router.push(centerHref);
                  }}
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-[#EFF6FF] py-1.5 text-xs font-bold text-[#0049C9] hover:bg-blue-100 cursor-pointer"
                >
                  Open Notification Center &amp; Preferences <ExternalLink className="h-3 w-3" />
                </button>
              ) : null}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
