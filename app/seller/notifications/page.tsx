'use client';

import React, { useEffect, useState } from 'react';
import { Bell, BellRing, CheckCheck } from 'lucide-react';
import { SellerPortalShell } from '@/components/seller/SellerPortalShell';
import { SellerStatusBadge, formatDateTime } from '@/components/seller/SellerUiHelpers';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  enableBrowserPushNotifications,
  isBrowserPushSubscribed,
  isBrowserPushSupported,
} from '@/lib/push-notifications';
import { cn } from '@/lib/utils';
import {
  useGetSellerNotificationsQuery,
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
} from '@/store/sellerApi';

export default function SellerNotificationsPage() {
  const notifQuery = useGetSellerNotificationsQuery();
  const [markOne] = useMarkNotificationReadMutation();
  const [markAll, { isLoading: markingAll }] = useMarkAllNotificationsReadMutation();
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBanner, setPushBanner] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    void isBrowserPushSubscribed().then(setPushSubscribed);
  }, []);

  const handleEnableBrowserPush = async () => {
    setPushBusy(true);
    setPushBanner(null);
    try {
      const res = await enableBrowserPushNotifications();
      setPushSubscribed(res.ok);
      setPushBanner(res.message);
    } catch (err) {
      setPushBanner(err instanceof Error ? err.message : 'Unable to enable browser notifications.');
    } finally {
      setPushBusy(false);
    }
  };

  const items = notifQuery.data ?? [];
  const unreadCount = items.filter((n) => !n.isRead).length;

  return (
    <SellerPortalShell
      title="Seller Alerts & Notifications"
      subtitle="Order updates, low-stock warnings, KYC verification feedback, and payout confirmations"
      allowPendingSeller
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {isBrowserPushSupported() && (
            <Button
              size="sm"
              variant={pushSubscribed ? 'outline' : 'primary'}
              loading={pushBusy}
              onClick={() => void handleEnableBrowserPush()}
            >
              <BellRing className="h-3.5 w-3.5" />
              {pushSubscribed ? 'Browser Push Active' : 'Enable Browser Push'}
            </Button>
          )}
          {unreadCount > 0 && (
            <Button size="sm" variant="outline" loading={markingAll} onClick={() => markAll()}>
              <CheckCheck className="h-3.5 w-3.5" /> Mark All Read ({unreadCount})
            </Button>
          )}
        </div>
      }
    >
      {pushBanner && (
        <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900">
          {pushBanner}
        </div>
      )}
      {items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications yet"
          description="Operational alerts across orders, inventory, KYC approval, and wallet payouts appear here."
        />
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <div
              key={n._id}
              className={cn(
                'flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-xs',
                n.isRead
                  ? 'border-[#E2E8F0] bg-white'
                  : 'border-[#BED4FA] bg-[#E8F0FE]/45',
              )}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#0F172A] text-sm">{n.title}</span>
                  <SellerStatusBadge status={n.channel || n.type || 'IN_APP'} />
                </div>
                <p className="text-[#475569]">{n.body || n.message || ''}</p>
                <p className="text-[11px] text-[#64748B]">{formatDateTime(n.createdAt)}</p>
              </div>
              {!n.isRead && (
                <Button size="sm" variant="outline" onClick={() => markOne(n._id)}>
                  Mark Read
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </SellerPortalShell>
  );
}
