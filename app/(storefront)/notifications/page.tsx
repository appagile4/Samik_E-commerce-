'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Bell, BellRing, CheckCheck, Search, SlidersHorizontal } from 'lucide-react';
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
  category?: string;
  channel?: string;
  actionUrl?: string;
  isRead: boolean;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

interface CustomerNotificationPreferences {
  categoryPreferences?: Record<string, boolean>;
  channelPreferences?: Record<string, boolean>;
  marketingConsent?: boolean;
}

const NOTIF_CATEGORIES = [
  { key: 'ALL', label: 'All' },
  { key: 'ORDER_UPDATE', label: 'Orders' },
  { key: 'PAYMENT_UPDATE', label: 'Payments' },
  { key: 'DELIVERY_UPDATE', label: 'Delivery' },
  { key: 'RETURN_UPDATE', label: 'Returns' },
  { key: 'REFUND_UPDATE', label: 'Refunds' },
  { key: 'SUPPORT_UPDATE', label: 'Support' },
  { key: 'PROMOTIONAL_OFFER', label: 'Offers' },
  { key: 'SECURITY_ALERT', label: 'Security' },
] as const;

function StorefrontNotificationsContent() {
  const { user, notifications: liveNotifications } = useAppContext();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [category, setCategory] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBanner, setPushBanner] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    void isBrowserPushSubscribed().then(setPushSubscribed);
  }, []);

  const notifQuery = useQuery<{ items: CustomerNotificationItem[]; unreadCount?: number } | CustomerNotificationItem[]>({
    queryKey: ['customer-notifications', user?.id, category, filter, searchTerm],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (category !== 'ALL') sp.set('category', category);
      if (filter === 'UNREAD') sp.set('status', 'UNREAD');
      if (searchTerm.trim()) sp.set('search', searchTerm.trim());
      sp.set('limit', '50');
      return apiRequest<{ items: CustomerNotificationItem[]; unreadCount?: number }>(`/notifications?${sp.toString()}`);
    },
    enabled: Boolean(user?.id),
  });

  const prefsQuery = useQuery<CustomerNotificationPreferences>({
    queryKey: ['customer-notification-prefs', user?.id],
    queryFn: () => apiRequest<CustomerNotificationPreferences>('/notifications/preferences'),
    enabled: Boolean(user?.id) && prefsOpen,
  });

  const updatePrefsMutation = useMutation({
    mutationFn: (payload: CustomerNotificationPreferences) =>
      apiRequest<CustomerNotificationPreferences>('/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setPushBanner('Notification preferences saved.');
      void queryClient.invalidateQueries({ queryKey: ['customer-notification-prefs'] });
    },
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<CustomerNotificationItem>(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['customer-notifications'] });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<unknown>(`/notifications/${id}/archive`, { method: 'PATCH' }),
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

  const rawServerList = useMemo(() => {
    const raw = notifQuery.data;
    if (!raw) return [];
    return Array.isArray(raw) ? raw : raw.items ?? [];
  }, [notifQuery.data]);

  const mergedItems = useMemo(() => {
    const serverItems = rawServerList;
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
  }, [rawServerList, liveNotifications, filter, user?.id]);

  const unreadCount = rawServerList.filter((n) => !n.isRead).length;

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
            variant="secondary"
            size="sm"
            disabled={unreadCount === 0}
            loading={markAllMutation.isPending}
            onClick={() => markAllMutation.mutate()}
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark All Read
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPrefsOpen((v) => !v)}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Preferences
          </Button>
        </div>
      </div>

      {prefsOpen && prefsQuery.data && (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A]">Notification Preferences</h2>
            <span className="text-[11px] text-[#64748B]">Updates sync across Website &amp; Samik App</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-3 text-xs">
            {(
              [
                ['ORDER_UPDATE', 'Orders & Dispatch'],
                ['PAYMENT_UPDATE', 'Payments & Refunds'],
                ['DELIVERY_UPDATE', 'Live Rider Tracking'],
                ['RETURN_UPDATE', 'Returns & Exchanges'],
                ['SUPPORT_UPDATE', 'Support Tickets'],
                ['PROMOTIONAL_OFFER', 'Offers & Flash Sales'],
              ] as const
            ).map(([catKey, label]) => {
              const checked = prefsQuery.data?.categoryPreferences?.[catKey] !== false;
              return (
                <label
                  key={catKey}
                  className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 cursor-pointer"
                >
                  <span className="font-semibold text-[#0F172A]">{label}</span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      const nextCats = {
                        ...(prefsQuery.data?.categoryPreferences || {}),
                        [catKey]: e.target.checked,
                      };
                      updatePrefsMutation.mutate({
                        categoryPreferences: nextCats,
                        ...(catKey === 'PROMOTIONAL_OFFER'
                          ? { promotionalEnabled: e.target.checked }
                          : {}),
                      });
                    }}
                    className="h-4 w-4 accent-[#0049C9]"
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}

      {pushBanner && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {pushBanner}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', 'UNREAD'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
                filter === tab
                  ? 'bg-[#0049C9] text-white'
                  : 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]'
              }`}
            >
              {tab === 'ALL' ? 'All Alerts' : `Unread (${unreadCount})`}
            </button>
          ))}
          {NOTIF_CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCategory(c.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                category === c.key
                  ? 'bg-[#0F172A] text-white'
                  : 'bg-white border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-white px-3">
          <Search className="h-3.5 w-3.5 text-[#64748B]" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search alerts..."
            className="h-8 w-44 bg-transparent px-2 text-xs focus:outline-none"
          />
        </div>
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
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          void apiRequest(`/notifications/${n._id}/click`, { method: 'POST' }).catch(
                            () => undefined,
                          );
                        }}
                      >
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
                  <Button
                    variant="outline"
                    size="sm"
                    title="Archive notification"
                    onClick={() => archiveMutation.mutate(n._id)}
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </Button>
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
