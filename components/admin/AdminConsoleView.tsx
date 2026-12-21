'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  Banknote,
  Bell,
  Boxes,
  ClipboardCheck,
  Eye,
  Headphones,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Megaphone,
  Menu,
  Monitor,
  ScrollText,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Star,
  Store,
  Truck,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { AdminBannerManagerSection } from '@/components/admin/AdminBannerManagerSection';
import { AdminBloggerManagementSection } from '@/components/admin/AdminBloggerManagementSection';
import { AdminBrandsSection } from '@/components/admin/AdminBrandsSection';
import { AdminNotificationManagementSection } from '@/components/admin/AdminNotificationManagementSection';
import { AdminSupportManagementSection } from '@/components/admin/AdminSupportManagementSection';
import { UniversalNotificationBell } from '@/components/notifications/UniversalNotificationBell';
import { UniversalNotificationCenter } from '@/components/notifications/UniversalNotificationCenter';
import {
  DeliveriesRidersSection,
  FinanceAdminSection,
  OrdersReturnsSection,
  OverviewMonitoringSection,
  ProductModerationSection,
  ProductReviewsModerationSection,
  SupportAndAuditSection,
  type AdminSectionKey,
} from '@/components/admin/AdminMonitoringSections';
import {
  AdminAdsControlSection,
  AdminDeliveryCompSection,
  AdminLedgerGatewaysSection,
  AdminPoliciesGovernanceSection,
  AdminReturnsQcSection,
} from '@/components/admin/AdminFinanceOpsSections';
import { AdminSellerDrawer, statusBadgeTone } from '@/components/admin/AdminSellerDrawer';
import { useAppContext } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { DataTable } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/Input';
import { PaginationBar } from '@/components/ui/PaginationBar';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import {
  buildPortalUnauthorizedMessage,
  getPortalDashboardPath,
  getRoleDisplayName,
  isRoleAllowedForPortal,
  isStaffAdminRole,
  isSuperAdminRole,
} from '@/lib/rbac';
import type { AdminSellerListItem } from '@/lib/seller-onboarding-types';
import type { AuthUser } from '@/lib/types';

interface AdminSellersResp {
  items: AdminSellerListItem[];
  countsByStatus: Record<string, number>;
  meta: { page: number; limit: number; total: number; totalPages: number };
}

const SELLER_STATUS_FILTERS = [
  'ALL',
  'PENDING_ADMIN_APPROVAL',
  'PENDING_DOCUMENTS',
  'PENDING_VERIFICATION',
  'PENDING_BUSINESS_DETAILS',
  'PENDING_BANK_VERIFICATION',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
] as const;

interface AdminSidebarItem {
  key: AdminSectionKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  requiredPermissions?: string[];
  superAdminOnly?: boolean;
}

