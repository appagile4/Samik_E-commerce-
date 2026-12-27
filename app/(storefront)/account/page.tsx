'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  Heart,
  LogOut,
  MapPin,
  Package,
  ShieldCheck,
  User,
} from 'lucide-react';
import { AccountAddressesSection, AccountOrdersSection, AccountSecuritySection, AccountWishlistSection, ProfileEditorSection, type CustomerProfileData } from '@/components/account/AccountSections';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiRequest } from '@/lib/api-client';
import { unregisterBrowserPushSubscription } from '@/lib/push-notifications';

type AccountTabKey = 'profile' | 'orders' | 'addresses' | 'wishlist' | 'security';

function isAccountTab(val: string | null): val is AccountTabKey {
  return (
    val === 'profile' ||
    val === 'orders' ||
    val === 'addresses' ||
    val === 'wishlist' ||
    val === 'security'
  );
}

function AccountHubContent() {
  const { user, logout, clearSession } = useAppContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const queryTab = searchParams.get('tab');

  const activeTab: AccountTabKey = isAccountTab(queryTab) ? queryTab : 'profile';

  const profileQuery = useQuery({
    queryKey: ['customer-profile', user?.id],
    queryFn: () => apiRequest<CustomerProfileData>('/users/me'),
    enabled: Boolean(user),
    retry: false,
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <EmptyState
          icon={User}
          title="Sign in to view My Account"
          description="Edit your personal details, track My Orders, manage Nepal addresses, and update your password."
          actionLabel="Go to Sign In"
          actionHref="/auth"
        />
      </div>
    );
  }

  const displayName = profileQuery.data?.fullName || user.fullName || user.email.split('@')[0];
  const initials = displayName
    .split(' ')
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');

  const selectTab = (tab: AccountTabKey) => {
    router.replace(`/account?tab=${tab}`, { scroll: false });
  };

  const navItems: Array<{
    key: AccountTabKey;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'orders', label: 'My Orders', subtitle: 'Track, cancel & return', icon: Package },
    {
      key: 'profile',
      label: 'Profile Information',
      subtitle: 'Edit name, phone & gender',
      icon: User,
    },
    {
      key: 'addresses',
      label: 'Manage Addresses',
      subtitle: 'Saved delivery locations',
      icon: MapPin,
    },
    { key: 'wishlist', label: 'My Wishlist', subtitle: 'Bookmarked products', icon: Heart },
    {
      key: 'security',
      label: 'Password & Security',
      subtitle: 'Setup/change password & sign out',
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="bg-[#F1F5F9] py-6 min-h-[75vh]">
      <div className="mx-auto w-[92%] max-w-7xl grid gap-6 lg:grid-cols-[290px_1fr] items-start">
        {/* Left Account Navigation Sidebar */}
        <aside className="space-y-4">
          <div className="flex items-center gap-3.5 rounded-lg border border-[var(--border-hairline)] bg-white p-4 shadow-xs">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#0049C9] text-sm font-extrabold text-white">
              {initials || 'U'}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[var(--ink-muted)]">Hello,</p>
              <h1 className="truncate text-base font-extrabold text-[#0F172A]">{displayName}</h1>
              <p className="truncate text-[11px] text-[var(--ink-secondary)]">{user.email}</p>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-white shadow-xs divide-y divide-[var(--border-hairline)]">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => selectTab(item.key)}
                  className={`flex w-full items-center justify-between px-4 py-3.5 text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#E8F0FE] text-[#0049C9]'
                      : 'bg-white text-[#0F172A] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[#0049C9]' : 'text-[var(--ink-secondary)]'
                      }`}
                    />
                    <div>
                      <p className="text-sm font-bold">{item.label}</p>
                      <p className="text-[11px] text-[var(--ink-muted)]">{item.subtitle}</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[var(--ink-muted)]" />
                </button>
              );
            })}

            {user.role === 'VENDOR' && (
              <Link
                href={
                  user.sellerOnboardingStatus === 'APPROVED' || Boolean(user.vendorId)
                    ? '/seller/dashboard'
                    : '/seller/onboarding'
                }
                className="flex items-center justify-between px-4 py-3.5 text-sm font-bold text-[#0049C9] hover:bg-[#F8FAFC]"
              >
                <span>Seller Dashboard</span>
                <ChevronRight className="h-4 w-4" />
              </Link>
            )}

            <div className="p-3 bg-[#F8FAFC]">
              <Button
                fullWidth
                variant="outline"
                size="sm"
                onClick={async () => {
                  await logout();
                  router.push('/');
                }}
              >
                <LogOut className="h-3.5 w-3.5" /> Logout
              </Button>
            </div>
          </div>
        </aside>

        {/* Main Content Panel */}
        <section className="min-w-0">
          {activeTab === 'profile' && (
            <ProfileEditorSection
              key={`${profileQuery.data?._id || user.id}:${profileQuery.data?.updatedAt || 'init'}`}
              user={user}
              profile={profileQuery.data}
              onSaved={async () => {
                await queryClient.invalidateQueries({ queryKey: ['customer-profile'] });
              }}
            />
          )}

          {activeTab === 'orders' && <AccountOrdersSection userId={user.id} />}
          {activeTab === 'addresses' && <AccountAddressesSection user={user} />}
          {activeTab === 'wishlist' && <AccountWishlistSection userId={user.id} />}
          {activeTab === 'security' && (
            <AccountSecuritySection
              profile={profileQuery.data}
              onLogoutAll={async () => {
                await unregisterBrowserPushSubscription(false);
                await apiRequest('/auth/logout-all', { method: 'POST' });
                await logout();
                router.push('/auth');
              }}
              onProfileUpdated={async () => {
                await queryClient.invalidateQueries({ queryKey: ['customer-profile'] });
              }}
              onAccountDeleted={async () => {
                await unregisterBrowserPushSubscription(false).catch(() => undefined);
                clearSession();
                router.replace('/auth?deleted=1');
              }}
            />
          )}
        </section>
      </div>
    </div>
  );
}

export default function CustomerAccountPage() {
  return (
    <RoleRouteGuard
      portal="CUSTOMER"
      portalLabel="Customer"
      loginHref="/customer/login"
      registerHref="/customer/register"
      registerLabel="Create Customer Account"
    >
      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl p-8">
            <Skeleton className="h-80 w-full" />
          </div>
        }
      >
        <AccountHubContent />
      </Suspense>
    </RoleRouteGuard>
  );
}
