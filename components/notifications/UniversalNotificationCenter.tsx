'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Archive,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  ExternalLink,
  Laptop,
  Lock,
  MailCheck,
  RefreshCw,
  Search,
  Send,
  Settings,
  Trash2,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { apiRequest } from '@/lib/api-client';
import { resolveSafeNotificationRoute } from '@/lib/firebase/config';
import {
  enableBrowserPushNotifications,
  getBrowserPushEnvironment,
  isBrowserPushSubscribed,
  unregisterBrowserPushSubscription,
} from '@/lib/push-notifications';
import {
  useArchiveUserNotificationMutation,
  useGetMyNotificationCenterQuery,
  useGetMyNotificationPreferencesQuery,
  useGetMyRegisteredPushDevicesQuery,
  useMarkAllUserNotificationsReadMutation,
  useMarkUserNotificationReadMutation,
  useMarkUserNotificationUnreadMutation,
  useRemoveRegisteredPushDeviceMutation,
  useTrackUserNotificationClickMutation,
  useUpdateMyNotificationPreferencesMutation,
  type NotificationItemRecord,
} from '@/store/notificationCenterApi';

const CATEGORY_FILTER_OPTIONS = [
  'ALL',
  'ORDER_UPDATE',
  'PAYMENT_UPDATE',
  'REFUND_UPDATE',
  'DELIVERY_UPDATE',
  'SELLER_UPDATE',
  'SUPPORT_UPDATE',
  'BLOG_UPDATE',
  'PROMOTIONAL_OFFER',
  'GENERAL_ANNOUNCEMENT',
  'IMPORTANT_UPDATE',
  'SECURITY_ALERT',
  'SYSTEM_ANNOUNCEMENT',
];

const PREFERENCE_CATEGORIES: Array<{ key: string; label: string; desc: string; locked?: boolean }> = [
  { key: 'ORDER_UPDATE', label: 'Order & Delivery Updates', desc: 'Order confirmations, packing, shipment & doorstep tracking.' },
  { key: 'PAYMENT_UPDATE', label: 'Payment, Settlement & Refund Updates', desc: 'Transactions, wallet credits, refunds & payouts.' },
  { key: 'ACCOUNT_SECURITY', label: 'Account & Security Alerts', desc: 'Password resets, suspicious logins & mandatory policy notices.', locked: true },
  { key: 'SUPPORT_UPDATE', label: 'Support Ticket Updates', desc: 'Replies, escalations & resolution notifications.' },
  { key: 'GENERAL_ANNOUNCEMENT', label: 'General & Platform Announcements', desc: 'Feature updates, scheduled maintenance & operational notices.' },
  { key: 'PROMOTIONAL_OFFER', label: 'Promotional Offers & Campaigns', desc: 'Flash deals, vouchers & marketplace sale campaigns.' },
  { key: 'BLOG_UPDATE', label: 'Blog & Content Updates', desc: 'Article reviews, approvals & publishing notifications.' },
];