function AdminConsoleContent({ panelMode }: { panelMode: 'SUPER_ADMIN' | 'STAFF_ADMIN' }) {
  const searchParams = useSearchParams();
  const { user, authLoading, setSession, clearSession, logout } = useAppContext();

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(
    searchParams.get('message') || null,
  );

  const requestedSection = (searchParams.get('section') || searchParams.get('tab') || '').toUpperCase();
  const initialAdminSection: AdminSectionKey =
    requestedSection === 'ADMIN_NOTIFICATIONS' || requestedSection === 'NOTIFICATIONS'
      ? 'ADMIN_NOTIFICATIONS'
      : requestedSection === 'NOTIFICATION_MANAGEMENT'
        ? 'NOTIFICATION_MANAGEMENT'
        : panelMode === 'SUPER_ADMIN'
          ? 'OVERVIEW'
          : 'ORDERS_RETURNS';

  const [activeSection, setActiveSection] = useState<AdminSectionKey>(initialAdminSection);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const SELLER_PAGE_SIZE = 15;
  const [sellerStatusFilter, setSellerStatusFilter] = useState<string>('ALL');
  const [sellerSearch, setSellerSearch] = useState('');
  const [sellerPage, setSellerPage] = useState(1);
  const [selectedSellerId, setSelectedSellerId] = useState<string | null>(null);

  const isAuthorizedAdmin = Boolean(
    user &&
      (panelMode === 'SUPER_ADMIN'
        ? isSuperAdminRole(user.role)
        : isStaffAdminRole(user.role)),
  );

  const userPermissions = useMemo(
    () => new Set(user?.permissions ?? []),
    [user?.permissions],
  );
  const canReadSellers =
    isAuthorizedAdmin &&
    (panelMode === 'SUPER_ADMIN' || userPermissions.has('vendors.read'));

  const sellersQuery = useQuery({
    queryKey: [
      'admin-sellers-list',
      panelMode,
      activeSection === 'ACTIVE_SELLERS' ? 'APPROVED' : sellerStatusFilter,
      sellerSearch,
      sellerPage,
    ],
    queryFn: () => {
      const effectiveStatus = activeSection === 'ACTIVE_SELLERS' ? 'APPROVED' : sellerStatusFilter;
      return apiRequest<AdminSellersResp>(
        `/admin/sellers?status=${encodeURIComponent(effectiveStatus)}&search=${encodeURIComponent(sellerSearch)}&page=${sellerPage}&limit=${SELLER_PAGE_SIZE}`,
      );
    },
    enabled: canReadSellers,
  });

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    setLoginError(null);
    const endpoint =
      panelMode === 'SUPER_ADMIN' ? '/auth/super-admin/login' : '/auth/staff-admin/login';
    try {
      const res = await apiRequest<{
        accessToken: string;
        refreshToken: string;
        user: AuthUser;
      }>(endpoint, {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
          deviceInfo: `samik-${panelMode.toLowerCase()}-console`,
        }),
      });

      if (!isRoleAllowedForPortal(res.user.role, panelMode)) {
        clearSession();
        setLoginError(buildPortalUnauthorizedMessage(res.user.role, panelMode));
        return;
      }
      setSession(res.accessToken, res.refreshToken, res.user);
    } catch (err) {
      setLoginError(
        err instanceof ApiClientError ? err.message : 'Admin authentication failed',
      );
    } finally {
      setLoginBusy(false);
    }
  };

  const counts = sellersQuery.data?.countsByStatus ?? {};
  const pendingApprovalCount = counts['PENDING_ADMIN_APPROVAL'] ?? 0;
  const approvedCount = counts['APPROVED'] ?? 0;

  const allSidebarItems: AdminSidebarItem[] = useMemo(
    () => [
      {
        key: 'OVERVIEW',
        label: 'Overview & System Health',
        icon: LayoutDashboard,
        requiredPermissions: ['analytics.read'],
      },
      {
        key: 'SELLERS_KYC',
        label: 'Seller Onboarding & KYC',
        icon: UserCheck,
        badge: pendingApprovalCount > 0 ? pendingApprovalCount : undefined,
        requiredPermissions: ['vendors.read', 'vendors.approve'],
      },
      {
        key: 'ACTIVE_SELLERS',
        label: 'Active Sellers & Stores',
        icon: Store,
        requiredPermissions: ['vendors.read'],
      },
      {
        key: 'PRODUCTS',
        label: 'Product Moderation',
        icon: Boxes,
        requiredPermissions: ['products.moderate', 'products.approve'],
      },
      {
        key: 'REVIEWS',
        label: 'Customer Reviews',
        icon: Star,
        requiredPermissions: ['products.moderate'],
      },
      {
        key: 'BRANDS',
        label: 'Brands & Categories',
        icon: Award,
        requiredPermissions: ['products.moderate'],
      },
      {
        key: 'WEBSITE_BANNER',
        label: 'Website Banner',
        icon: Monitor,
        superAdminOnly: true,
      },
      {
        key: 'APP_BANNER',
        label: 'App Banner',
        icon: Smartphone,
        superAdminOnly: true,
      },
      {
        key: 'ORDERS_RETURNS',
        label: 'Orders & Returns',
        icon: ClipboardCheck,
        requiredPermissions: ['orders.manage', 'returns.manage'],
      },
      {
        key: 'DELIVERIES_RIDERS',
        label: 'Deliveries & Riders',
        icon: Truck,
        requiredPermissions: ['delivery.manage'],
      },
      {
        key: 'DUES_COD',
        label: 'Dues, COD & Settlements',
        icon: Banknote,
        requiredPermissions: ['payments.read', 'payouts.approve'],
      },
      {
        key: 'GL_GATEWAYS',
        label: 'GL, Gateways & Commissions',
        icon: Banknote,
        requiredPermissions: ['payments.read', 'settings.update'],
      },
      {
        key: 'PAYOUTS',
        label: 'Payments & Withdrawals',
        icon: Wallet,
        requiredPermissions: ['payments.read', 'payouts.approve'],
      },
      {
        key: 'RETURNS_QC',
        label: 'Warehouse QC & Return Rules',
        icon: ClipboardCheck,
        requiredPermissions: ['inspections.manage', 'returns.manage', 'refunds.approve'],
      },
      {
        key: 'DELIVERY_COMP',
        label: 'Delivery KYC, Salary & Incentives',
        icon: Truck,
        requiredPermissions: ['salary.manage', 'delivery.manage'],
      },
      {
        key: 'ADS_ADMIN',
        label: 'Ads Governance & Pricing',
        icon: LayoutDashboard,
        requiredPermissions: ['ads.manage', 'ads.pricing'],
      },
      {
        key: 'POLICIES_GOVERNANCE',
        label: 'Policies, RBAC & Maker-Checker',
        icon: ShieldCheck,
        superAdminOnly: true,
      },
      {
        key: 'SUPPORT_MANAGEMENT',
        label: 'Support Management',
        icon: Headphones,
        superAdminOnly: true,
      },
      {
        key: 'NOTIFICATION_MANAGEMENT',
        label: 'Notification Management',
        icon: Megaphone,
        requiredPermissions: [
          'notifications.broadcast.global',
          'notifications.broadcast.scoped',
          'notifications.analytics.read',
          'notifications.templates.manage',
          'notifications.settings.manage',
        ],
      },
      {
        key: 'ADMIN_NOTIFICATIONS',
        label: 'My Notifications',
        icon: Bell,
      },
      {
        key: 'BLOGGER_MANAGEMENT',
        label: 'Blogger Management',
        icon: ScrollText,
        superAdminOnly: true,
      },
      {
        key: 'SUPPORT',
        label: 'Support Tickets',
        icon: Headphones,
        requiredPermissions: ['support.manage', 'support.assign'],
      },
      {
        key: 'SETTINGS',
        label: 'COD & Fare Rules',
        icon: Settings2,
        requiredPermissions: ['settings.update'],
      },
      {
        key: 'AUDIT',
        label: 'System Audit Logs',
        icon: ScrollText,
        requiredPermissions: ['audit.read'],
      },
    ],
    [pendingApprovalCount],
  );

  const visibleSidebarItems = useMemo(() => {
    if (panelMode === 'SUPER_ADMIN') return allSidebarItems;
    return allSidebarItems.filter((item) => {
      if (item.superAdminOnly) return false;
      if (!item.requiredPermissions || item.requiredPermissions.length === 0) return true;
      return item.requiredPermissions.some((perm) => userPermissions.has(perm));
    });
  }, [allSidebarItems, panelMode, userPermissions]);

  const effectiveSection = useMemo(() => {
    if (visibleSidebarItems.some((item) => item.key === activeSection)) {
      return activeSection;
    }
    return visibleSidebarItems[0]?.key ?? null;
  }, [activeSection, visibleSidebarItems]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#0F172A] px-4 py-12 flex items-center justify-center">
        <div className="rounded-xl border border-slate-700 bg-slate-900 px-6 py-4 text-sm font-semibold text-slate-200">
          Verifying {panelMode === 'SUPER_ADMIN' ? 'Super Admin' : 'Staff Admin'} credentials...
        </div>
      </div>
    );
  }

  if (!isAuthorizedAdmin) {
    const portalTitle =
      panelMode === 'SUPER_ADMIN' ? 'Samik Super Admin' : 'Samik Staff Admin';
    const portalSubtitle =
      panelMode === 'SUPER_ADMIN'
        ? 'Strictly isolated Super Admin executive portal — requires SUPER_ADMIN role'
        : 'Departmental Staff Admin workspace — permissions controlled by Super Admin';
    const otherAdminHref = panelMode === 'SUPER_ADMIN' ? '/staff-admin' : '/super-admin';
    const otherAdminLabel =
      panelMode === 'SUPER_ADMIN' ? 'Switch to Staff Admin Login' : 'Switch to Super Admin Login';

    return (
      <div className="min-h-screen bg-[#0F172A] px-4 py-12 flex items-center justify-center">
        <div className="w-full max-w-md space-y-5">
          <div className="text-center text-white space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0049C9] text-white shadow-lg">
              <LockKeyhole className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">{portalTitle}</h1>
            <p className="text-xs text-slate-300">{portalSubtitle}</p>
          </div>

          <Card className="border-slate-700/70 bg-white">
            <CardHeader
              title={
                panelMode === 'SUPER_ADMIN'
                  ? 'Super Admin Sign In'
                  : 'Staff Admin Sign In'
              }
              subtitle={
                panelMode === 'SUPER_ADMIN'
                  ? 'Staff Admin, Seller, Customer & Delivery accounts are blocked here'
                  : 'Super Admin & non-staff accounts must use their own dedicated logins'
              }
            />
            <CardBody className="space-y-4">
              {user && !isAuthorizedAdmin && (
                <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] space-y-2.5">
                  <div className="flex items-start gap-2 font-semibold">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      {buildPortalUnauthorizedMessage(user.role, panelMode, user.supportDepartment)}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link href={getPortalDashboardPath(user.role, user.supportDepartment)}>
                      <Button size="sm" variant="outline">
                        Open {getRoleDisplayName(user.role, user.supportDepartment)} Portal
                      </Button>
                    </Link>
                    <Button size="sm" variant="danger" onClick={() => void logout()}>
                      Sign Out Current Account
                    </Button>
                  </div>
                </div>
              )}

              {loginError && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {loginError}
                </div>
              )}

              <form onSubmit={handleAdminLogin} className="space-y-4">
                <Input
                  label="Admin Email Address"
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder={
                    panelMode === 'SUPER_ADMIN'
                      ? 'superadmin@shopixo.com'
                      : 'staff@shopixo.com'
                  }
                  required
                />
                <Input
                  label="Password"
                  type="password"
                  enablePasswordToggle
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter admin password"
                  required
                />
                <Button type="submit" fullWidth loading={loginBusy}>
                  Sign In to {panelMode === 'SUPER_ADMIN' ? 'Super Admin' : 'Staff Admin'} Panel
                </Button>
              </form>

              <div className="border-t border-[var(--border-hairline)] pt-3 flex items-center justify-between text-xs text-[var(--ink-muted)]">
                <Link href={otherAdminHref} className="font-semibold text-[#0049C9] hover:underline">
                  {otherAdminLabel}
                </Link>
                <Link href="/" className="font-semibold text-[#475569] hover:underline">
                  Storefront
                </Link>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F1F5F9] flex flex-col lg:flex-row">
      {/* Monitoring Left Sidebar */}
      <aside
        className={`${
          mobileMenuOpen ? 'fixed inset-0 z-40 flex' : 'hidden'
        } lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-68 lg:shrink-0 flex-col bg-[#0F172A] text-white`}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#0049C9] font-bold">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold tracking-tight">
                {panelMode === 'SUPER_ADMIN' ? 'Samik Super Admin' : 'Samik Staff Admin'}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {panelMode === 'SUPER_ADMIN' ? 'Root Executive Control' : 'Delegated Staff Ops'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden rounded p-1 text-slate-300 hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleSidebarItems.map((item) => {
            const Icon = item.icon;
            const active = effectiveSection === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveSection(item.key);
                  setSellerPage(1);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0049C9] text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span className="rounded-full bg-[#FFEA05] px-2 py-0.5 text-[10px] font-extrabold text-[#00266B]">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4 space-y-3">
          <div className="text-xs">
            <p className="font-semibold truncate text-white">{user?.fullName || 'Administrator'}</p>
            <p className="truncate text-[11px] text-slate-400">{user?.email}</p>
            <p className="mt-1 font-mono text-[10px] text-[#FFEA05]">{user?.role}</p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              className="flex-1 border border-slate-700 text-xs"
              onClick={() => void logout()}
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </Button>
          </div>
        </div>
      </aside>

      {/* Main Monitoring Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--border-hairline)] bg-white px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-md border border-[var(--border-hairline)] p-1.5"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-lg font-extrabold text-[#0F172A]">
                {visibleSidebarItems.find((s) => s.key === effectiveSection)?.label ||
                  'Admin Workspace'}
              </h1>
              <p className="text-xs text-[var(--ink-secondary)]">
                {panelMode === 'SUPER_ADMIN'
                  ? 'Full marketplace governance, banners, RBAC, finance & telemetry'
                  : `Permission-scoped operations · ${user?.permissions?.length ?? 0} permission(s) active`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <UniversalNotificationBell
              onOpenCenter={() => setActiveSection('ADMIN_NOTIFICATIONS')}
              label="Alerts"
            />
            <Badge tone={panelMode === 'SUPER_ADMIN' ? 'blue' : 'emerald'}>
              {panelMode === 'SUPER_ADMIN' ? 'SUPER ADMIN' : 'STAFF ADMIN'}
            </Badge>
            <Link href="/" className="text-xs font-semibold text-[#0049C9] hover:underline">
              Storefront ↗
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 space-y-5">
          {!effectiveSection && (
            <Card>
              <CardHeader
                title="No Modules Assigned"
                subtitle="Your Staff Admin account currently has no active permission grants."
              />
              <CardBody className="text-xs text-[var(--ink-secondary)]">
                Ask your Super Admin to assign permissions in Staff Admin RBAC Governance, then sign out and sign back in.
              </CardBody>
            </Card>
          )}

          {effectiveSection === 'OVERVIEW' && (
            <OverviewMonitoringSection
              pendingSellersCount={pendingApprovalCount}
              approvedSellersCount={approvedCount}
            />
          )}

          {(effectiveSection === 'SELLERS_KYC' || effectiveSection === 'ACTIVE_SELLERS') &&
            canReadSellers && (
              <Card>
                <CardHeader
                  title={
                    effectiveSection === 'ACTIVE_SELLERS'
                      ? 'Live Approved Sellers & Storefronts'
                      : 'Seller Onboarding Queue & KYC Verification'
                  }
                  subtitle="Review business details, PAN/GSTIN, masked bank accounts, signed KYC files & audit logs"
                />
                <CardBody className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {effectiveSection === 'SELLERS_KYC' && (
                      <div className="flex flex-wrap gap-1.5">
                        {SELLER_STATUS_FILTERS.map((st) => (
                          <Button
                            key={st}
                            size="sm"
                            variant={sellerStatusFilter === st ? 'primary' : 'outline'}
                            onClick={() => {
                              setSellerStatusFilter(st);
                              setSellerPage(1);
                            }}
                          >
                            {st} (
                            {st === 'ALL' ? sellersQuery.data?.meta.total ?? 0 : counts[st] ?? 0})
                          </Button>
                        ))}
                      </div>
                    )}
                    <input
                      value={sellerSearch}
                      onChange={(e) => {
                        setSellerSearch(e.target.value);
                        setSellerPage(1);
                      }}
                      placeholder="Search store, PAN, email, mobile or code..."
                      className="h-9 w-72 rounded-md border border-[var(--border-hairline)] bg-white px-3 text-xs"
                    />
                  </div>

                  <DataTable
                    data={sellersQuery.data?.items ?? []}
                    loading={sellersQuery.isLoading}
                    keyExtractor={(r) => r._id}
                    emptyTitle="No seller records matching this filter"
                    columns={[
                      {
                        key: 'code',
                        header: 'Seller / Store',
                        render: (r) => (
                          <div>
                            <p className="font-semibold text-xs text-[#0F172A]">
                              {r.store?.storeName || r.business?.displayName || r.fullName}
                            </p>
                            <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                              {r.sellerCode} · {r.email}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'biz',
                        header: 'Business / PAN',
                        render: (r) => (
                          <div className="text-xs">
                            <p>{r.business?.legalBusinessName || '—'}</p>
                            <p className="font-mono text-[11px] text-[var(--ink-secondary)]">
                              PAN: {r.business?.panNumber || 'Pending'}
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'otp',
                        header: 'Email & Mobile',
                        render: (r) => (
                          <div className="flex gap-1">
                            <Badge tone={r.verification?.emailVerified ? 'emerald' : 'danger'}>
                              Email
                            </Badge>
                            <Badge tone={r.verification?.mobileVerified ? 'emerald' : 'danger'}>
                              Mobile
                            </Badge>
                          </div>
                        ),
                      },
                      {
                        key: 'bank',
                        header: 'Bank & Docs',
                        render: (r) => (
                          <div className="text-xs">
                            <p className="font-mono">{r.bank?.maskedAccountNumber || 'No Bank'}</p>
                            <p className="text-[11px] text-[var(--ink-muted)]">
                              Docs: {r.documentSummary.verified}/{r.documentSummary.total} verified
                            </p>
                          </div>
                        ),
                      },
                      {
                        key: 'status',
                        header: 'Workflow Status',
                        render: (r) => (
                          <Badge tone={statusBadgeTone(r.status)}>{r.status}</Badge>
                        ),
                      },
                      {
                        key: 'action',
                        header: 'Inspect',
                        render: (r) => (
                          <Button size="sm" onClick={() => setSelectedSellerId(r._id)}>
                            <Eye className="h-3.5 w-3.5" /> Review KYC
                          </Button>
                        ),
                      },
                    ]}
                  />
                  <PaginationBar
                    page={sellersQuery.data?.meta?.page ?? sellerPage}
                    totalPages={sellersQuery.data?.meta?.totalPages ?? 1}
                    total={sellersQuery.data?.meta?.total ?? sellersQuery.data?.items.length ?? 0}
                    limit={sellersQuery.data?.meta?.limit ?? SELLER_PAGE_SIZE}
                    loading={sellersQuery.isFetching}
                    onPageChange={setSellerPage}
                    itemLabel="sellers"
                  />
                </CardBody>
              </Card>
            )}

          {effectiveSection === 'PRODUCTS' && <ProductModerationSection />}
          {effectiveSection === 'REVIEWS' && <ProductReviewsModerationSection />}
          {effectiveSection === 'BRANDS' && <AdminBrandsSection />}
          {effectiveSection === 'WEBSITE_BANNER' && panelMode === 'SUPER_ADMIN' && (
            <AdminBannerManagerSection platform="WEBSITE" />
          )}
          {effectiveSection === 'APP_BANNER' && panelMode === 'SUPER_ADMIN' && (
            <AdminBannerManagerSection platform="APP" />
          )}
          {effectiveSection === 'ORDERS_RETURNS' && <OrdersReturnsSection />}
          {effectiveSection === 'DELIVERIES_RIDERS' && <DeliveriesRidersSection />}
          {effectiveSection === 'DUES_COD' && <FinanceAdminSection mode="DUES_COD" />}
          {effectiveSection === 'GL_GATEWAYS' && <AdminLedgerGatewaysSection />}
          {effectiveSection === 'PAYOUTS' && <FinanceAdminSection mode="PAYOUTS" />}
          {effectiveSection === 'RETURNS_QC' && <AdminReturnsQcSection />}
          {effectiveSection === 'DELIVERY_COMP' && <AdminDeliveryCompSection />}
          {effectiveSection === 'ADS_ADMIN' && <AdminAdsControlSection />}
          {effectiveSection === 'POLICIES_GOVERNANCE' && panelMode === 'SUPER_ADMIN' && (
            <AdminPoliciesGovernanceSection />
          )}
          {effectiveSection === 'SUPPORT_MANAGEMENT' && panelMode === 'SUPER_ADMIN' && (
            <AdminSupportManagementSection />
          )}
          {effectiveSection === 'NOTIFICATION_MANAGEMENT' && (
            <AdminNotificationManagementSection isSuperAdmin={panelMode === 'SUPER_ADMIN'} />
          )}
          {effectiveSection === 'ADMIN_NOTIFICATIONS' && (
            <UniversalNotificationCenter
              portalLabel={panelMode === 'SUPER_ADMIN' ? 'Super Admin' : 'Staff Admin'}
            />
          )}
          {effectiveSection === 'BLOGGER_MANAGEMENT' && panelMode === 'SUPER_ADMIN' && (
            <AdminBloggerManagementSection />
          )}
          {effectiveSection === 'SUPPORT' && <SupportAndAuditSection mode="SUPPORT" />}
          {effectiveSection === 'SETTINGS' && <SupportAndAuditSection mode="SETTINGS" />}
          {effectiveSection === 'AUDIT' && <SupportAndAuditSection mode="AUDIT" />}
        </main>
      </div>

      {selectedSellerId && (
        <AdminSellerDrawer
          sellerId={selectedSellerId}
          onClose={() => setSelectedSellerId(null)}
        />
      )}
    </div>
  );
}

export function AdminConsoleView({ panelMode }: { panelMode: 'SUPER_ADMIN' | 'STAFF_ADMIN' }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0F172A] px-4 py-12 flex items-center justify-center text-sm font-medium text-slate-200">
          Loading Samik Admin Workspace...
        </div>
      }
    >
      <AdminConsoleContent panelMode={panelMode} />
    </Suspense>
  );
}
