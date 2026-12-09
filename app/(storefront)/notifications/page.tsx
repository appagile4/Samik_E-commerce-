'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, CheckCheck, Send } from 'lucide-react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { useAppContext } from '@/components/providers/AppProviders';
import { apiRequest } from '@/lib/api-client';
import {
  enableBrowserPushNotifications,
  isBrowserPushSubscribed,
  isBrowserPushSupported,
} from '@/lib/push-notifications';

interface CustomerNotificationItem {
  _id: string;
  userId: string;
  eventId?: string;
  title: string;
  body: string;
  channel?: string;
  isRead: boolean;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

function StorefrontNotificationsContent() {
  const { user, notifications: liveNotifications } = useAppContext();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBanner, setPushBanner] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    void isBrowserPushSubscribed().then(setPushSubscribed);
  }, []);

  const notifQuery = useQuery<CustomerNotificationItem[]>({
    queryKey: ['customer-notifications', user?.id],
    queryFn: () => apiRequest<CustomerNotificationItem[]>('/notifications/me'),
    enabled: Boolean(user?.id),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<CustomerNotificationItem>(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['customer-notifications'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiRequest<{ updatedCount: number }>('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['customer-notifications'] });
    },
  });

  const sendTestMutation = useMutation({
    mutationFn: () =>
      apiRequest<CustomerNotificationItem>('/notifications/test', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Shopixo Web Push Test',
          body: 'Live notifications across Socket.IO, Inbox & Browser Push are working!',
        }),
      }),
    onSuccess: () => {
      setPushBanner('Test notification dispatched to your inbox & registered push channels.');
      void queryClient.invalidateQueries({ queryKey: ['customer-notifications'] });
    },
  });

  const mergedItems = useMemo(() => {
    const serverItems = notifQuery.data ?? [];
    const seen = new Set(serverItems.map((n) => n._id));
    const liveExtras: CustomerNotificationItem[] = liveNotifications
      .filter((n) => n._id && !seen.has(n._id))
      .map((n) => ({
        _id: n._id || `${n.title}-${n.createdAt || ''}`,
        userId: user?.id || '',
        title: n.title,
        body: n.body,
        channel: 'REALTIME',
        isRead: false,
        createdAt: n.createdAt || new Date().toISOString(),
      }));
    const all = [...liveExtras, ...serverItems];
    return filter === 'UNREAD' ? all.filter((n) => !n.isRead) : all;
  }, [notifQuery.data, liveNotifications, filter, user?.id]);

  const unreadCount = (notifQuery.data ?? []).filter((n) => !n.isRead).length;

  const handleEnableBrowserPush = async () => {
    setPushBusy(true);
    setPushBanner(null);
    try {
      const res = await enableBrowserPushNotifications();
      setPushSubscribed(res.ok);
      setPushBanner(res.message);
    } catch (err) {
      setPushBanner(err instanceof Error ? err.message : 'Failed to enable browser notifications.');
    } finally {
      setPushBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
          <Bell className="mx-auto mb-3 h-10 w-10 text-[#0049C9]" />
          <h1 className="text-xl font-bold text-[#0F172A]">Customer Notifications</h1>
          <p className="mt-2 text-sm text-[#64748B]">
            Sign in to view your order updates, payment confirmations, return statuses, and live alerts.
          </p>
          <div className="mt-5">
            <Link href="/auth?redirect=/notifications">
              <Button>Sign In to View Alerts</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-xl font-extrabold text-[#0F172A]">Notification Center</h1>
          <p className="text-xs text-[#64748B]">
            Real-time order updates, delivery alerts, returns, and support replies ({unreadCount} unread)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isBrowserPushSupported() && (
            <Button
              variant={pushSubscribed ? 'outline' : 'primary'}
              size="sm"
              loading={pushBusy}
              onClick={() => void handleEnableBrowserPush()}
            >
              <BellRing className="h-3.5 w-3.5" />
              {pushSubscribed ? 'Browser Push Active' : 'Enable Browser Push'}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            loading={sendTestMutation.isPending}
            onClick={() => sendTestMutation.mutate()}
          >
            <Send className="h-3.5 w-3.5" />
            Send Test Alert
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={unreadCount === 0}
            loading={markAllMutation.isPending}
            onClick={() => markAllMutation.mutate()}
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark All Read
          </Button>
        </div>
      </div>

      {pushBanner && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {pushBanner}
        </div>
      )}

      <div className="flex items-center gap-2">
        {(['ALL', 'UNREAD'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded-full px-4 py-1.5 text-xs font-bold cursor-pointer ${
              filter === tab
                ? 'bg-[#0049C9] text-white'
                : 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]'
            }`}
          >
            {tab === 'ALL' ? 'All Notifications' : `Unread (${unreadCount})`}
          </button>
        ))}
      </div>

      {notifQuery.isLoading ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center text-sm text-[#64748B]">
          Loading notifications...
        </div>
      ) : mergedItems.length === 0 ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-10 text-center">
          <Bell className="mx-auto mb-3 h-9 w-9 text-[#94A3B8]" />
          <p className="text-sm font-semibold text-[#0F172A]">No notifications right now</p>
          <p className="mt-1 text-xs text-[#64748B]">
            Updates for orders, payments, refunds, and tickets will appear here immediately.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {mergedItems.map((n) => {
            const meta = (n.metadata || {}) as Record<string, string>;
            const targetHref = meta.orderId
              ? '/account?tab=orders'
              : meta.ticketId
                ? '/support'
                : null;
            return (
              <div
                key={n._id}
                className={`flex flex-wrap items-start justify-between gap-4 rounded-xl border p-4 shadow-sm transition ${
                  n.isRead
                    ? 'border-[#E2E8F0] bg-white'
                    : 'border-[#0049C9]/30 bg-[#EFF6FF]/60'
                }`}
              >
                <div className="space-y-1 flex-1 min-w-[220px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#0F172A]">{n.title}</span>
                    {n.channel && <Badge tone="blue">{n.channel}</Badge>}
                    {!n.isRead && <Badge tone="amber">New</Badge>}
                  </div>
                  <p className="text-xs leading-relaxed text-[#475569]">{n.body}</p>
                  <p className="text-[11px] text-[#94A3B8]">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {targetHref && (
                    <Link href={targetHref}>
                      <Button variant="outline" size="sm">
                        View Details
                      </Button>
                    </Link>
                  )}
                  {!n.isRead && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => markReadMutation.mutate(n._id)}
                    >
                      Mark Read
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function StorefrontNotificationsPage() {
  return (
    <RoleRouteGuard
      portal="CUSTOMER"
      portalLabel="Customer"
      loginHref="/customer/login"
      registerHref="/customer/register"
      registerLabel="Create Customer Account"
    >
      <StorefrontNotificationsContent />
    </RoleRouteGuard>
  );
}
