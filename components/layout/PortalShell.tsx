'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';
import { ArrowLeft, Menu, X } from 'lucide-react';
import { UniversalNotificationBell } from '@/components/notifications/UniversalNotificationBell';
import { useAppContext } from '@/components/providers/AppProviders';
import { cn } from '@/lib/utils';

export interface PortalNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export function PortalShell({
  portalTitle,
  portalBadge,
  navItems,
  children,
  signInHref = '/auth',
}: {
  portalTitle: string;
  portalBadge: string;
  navItems: PortalNavItem[];
  children: React.ReactNode;
  signInHref?: string;
}) {
  const pathname = usePathname();
  const { user, logout } = useAppContext();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] lg:grid lg:grid-cols-[250px_1fr]">
      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-[250px] border-r border-[var(--border-hairline)] bg-white transition-transform lg:static lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-[var(--border-hairline)] px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <Image
              src="/samik-icon.png"
              alt="Samik Shopping"
              width={28}
              height={28}
              className="h-7 w-7 object-contain"
            />
            <span className="text-sm font-bold text-[var(--ink-primary)]">{portalTitle}</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded p-1 lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-3">
          <div className="mb-4 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Workspace
            </p>
            <p className="text-xs font-semibold text-[var(--ink-primary)]">{portalBadge}</p>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={cn(
                    'flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors',
                    active
                      ? 'border-l-3 border-[#FFEA05] bg-[#E8F0FE] text-[#0049C9]'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)] hover:text-[#0049C9]',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-auto border-t border-[var(--border-hairline)] p-3">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-muted)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Storefront</span>
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--border-hairline)] bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-1.5 text-[var(--ink-primary)] hover:bg-[var(--surface-muted)] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Asia/Kathmandu · NPR
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {user && <UniversalNotificationBell centerHref="/notifications" />}
            {user ? (
              <>
                <span className="hidden font-medium text-[var(--ink-secondary)] sm:inline">
                  {user.email} ({user.role})
                </span>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="rounded border border-[var(--border-hairline)] px-2.5 py-1 font-semibold hover:bg-[var(--surface-muted)]"
                >
                  Logout
                </button>
              </>
            ) : (
              <Link
                href={signInHref}
                className="rounded bg-[#0049C9] px-3 py-1.5 font-semibold text-white hover:bg-[#00389E]"
              >
                Sign In
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