export function UniversalNotificationCenter({
  portalLabel = 'Shopixo',
}: {
  portalLabel?: string;
}) {
  const router = useRouter();
  const { user, notifications: liveNotifications } = useAppContext();

  const [tab, setTab] = useState<'ALL' | 'UNREAD' | 'READ' | 'ARCHIVED' | 'PREFERENCES'>('ALL');
  const [category, setCategory] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedNotif, setSelectedNotif] = useState<NotificationItemRecord | null>(null);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const [pushHint, setPushHint] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void isBrowserPushSubscribed().then((subscribed) => {
      if (!active) return;
      const envState = getBrowserPushEnvironment();
      setPushPermission(envState.permission);
      setPushHint(envState.reason || null);
      setPushSubscribed(subscribed);
    });
    return () => {
      active = false;
    };
  }, []);

  const listQuery = useGetMyNotificationCenterQuery(
    {
      status: tab === 'PREFERENCES' ? 'ALL' : tab,
      category: category === 'ALL' ? undefined : category,
      search: search.trim() || undefined,
      page,
      limit: 20,
    },
    { skip: !user?.id || tab === 'PREFERENCES', pollingInterval: 30_000 },
  );

  const prefQuery = useGetMyNotificationPreferencesQuery(undefined, {
    skip: !user?.id,
  });

  const devicesQuery = useGetMyRegisteredPushDevicesQuery(undefined, {
    skip: !user?.id || tab !== 'PREFERENCES',
  });

  const [markRead] = useMarkUserNotificationReadMutation();
  const [markUnread] = useMarkUserNotificationUnreadMutation();
  const [markAllRead, { isLoading: markingAll }] = useMarkAllUserNotificationsReadMutation();
  const [archiveNotif] = useArchiveUserNotificationMutation();
  const [trackClick] = useTrackUserNotificationClickMutation();
  const [updatePrefs, { isLoading: savingPrefs }] = useUpdateMyNotificationPreferencesMutation();
  const [removeDevice] = useRemoveRegisteredPushDeviceMutation();

  const handleEnableBrowserPush = async () => {
    setPushBusy(true);
    setStatusBanner(null);
    const res = await enableBrowserPushNotifications();
    const envState = getBrowserPushEnvironment();
    setPushPermission(res.permission || envState.permission);
    setPushHint(envState.reason || null);
    setPushBusy(false);
    setStatusBanner(res.message);
    if (res.ok) {
      setPushSubscribed(true);
      void devicesQuery.refetch();
    }
  };

  const handleDisableBrowserPush = async () => {
    setPushBusy(true);
    setStatusBanner(null);
    await unregisterBrowserPushSubscription(true);
    setPushSubscribed(false);
    setPushBusy(false);
    setStatusBanner('Browser Web Push alerts disabled on this device.');
    void devicesQuery.refetch();
  };

  const handleSendTest = async () => {
    try {
      await apiRequest('/notifications/test', {
        method: 'POST',
        body: JSON.stringify({
          title: `${portalLabel} Live Notification Test`,
          body: 'Socket.IO real-time inbox and Web Push channels are active for your account.',
        }),
      });
      setStatusBanner('Live test notification dispatched across Inbox, Socket.IO & Push.');
      void listQuery.refetch();
    } catch (err) {
      setStatusBanner((err as Error).message || 'Could not dispatch test notification.');
    }
  };

  const toggleCategoryPref = async (key: string, currentVal: boolean) => {
    if (key === 'ACCOUNT_SECURITY') return;
    await updatePrefs({
      categoryPreferences: {
        ...(prefQuery.data?.categoryPreferences || {}),
        [key]: !currentVal,
      },
    });
    setStatusBanner('Notification preference saved.');
  };

  const toggleChannelPref = async (channel: string, currentVal: boolean) => {
    if (channel === 'IN_APP') return;
    await updatePrefs({
      channelPreferences: {
        ...(prefQuery.data?.channelPreferences || {}),
        [channel]: !currentVal,
      },
    });
    setStatusBanner('Channel preference saved.');
  };

  const toggleMarketingConsent = async (field: 'emailPromotions' | 'smsPromotions', currentVal: boolean) => {
    await updatePrefs({
      marketingConsent: {
        ...(prefQuery.data?.marketingConsent || {}),
        [field]: !currentVal,
      },
    });
    setStatusBanner('Marketing communication consent updated.');
  };

  const mergedLive = React.useMemo(() => {
    const serverItems = listQuery.data?.items ?? [];
    if (tab === 'ARCHIVED' || tab === 'READ' || search.trim() || category !== 'ALL') {
      return serverItems;
    }
    const seen = new Set(serverItems.map((i) => i._id));
    const extras: NotificationItemRecord[] = liveNotifications
      .filter((n) => n._id && !seen.has(n._id))
      .map((n) => ({
        _id: n._id || `${n.title}-${n.createdAt || ''}`,
        userId: user?.id || '',
        eventId: n.eventId || 'realtime',
        title: n.title,
        body: n.body,
        description: n.description ?? null,
        category: n.category || 'SYSTEM_ANNOUNCEMENT',
        priority: n.priority || 'NORMAL',
        imageUrl: n.imageUrl ?? null,
        actionUrl: n.actionUrl ? resolveSafeNotificationRoute(n.actionUrl) : null,
        channel: 'IN_APP',
        isRead: false,
        createdAt: n.createdAt || new Date().toISOString(),
      }));
    return [...extras, ...serverItems];
  }, [listQuery.data?.items, liveNotifications, tab, search, category, user?.id]);

  const unreadCount = listQuery.data?.unreadCount ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-lg font-extrabold text-[#0B235B] flex items-center gap-2">
            <Bell className="h-5 w-5 text-[#0049C9]" />
            {portalLabel} Notification Center
          </h2>
          <p className="text-xs text-slate-500">
            Account-isolated real-time alerts, category filters, and delivery channel preferences ({unreadCount} unread)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {getBrowserPushEnvironment().supported && (
            pushSubscribed ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={pushBusy}
                onClick={() => void handleDisableBrowserPush()}
              >
                <BellOff className="h-3.5 w-3.5" />
                Disable Browser Push
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                disabled={pushBusy || pushPermission === 'denied'}
                onClick={() => void handleEnableBrowserPush()}
              >
                <BellRing className="h-3.5 w-3.5" />
                {pushPermission === 'denied' ? 'Push Blocked in Browser' : 'Enable Browser Push'}
              </Button>
            )
          )}
          <Button size="sm" variant="outline" onClick={() => void handleSendTest()}>
            <Send className="h-3.5 w-3.5" /> Test Alert
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={markingAll || unreadCount === 0}
            onClick={() => void markAllRead()}
          >
            <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
          </Button>
          <Button size="sm" variant="outline" onClick={() => void listQuery.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        </div>
      </div>

      {statusBanner && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-[#0049C9]">
          {statusBanner}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'UNREAD', 'READ', 'ARCHIVED'] as const).map((key) => (
            <Button
              key={key}
              size="sm"
              variant={tab === key ? 'primary' : 'secondary'}
              onClick={() => {
                setTab(key);
                setPage(1);
              }}
            >
              {key === 'ALL'
                ? 'All'
                : key === 'UNREAD'
                  ? `Unread (${unreadCount})`
                  : key === 'READ'
                    ? 'Read'
                    : 'Archived'}
            </Button>
          ))}
          <Button
            size="sm"
            variant={tab === 'PREFERENCES' ? 'primary' : 'outline'}
            onClick={() => setTab('PREFERENCES')}
          >
            <Settings className="h-3.5 w-3.5" /> Preferences &amp; Channels
          </Button>
        </div>

        {tab !== 'PREFERENCES' && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              {CATEGORY_FILTER_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c === 'ALL' ? 'All Categories' : c.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search notifications..."
                className="pl-8 text-xs h-8"
              />
            </div>
          </div>
        )}
      </div>

      {tab === 'PREFERENCES' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Category Subscriptions"
              subtitle="Choose which operational updates and alerts you wish to receive"
            />
            <CardBody className="space-y-3">
              {PREFERENCE_CATEGORIES.map((item) => {
                const enabled =
                  item.locked ||
                  prefQuery.data?.categoryPreferences?.[item.key] !== false;
                return (
                  <div
                    key={item.key}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 p-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                        {item.label}
                        {item.locked && (
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                            <Lock className="h-3 w-3" /> Mandatory
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={enabled}
                      disabled={item.locked || savingPrefs}
                      onChange={() => void toggleCategoryPref(item.key, enabled)}
                      className="mt-1 h-4 w-4 accent-[#0049C9] cursor-pointer"
                    />
                  </div>
                );
              })}
            </CardBody>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader
                title="Delivery Channels"
                subtitle="Configure preferred delivery channels for your account"
              />
              <CardBody className="space-y-2.5">
                {(['IN_APP', 'PUSH', 'WEB_PUSH', 'EMAIL', 'SMS'] as const).map((ch) => {
                  const locked = ch === 'IN_APP';
                  const checked =
                    locked ||
                    (prefQuery.data?.channelPreferences?.[ch] ?? ch !== 'SMS');
                  return (
                    <label
                      key={ch}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 cursor-pointer"
                    >
                      <div>
                        <span className="text-xs font-bold text-slate-800">{ch.replace('_', ' ')}</span>
                        {locked && (
                          <span className="ml-2 text-[10px] text-slate-500">
                            (Always enabled for account records)
                          </span>
                        )}
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={locked || savingPrefs}
                        onChange={() => void toggleChannelPref(ch, checked)}
                        className="h-4 w-4 accent-[#0049C9]"
                      />
                    </label>
                  );
                })}
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Marketing Consent"
                subtitle="Promotional email & SMS are never sent without explicit consent"
              />
              <CardBody className="space-y-2.5">
                <label className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 cursor-pointer">
                  <span className="text-xs font-semibold text-slate-800">
                    Receive Promotional Email Campaigns
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(prefQuery.data?.marketingConsent?.emailPromotions)}
                    disabled={savingPrefs}
                    onChange={() =>
                      void toggleMarketingConsent(
                        'emailPromotions',
                        Boolean(prefQuery.data?.marketingConsent?.emailPromotions),
                      )
                    }
                    className="h-4 w-4 accent-[#0049C9]"
                  />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 cursor-pointer">
                  <span className="text-xs font-semibold text-slate-800">
                    Receive Promotional SMS Offers
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(prefQuery.data?.marketingConsent?.smsPromotions)}
                    disabled={savingPrefs}
                    onChange={() =>
                      void toggleMarketingConsent(
                        'smsPromotions',
                        Boolean(prefQuery.data?.marketingConsent?.smsPromotions),
                      )
                    }
                    className="h-4 w-4 accent-[#0049C9]"
                  />
                </label>
              </CardBody>
            </Card>
          </div>

          <Card className="lg:col-span-2">
            <CardHeader
              title="Browser Web Push &amp; Registered Devices"
              subtitle="Track active browsers/devices receiving Firebase FCM &amp; mobile push alerts"
            />
            <CardBody className="space-y-3 text-xs">
              {pushHint && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
                  {pushHint}
                </div>
              )}
              {devicesQuery.isLoading ? (
                <p className="py-4 text-slate-500">Loading registered browsers &amp; devices...</p>
              ) : (devicesQuery.data ?? []).length === 0 ? (
                <p className="py-4 text-slate-500">
                  No registered Web or Mobile push devices yet. Click Enable Browser Push above to subscribe this browser.
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {(devicesQuery.data ?? []).map((dev) => (
                    <div
                      key={dev.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900">
                          <Laptop className="h-3.5 w-3.5 text-[#0049C9] shrink-0" />
                          <span className="truncate">
                            {dev.deviceName || dev.browserName || `${dev.platform.toUpperCase()} (${dev.tokenType})`}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                          {dev.platform.toUpperCase()} · {dev.tokenType} · {dev.tokenPreview}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge tone={dev.isActive ? 'emerald' : 'neutral'}>
                            {dev.tokenStatus || (dev.isActive ? 'ACTIVE' : 'INACTIVE')}
                          </Badge>
                          {dev.lastDeliveryStatus && (
                            <span className="text-[10px] text-slate-500">
                              Last delivery: {dev.lastDeliveryStatus}
                            </span>
                          )}
                        </div>
                      </div>
                      {dev.isActive && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void removeDevice(dev.deviceId || dev.id)}
                        >
                          <Trash2 className="h-3 w-3" /> Disconnect
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <Card>
            <CardBody className="space-y-2.5">
              {listQuery.isLoading ? (
                <p className="py-10 text-center text-xs text-slate-500">Loading notifications...</p>
              ) : mergedLive.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  No notifications found for the current filter.
                </div>
              ) : (
                mergedLive.map((item) => (
                  <div
                    key={item._id}
                    onClick={() => {
                      setSelectedNotif(item);
                      if (!item.isRead) void markRead(item._id);
                    }}
                    className={`rounded-xl border p-3.5 transition cursor-pointer ${
                      selectedNotif?._id === item._id
                        ? 'border-[#0049C9] bg-blue-50/70'
                        : item.isRead
                          ? 'border-slate-200 bg-white hover:bg-slate-50'
                          : 'border-blue-200 bg-blue-50/40 hover:bg-blue-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {!item.isRead && (
                          <span className="h-2 w-2 rounded-full bg-[#0049C9] shrink-0" />
                        )}
                        <p className="text-sm font-bold text-slate-900">{item.title}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge tone={item.priority === 'URGENT' ? 'danger' : 'blue'}>
                          {item.customCategory || item.category || item.channel}
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2">{item.body}</p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>{new Date(item.createdAt).toLocaleString()}</span>
                      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                        {item.isRead ? (
                          <button
                            type="button"
                            onClick={() => void markUnread(item._id)}
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0049C9] cursor-pointer"
                          >
                            <MailCheck className="h-3 w-3" /> Unread
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void markRead(item._id)}
                            className="font-semibold text-[#0049C9] hover:underline cursor-pointer"
                          >
                            Mark read
                          </button>
                        )}
                        {!item.isArchived && (
                          <button
                            type="button"
                            onClick={() => void archiveNotif(item._id)}
                            className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 cursor-pointer"
                          >
                            <Archive className="h-3 w-3" /> Archive
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}

              {listQuery.data?.meta && listQuery.data.meta.totalPages > 1 && (
                <div className="pt-2">
                  <PaginationBar
                    page={listQuery.data.meta.page}
                    totalPages={listQuery.data.meta.totalPages}
                    total={listQuery.data.meta.total}
                    limit={listQuery.data.meta.limit}
                    onPageChange={(next) => setPage(next)}
                    itemLabel="notifications"
                  />
                </div>
              )}
            </CardBody>
          </Card>

          <Card className="h-fit">
            <CardHeader
              title="Notification Details"
              subtitle={selectedNotif ? selectedNotif.category || 'Notification' : 'Select a notification'}
            />
            <CardBody>
              {!selectedNotif ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  Click any notification on the left to inspect its full details and related action.
                </p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap gap-2">
                    <Badge tone="blue">{selectedNotif.customCategory || selectedNotif.category || 'UPDATE'}</Badge>
                    <Badge tone={selectedNotif.priority === 'URGENT' ? 'danger' : 'neutral'}>
                      Priority: {selectedNotif.priority || 'NORMAL'}
                    </Badge>
                    <Badge tone="neutral">{selectedNotif.channel}</Badge>
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900">{selectedNotif.title}</h3>
                  <p className="text-sm text-slate-700 whitespace-pre-line">{selectedNotif.body}</p>
                  {selectedNotif.description && (
                    <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 whitespace-pre-line">
                      {selectedNotif.description}
                    </div>
                  )}
                  {selectedNotif.imageUrl && (
                    <img
                      src={selectedNotif.imageUrl}
                      alt={selectedNotif.title}
                      className="max-h-48 w-full rounded-lg object-cover border border-slate-200"
                    />
                  )}
                  <p className="text-[11px] text-slate-400">
                    Received: {new Date(selectedNotif.createdAt).toLocaleString()}
                  </p>
                  {selectedNotif.actionUrl && (
                    <Button
                      size="sm"
                      onClick={() => {
                        void trackClick(selectedNotif._id);
                        router.push(resolveSafeNotificationRoute(selectedNotif.actionUrl));
                      }}
                    >
                      Open Related Action <ExternalLink className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
