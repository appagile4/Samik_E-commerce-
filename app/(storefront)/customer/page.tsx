'use client';

import React from 'react';
import Link from 'next/link';
import { Bell, Heart, LifeBuoy, MapPin, Package, ShoppingBag, User } from 'lucide-react';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';

const CUSTOMER_TILES = [
  {
    href: '/orders',
    title: 'My Orders & Returns',
    desc: 'Track deliveries, download invoices, request returns or replacements.',
    icon: Package,
  },
  {
    href: '/cart',
    title: 'Shopping Cart',
    desc: 'Review multi-seller cart items and proceed to verified checkout.',
    icon: ShoppingBag,
  },
  {
    href: '/wishlist',
    title: 'Saved Wishlist',
    desc: 'View favorite products, price drops, and stock status.',
    icon: Heart,
  },
  {
    href: '/account?tab=addresses',
    title: 'Delivery Addresses',
    desc: 'Manage default delivery addresses and ward/PIN instructions.',
    icon: MapPin,
  },
  {
    href: '/notifications',
    title: 'Notifications',
    desc: 'Order confirmation, shipping updates, refund & payment alerts.',
    icon: Bell,
  },
  {
    href: '/support',
    title: 'Customer Support',
    desc: 'Submit support tickets or follow up on open resolutions.',
    icon: LifeBuoy,
  },
];

export default function CustomerDashboardPage() {
  const { user, logout } = useAppContext();

  return (
    <RoleRouteGuard
      portal="CUSTOMER"
      portalLabel="Customer"
      loginHref="/customer/login"
      registerHref="/customer/register"
      registerLabel="Create Customer Account"
    >
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EEF3FC] text-[#0049C9]">
              <User className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0049C9]">
                Customer Portal · CUSTOMER
              </p>
              <h1 className="text-xl font-extrabold text-[#0F172A]">
                Welcome, {user?.fullName || user?.email}
              </h1>
              <p className="text-xs text-[#64748B]">{user?.email}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/account">
              <Button variant="primary" size="sm">
                Manage Profile
              </Button>
            </Link>
            <Button variant="outline" size="sm" onClick={() => void logout()}>
              Sign Out
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CUSTOMER_TILES.map((tile) => {
            const Icon = tile.icon;
            return (
              <Link key={tile.href} href={tile.href} className="group block">
                <Card className="h-full transition-colors group-hover:border-[#0049C9]">
                  <CardHeader
                    title={tile.title}
                    action={
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EEF3FC] text-[#0049C9]">
                        <Icon className="h-4 w-4" />
                      </span>
                    }
                  />
                  <CardBody>
                    <p className="text-xs leading-relaxed text-[#475569]">{tile.desc}</p>
                  </CardBody>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>
    </RoleRouteGuard>
  );
}
