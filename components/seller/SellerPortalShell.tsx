'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  FileSpreadsheet,
  FolderTree,
  HeadphonesIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  Megaphone,
  MessageSquareMore,
  Package,
  Plus,
  Receipt,
  RefreshCcw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Tag,
  Truck,
  UserCheck,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/utils';
import {
  buildPortalUnauthorizedMessage,
  getPortalDashboardPath,
  getRoleDisplayName,
} from '@/lib/rbac';
import { useAppDispatch, useAppSelector } from '@/store';
import {
  useGetSellerDashboardQuery,
  useGetSellerNotificationsQuery,
} from '@/store/sellerApi';
import {
  setGlobalSearch,
  setMobileSidebarOpen,
  toggleSidebarCollapsed,
} from '@/store/sellerUiSlice';

interface NavGroup {
  label: string;
  items: Array<{
    href: string;
    label: string;
    icon: LucideIcon;
    matchPrefixes?: string[];
  }>;
}

const SELLER_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview & BI',
    items: [
      { href: '/seller/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/seller/analytics', label: 'Analytics', icon: BarChart3 },
      { href: '/seller/reports', label: 'Reports & CSV', icon: FileSpreadsheet },
    ],
  },
  {
    label: 'Catalog & Stock',
    items: [
      {
        href: '/seller/products',
        label: 'Products',
        icon: ShoppingBag,
        matchPrefixes: ['/seller/products/add', '/seller/products/edit'],
      },
      { href: '/seller/products/categories', label: 'Categories', icon: FolderTree },
      { href: '/seller/inventory', label: 'Inventory', icon: Boxes },
    ],
  },
  {
    label: 'Orders & Dispatch',
    items: [
      {
        href: '/seller/orders',
        label: 'Orders',
        icon: Package,
        matchPrefixes: ['/seller/orders/'],
      },
      { href: '/seller/returns', label: 'Returns', icon: RotateCcw },
      { href: '/seller/replacements', label: 'Replacements', icon: RefreshCcw },
      { href: '/seller/shipments', label: 'Shipments', icon: Truck },
    ],
  },
  {
    label: 'Finance & Growth',
    items: [
      { href: '/seller/wallet', label: 'Wallet & Payouts', icon: Wallet },
      { href: '/seller/settlements', label: 'Settlements', icon: Receipt },
      { href: '/seller/payments', label: 'Payments', icon: CreditCard },
      { href: '/seller/transactions', label: 'Transactions', icon: Clock },
      { href: '/seller/coupons', label: 'Coupons', icon: Tag },
      { href: '/seller/promotions', label: 'Promotions', icon: Award },
      {
        href: '/seller/advertisements',
        label: 'Advertisements',
        icon: Megaphone,
        matchPrefixes: ['/seller/advertisements/'],
      },
      {
        href: '/seller/banners',
        label: 'Banner Promotions',
        icon: Sparkles,
      },
    ],
  },
  {
    label: 'Engagement & Setup',
    items: [
      { href: '/seller/reviews', label: 'Reviews', icon: Star },
      { href: '/seller/questions', label: 'Customer Q&A', icon: MessageSquareMore },
      { href: '/seller/notifications', label: 'Notifications', icon: Bell },
      { href: '/seller/support', label: 'Support Center', icon: HeadphonesIcon },
      { href: '/seller/store', label: 'Store & Pickup', icon: Store },
      { href: '/seller/profile', label: 'Seller Profile', icon: UserCheck },
      { href: '/seller/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function SellerPortalShell({
  title,
  subtitle,
  allowPendingSeller = false,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  allowPendingSeller?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { user, authLoading, logout, refreshSession } = useAppContext();
  const { sidebarCollapsed, mobileSidebarOpen, globalSearch } = useAppSelector(
    (state) => state.sellerUi,
  );
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const syncedSessionRef = useRef(false);

  const isSellerRole = user?.role === 'VENDOR';

  const dashboardQuery = useGetSellerDashboardQuery(undefined, {
    skip: !user || !isSellerRole,
  });

  const notificationsQuery = useGetSellerNotificationsQuery(undefined, {
    skip: !user || !isSellerRole,
  });

  useEffect(() => {
    if (
      user &&
      isSellerRole &&
      !user.vendorId &&
      !syncedSessionRef.current
    ) {
      syncedSessionRef.current = true;
      void refreshSession();
    }
  }, [isSellerRole, refreshSession, user]);

  const unreadCount = useMemo(
    () => (notificationsQuery.data ?? []).filter((n) => !n.isRead).length,
    [notificationsQuery.data],
  );

  const dashboardErrData =
    dashboardQuery.error && 'data' in dashboardQuery.error
      ? (dashboardQuery.error.data as { errorCode?: string; message?: string })
      : null;

  const isNotApproved =
    dashboardErrData?.errorCode === 'VENDOR_NOT_APPROVED' ||
    (dashboardQuery.isSuccess && !dashboardQuery.data?.vendor?.isApproved);

  const primaryStore =
    dashboardQuery.data?.stores?.find((s) => s.isPrimaryBranch) ??
    dashboardQuery.data?.stores?.[0] ??
    null;

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const term = globalSearch.trim();
    if (!term) return;
    router.push(`/seller/products?search=${encodeURIComponent(term)}`);
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen flex-col gap-4 bg-[#F7F9FC] p-8">
        <Skeleton className="h-14 w-full rounded-xl" />
        <div className="grid gap-4 md:grid-cols-4">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] p-6">
        <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-7 text-center shadow-sm">
          <Image
            src="/samik-icon.png"
            alt="Samik Seller Hub"
            width={48}
            height={48}
            className="mx-auto mb-3 h-12 w-12 object-contain"
          />
          <h1 className="text-lg font-extrabold text-[#0F172A]">Samik Seller Hub</h1>
          <p className="mt-1.5 text-sm text-[#475569]">
            Sign in with your approved Seller account to manage products, inventory, orders, and payouts.
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <Link href="/seller/login" className="flex-1">
              <Button fullWidth>Seller Sign In</Button>
            </Link>
            <Link href="/seller/onboarding" className="flex-1">
              <Button fullWidth variant="accent">
                Become a Seller
              </Button>
            </Link>
          </div>
          <Link
            href="/"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0049C9] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Samik Shopping
          </Link>
        </div>
      </div>
    );
  }

  if (!isSellerRole) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] p-6">
        <div className="w-full max-w-md rounded-2xl border border-[#FECACA] bg-white p-7 text-center shadow-sm">
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-[#B91C1C]" />
          <h1 className="text-lg font-extrabold text-[#0F172A]">Seller Account Required</h1>
          <p className="mt-1.5 text-sm text-[#475569]">
            {buildPortalUnauthorizedMessage(user.role, 'SELLER')}
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <Link href={getPortalDashboardPath(user.role)} className="flex-1">
              <Button fullWidth variant="outline">
                Open {getRoleDisplayName(user.role)} Portal
              </Button>
            </Link>
            <Button
              fullWidth
              variant="danger"
              onClick={async () => {
                await logout();
                router.push('/seller/login');
              }}
            >
              Switch to Seller Login
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const renderMainBody = () => {
    if (!allowPendingSeller && isNotApproved) {
      return (
        <div className="mx-auto max-w-2xl rounded-2xl border border-[#F3D9A4] bg-[#FEF8EC] p-7">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#B45309] shadow-xs">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-[#0F172A]">
                  Seller Verification Pending Admin Approval
                </h2>
                <Badge tone="amber">{user.sellerOnboardingStatus || 'UNDER_REVIEW'}</Badge>
              </div>
              <p className="mt-1.5 text-sm text-[#475569]">
                Your Seller Hub workspace opens automatically as soon as your onboarding & KYC documents are approved by Samik Shopping Admin.
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <Link href="/seller/onboarding">
                  <Button size="sm">View / Complete Onboarding Steps</Button>
                </Link>
                <Link href="/seller/profile">
                  <Button size="sm" variant="outline">
                    Check Verification Status
                  </Button>
                </Link>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await refreshSession();
                    void dashboardQuery.refetch();
                  }}
                >
                  Refresh Approval Status
                </Button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return children;
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#0F172A] lg:flex">
      {mobileSidebarOpen && (
        <div
          onClick={() => dispatch(setMobileSidebarOpen(false))}
          className="fixed inset-0 z-40 bg-black/45 lg:hidden"
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-[#E2E8F0] bg-white transition-all duration-200 lg:sticky lg:top-0 lg:h-screen',
          sidebarCollapsed ? 'w-[74px]' : 'w-[258px]',
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
        <div className="flex h-15 items-center justify-between border-b border-[#E2E8F0] bg-[#0049C9] px-3.5 text-white">
          <Link href="/seller/dashboard" className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white p-1">
              <Image
                src="/samik-icon.png"
                alt="Samik Seller Hub"
                width={24}
                height={24}
                className="h-6 w-6 object-contain"
              />
            </div>
            {!sidebarCollapsed && (
              <div className="truncate">
                <p className="text-sm font-extrabold tracking-tight text-white">
                  Samik <span className="text-[#FFEA05]">Seller Hub</span>
                </p>
                <p className="text-[10px] font-medium text-white/75">Marketplace Central</p>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => dispatch(setMobileSidebarOpen(false))}
            className="rounded p-1 text-white/85 hover:bg-white/10 lg:hidden cursor-pointer"
            aria-label="Close seller navigation"
          >
            <X className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => dispatch(toggleSidebarCollapsed())}
            className="hidden rounded p-1 text-white/80 hover:bg-white/10 lg:inline-flex cursor-pointer"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <ChevronRight
              className={cn('h-4 w-4 transition-transform', !sidebarCollapsed && 'rotate-180')}
            />
          </button>
        </div>

        {!sidebarCollapsed && (
          <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs font-bold text-[#0F172A]">
                {primaryStore?.shopName ||
                  dashboardQuery.data?.vendor?.businessName ||
                  user.fullName}
              </p>
              <Badge
                tone={
                  dashboardQuery.data?.vendor?.isApproved
                    ? primaryStore?.isActive === false
                      ? 'amber'
                      : 'emerald'
                    : 'amber'
                }
              >
                {dashboardQuery.data?.vendor?.isApproved
                  ? primaryStore?.isActive === false
                    ? 'Paused'
                    : 'Approved'
                  : 'Pending'}
              </Badge>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-[#64748B]">
              {primaryStore
                ? `${primaryStore.municipality}, ${primaryStore.district}`
                : user.email}
            </p>
          </div>
        )}

        <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
          {SELLER_NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {!sidebarCollapsed && (
                <p className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                  {group.label}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const exactMatch = pathname === item.href;
                  const prefixMatch = (item.matchPrefixes ?? []).some((p) =>
                    pathname.startsWith(p),
                  );
                  const active = exactMatch || prefixMatch;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => dispatch(setMobileSidebarOpen(false))}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={cn(
                        'flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors',
                        active
                          ? 'border-l-3 border-[#FFEA05] bg-[#E8F0FE] text-[#0049C9]'
                          : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0049C9]',
                      )}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="h-4 w-4 shrink-0" />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {!sidebarCollapsed && item.href === '/seller/notifications' && unreadCount > 0 && (
                        <span className="rounded-full bg-[#FFEA05] px-1.5 py-0.5 text-[10px] font-extrabold text-[#00266B]">
                          {unreadCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-[#E2E8F0] p-2.5 space-y-1">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Storefront Home</span>}
          </Link>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.push('/seller/login');
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => dispatch(setMobileSidebarOpen(true))}
              className="rounded-lg border border-[#E2E8F0] p-2 text-[#0F172A] lg:hidden cursor-pointer"
              aria-label="Open seller menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-base font-extrabold text-[#0F172A] sm:text-lg">{title}</h1>
              {subtitle && <p className="text-xs text-[#64748B]">{subtitle}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <form
              onSubmit={handleGlobalSearchSubmit}
              className="hidden items-center overflow-hidden rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 sm:flex"
            >
              <Search className="h-3.5 w-3.5 text-[#64748B]" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => dispatch(setGlobalSearch(e.target.value))}
                placeholder="Search products or SKU..."
                className="h-8 w-44 bg-transparent px-2 text-xs text-[#0F172A] focus:outline-none"
              />
            </form>

            {actions}

            <Link href="/seller/products/add">
              <Button size="sm" variant="accent">
                <Plus className="h-3.5 w-3.5" /> Add Product
              </Button>
            </Link>

            <Link
              href="/seller/notifications"
              className="relative flex h-8.5 w-8.5 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] hover:border-[#0049C9] hover:text-[#0049C9]"
              aria-label="Seller Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0049C9] px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </Link>

            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#0049C9] cursor-pointer"
              >
                <span className="hidden max-w-[120px] truncate sm:inline">
                  {user.fullName}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" />
              </button>
              {accountMenuOpen && (
                <div
                  onMouseLeave={() => setAccountMenuOpen(false)}
                  className="absolute right-0 mt-1.5 w-48 rounded-xl border border-[#E2E8F0] bg-white py-1.5 shadow-lg"
                >
                  <Link
                    href="/seller/profile"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
                  >
                    Seller Profile & KYC
                  </Link>
                  <Link
                    href="/seller/store"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
                  >
                    Store Configuration
                  </Link>
                  <Link
                    href="/seller/settings"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
                  >
                    Account Settings
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      setAccountMenuOpen(false);
                      await logout();
                      router.push('/seller/login');
                    }}
                    className="block w-full border-t border-[#F1F5F9] px-3.5 py-2 text-left text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{renderMainBody()}</main>
      </div>
    </div>
  );
}
