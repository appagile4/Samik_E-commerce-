'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Bike,
  ChevronDown,
  Flame,
  Heart,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  Package,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  User,
  X,
} from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { apiRequest } from '@/lib/api-client';
import { getCategoryVisual } from '@/lib/marketplace-meta';
import {
  getPortalDashboardPath,
  getRoleDisplayName,
  isAnyAdminRole,
  isCustomerRole,
  isSuperAdminRole,
} from '@/lib/rbac';
import type { CartResponse, CategoryItem } from '@/lib/types';
import { useWishlist } from '@/lib/wishlist';

export function StorefrontHeader() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, notifications, logout } = useAppContext();
  const { count: wishlistCount } = useWishlist(Boolean(user && isCustomerRole(user.role)));

  const notifQuery = useQuery<
    Array<{
      _id: string;
      title: string;
      body: string;
      isRead?: boolean;
      metadata?: Record<string, unknown>;
      createdAt?: string;
    }>
  >({
    queryKey: ['customer-notifications', user?.id],
    queryFn: () => apiRequest('/notifications/me'),
    enabled: Boolean(user?.id),
    staleTime: 20_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['customer-notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => apiRequest('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['customer-notifications'] });
    },
  });

  const mergedNotifications = React.useMemo(() => {
    const server = notifQuery.data ?? [];
    const seen = new Set(server.map((n) => n._id));
    const extras = notifications
      .filter((n) => n._id && !seen.has(n._id))
      .map((n) => ({
        _id: n._id || '',
        title: n.title,
        body: n.body,
        isRead: false,
        metadata: undefined as Record<string, unknown> | undefined,
        createdAt: n.createdAt,
      }));
    return [...extras, ...server].slice(0, 12);
  }, [notifQuery.data, notifications]);

  const unreadNotifCount = React.useMemo(
    () => mergedNotifications.filter((n) => !n.isRead).length,
    [mergedNotifications],
  );

  const [searchTerm, setSearchTerm] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const { data: categories } = useQuery({
    queryKey: ['public-categories'],
    queryFn: () => apiRequest<CategoryItem[]>('/categories/public', { skipAuth: true }),
  });

  const { data: cartData } = useQuery({
    queryKey: ['cart', user?.id],
    queryFn: () => apiRequest<CartResponse>('/cart'),
    enabled: Boolean(user && isCustomerRole(user.role)),
  });

  const cartItemCount =
    cartData?.vendorGroups.reduce(
      (sum, g) => sum + g.items.reduce((s, i) => s + i.quantity, 0),
      0,
    ) ?? 0;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim();
    router.push(q ? `/products?q=${encodeURIComponent(q)}` : '/products');
    setMobileMenuOpen(false);
  };

  const userPortalHref = user ? getPortalDashboardPath(user.role) : '/customer/login';

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-[#FFFFFF] shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
      {/* Main Pure White Brand + Pill Search + Action Icons Row */}
      <div className="mx-auto flex w-[90%] items-center justify-between gap-4 py-3">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation"
            className="rounded-md p-1.5 text-[#0F172A] hover:bg-[#F1F5F9] lg:hidden cursor-pointer"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <Link href="/" className="flex items-center">
            <Image
              src="/samik-logo.png"
              alt="Samik Shopping"
              width={185}
              height={70}
              priority
              className="h-10 w-auto object-contain sm:h-11"
            />
          </Link>
        </div>

        {/* Rounded Pill Search Bar */}
        <form onSubmit={handleSearch} className="hidden flex-1 max-w-2xl md:flex">
          <div className="flex w-full items-center overflow-hidden rounded-full border border-[#CBD5E1] bg-[#F8FAFC] transition-colors focus-within:border-[#0049C9] focus-within:bg-white">
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search for products, brands and more..."
              className="h-10 flex-1 bg-transparent px-5 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Search products"
              className="flex h-10 w-13 items-center justify-center bg-[#0049C9] text-white transition-colors hover:bg-[#00389E] cursor-pointer"
            >
              <Search className="h-4 w-4" />
            </button>
          </div>
        </form>

        {/* Clean Vertical Action Icons */}
        <div className="flex items-center gap-3 sm:gap-5 shrink-0">
          {user && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="relative flex flex-col items-center gap-0.5 text-[#334155] hover:text-[#0049C9] cursor-pointer"
              >
                <Bell className="h-5 w-5 stroke-[1.75]" />
                <span className="hidden text-[11px] font-medium sm:inline">Alerts</span>
                {unreadNotifCount > 0 && (
                  <span className="absolute -right-1.5 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FFEA05] px-1 text-[10px] font-extrabold text-[#00266B]">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-lg border border-[#E2E8F0] bg-white p-3 shadow-xl z-50">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#0049C9]">
                      Notifications {unreadNotifCount > 0 ? `(${unreadNotifCount})` : ''}
                    </p>
                    {user && unreadNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={() => markAllReadMutation.mutate()}
                        className="text-[11px] font-semibold text-[#0049C9] hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {mergedNotifications.length === 0 ? (
                    <p className="py-3 text-xs text-[#64748B]">
                      {user ? 'No notifications yet.' : 'Sign in to view your live order & alert updates.'}
                    </p>
                  ) : (
                    <ul className="max-h-64 space-y-2 overflow-y-auto">
                      {mergedNotifications.map((n, i) => (
                        <li key={n._id || i}>
                          <button
                            type="button"
                            onClick={() => {
                              if (n._id && !n.isRead && user) {
                                markReadMutation.mutate(n._id);
                              }
                              setNotifOpen(false);
                              const meta = (n.metadata || {}) as Record<string, string>;
                              if (meta.orderId) {
                                router.push('/account?tab=orders');
                              } else if (meta.ticketId) {
                                router.push('/support');
                              } else {
                                router.push('/notifications');
                              }
                            }}
                            className={`w-full rounded border p-2 text-left text-xs transition cursor-pointer ${
                              n.isRead
                                ? 'border-[#E2E8F0] bg-[#F8FAFC]'
                                : 'border-[#0049C9]/30 bg-[#EFF6FF]'
                            }`}
                          >
                            <p className="font-semibold text-[#0F172A]">{n.title}</p>
                            <p className="text-[#475569] line-clamp-2">{n.body}</p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-2.5 border-t border-[#E2E8F0] pt-2 text-center">
                    <Link
                      href="/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-bold text-[#0049C9] hover:underline"
                    >
                      Open Notification Center &amp; Push Settings
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}

          {user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                className="flex flex-col items-center gap-0.5 text-[#0049C9] hover:text-[#00389E] cursor-pointer"
              >
                <div className="flex items-center gap-0.5">
                  <User className="h-5 w-5 stroke-[1.8]" />
                  <ChevronDown className="h-3 w-3" />
                </div>
                <span className="max-w-[82px] truncate text-[11px] font-semibold">
                  {(user.fullName || user.email || 'Account').split(' ')[0]}
                </span>
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-lg border border-[#E2E8F0] bg-white py-2 shadow-xl z-50">
                  <div className="border-b border-[#F1F5F9] px-4 py-2">
                    <p className="truncate text-xs font-bold text-[#0F172A]">
                      {user.fullName || user.email}
                    </p>
                    <p className="truncate text-[11px] text-[#64748B]">{user.email}</p>
                  </div>
                  <Link
                    href="/account?tab=profile"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-[#1E293B] hover:bg-[#F8FAFC] hover:text-[#0049C9]"
                  >
                    <User className="h-3.5 w-3.5" /> My Profile (Edit)
                  </Link>
                  <Link
                    href="/account?tab=orders"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-[#1E293B] hover:bg-[#F8FAFC] hover:text-[#0049C9]"
                  >
                    <Package className="h-3.5 w-3.5" /> My Orders
                  </Link>
                  <Link
                    href="/account?tab=addresses"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-[#1E293B] hover:bg-[#F8FAFC] hover:text-[#0049C9]"
                  >
                    <MapPin className="h-3.5 w-3.5" /> Manage Addresses
                  </Link>
                  <Link
                    href="/wishlist"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-[#1E293B] hover:bg-[#F8FAFC] hover:text-[#0049C9]"
                  >
                    <Heart className="h-3.5 w-3.5" /> Saved Wishlist
                  </Link>
                  {user.role === 'VENDOR' && (
                    <Link
                      href={userPortalHref}
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-[#0049C9] hover:bg-[#F8FAFC]"
                    >
                      <Store className="h-3.5 w-3.5" /> Seller Dashboard
                    </Link>
                  )}
                  {user.role === 'DELIVERY_PARTNER' && (
                    <Link
                      href="/delivery-partner/application-status"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-[#0049C9] hover:bg-[#F8FAFC]"
                    >
                      <Bike className="h-3.5 w-3.5" /> Delivery Application Status
                    </Link>
                  )}
                  {isAnyAdminRole(user.role) && (
                    <Link
                      href={isSuperAdminRole(user.role) ? '/super-admin' : '/staff-admin'}
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-[#0049C9] hover:bg-[#F8FAFC]"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />{' '}
                      {getRoleDisplayName(user.role)} Panel
                    </Link>
                  )}
                  <div className="mt-1 border-t border-[#F1F5F9] pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void logout();
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-xs font-semibold text-[#b91c1c] hover:bg-red-50 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Logout
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <Link
              href="/auth"
              className="flex flex-col items-center gap-0.5 text-[#1E293B] hover:text-[#0049C9] transition-colors"
            >
              <User className="h-5 w-5 stroke-[1.75]" />
              <span className="text-[11px] font-medium whitespace-nowrap">Sign In/Login</span>
            </Link>
          )}

          <Link
            href="/wishlist"
            className="relative flex flex-col items-center gap-0.5 text-[#1E293B] hover:text-[#0049C9] transition-colors"
          >
            <Heart className="h-5 w-5 stroke-[1.75]" />
            <span className="hidden text-[11px] font-medium sm:inline">Wishlist</span>
            {wishlistCount > 0 && (
              <span className="absolute -right-1.5 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FFEA05] px-1 text-[10px] font-extrabold text-[#00266B] tabular-nums">
                {wishlistCount}
              </span>
            )}
          </Link>

          <Link
            href="/become-a-seller"
            className="hidden xl:flex flex-col items-center gap-0.5 text-[#1E293B] hover:text-[#0049C9] transition-colors shrink-0"
          >
            <Store className="h-5 w-5 stroke-[1.75]" />
            <span className="text-[11px] font-medium whitespace-nowrap">Become a Seller</span>
          </Link>

          <Link
            href="/cart"
            className="relative flex flex-col items-center gap-0.5 text-[#1E293B] hover:text-[#0049C9] transition-colors"
          >
            <ShoppingCart className="h-5 w-5 stroke-[1.75]" />
            <span className="hidden text-[11px] font-medium sm:inline">Cart</span>
            <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#0049C9] px-1 text-[10px] font-bold text-white tabular-nums">
              {cartItemCount}
            </span>
          </Link>
        </div>
      </div>

      {/* Category Quick Strip Bar */}
      <div className="hidden border-t border-[#F1F5F9] bg-[#FFFFFF] lg:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 overflow-x-auto px-6 py-2 text-xs font-medium text-[#1E293B]">
          <Link
            href="/products"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[#0049C9] font-semibold hover:bg-[#E8F0FE]"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>All Products</span>
          </Link>

          <Link
            href="/deals"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[#E11D48] font-bold hover:bg-[#FEF2F2]"
          >
            <Flame className="h-3.5 w-3.5" />
            <span>Hot Deals</span>
          </Link>

          {(categories ?? []).slice(0, 8).map((cat) => {
            const visual = getCategoryVisual(cat.slug, cat.name);
            const Icon = visual.icon;
            return (
              <Link
                key={cat._id}
                href={`/products?categoryId=${cat._id}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[#334155] transition-colors hover:bg-[#F8FAFC] hover:text-[#0049C9]"
              >
                <Icon className={`h-3.5 w-3.5 ${visual.iconColor}`} />
                <span>{visual.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Mobile Search + Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="border-t border-[#E2E8F0] bg-white px-4 py-3 lg:hidden space-y-3">
          <form onSubmit={handleSearch} className="flex overflow-hidden rounded-full border border-[#CBD5E1]">
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search for products, brands..."
              className="h-9 flex-1 px-4 text-sm focus:outline-none"
            />
            <button type="submit" className="bg-[#0049C9] px-4 text-white">
              <Search className="h-4 w-4" />
            </button>
          </form>

          <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
            <Link
              href="/products"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md bg-[#E8F0FE] px-3 py-2 text-[#0049C9]"
            >
              All Products
            </Link>
            <Link
              href="/deals"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md bg-[#FEF2F2] px-3 py-2 text-[#E11D48]"
            >
              Hot Deals
            </Link>
            <Link
              href="/orders"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md bg-[#F8FAFC] px-3 py-2 text-[#0F172A]"
            >
              Track Orders
            </Link>
            <Link
              href="/wishlist"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md bg-[#F8FAFC] px-3 py-2 text-[#0F172A]"
            >
              Wishlist
            </Link>
            <Link
              href="/become-a-seller"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md bg-[#FFEA05] px-3 py-2 text-[#00266B]"
            >
              Become a Seller
            </Link>
            <Link
              href="/support"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-md bg-[#F8FAFC] px-3 py-2 text-[#0F172A]"
            >
              Help Center
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
