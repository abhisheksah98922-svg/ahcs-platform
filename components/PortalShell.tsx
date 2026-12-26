'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import {
  Bell,
  ChevronDown,
  Menu,
  X,
  LogOut,
  LucideIcon,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export interface PortalNavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: string | number;
}

interface PortalShellProps {
  roleLabel: string;
  portalTitle: string;
  portalSubtitle?: string;
  bannerImage?: string;
  bannerBadge?: string;
  navItems: PortalNavItem[];
  onSignOut?: () => void;
  children: React.ReactNode;
}

export function PortalShell({
  roleLabel,
  portalTitle,
  portalSubtitle,
  bannerImage,
  bannerBadge,
  navItems,
  onSignOut,
  children,
}: PortalShellProps) {
  const pathname = usePathname() || '/';
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isActive = (href: string) => {
    if (pathname === href) return true;
    // avoid highlighting root portal path for sub-routes
    const isRoot = navItems[0]?.href === href;
    if (isRoot) return pathname === href;
    return pathname.startsWith(`${href}/`);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B2342] text-white">
      <div className="px-5 py-6 border-b border-white/10">
        <BrandLogo variant="dark" showTagline={false} href="/" />
        <div className="text-[10.5px] text-slate-300/85 mt-1 pl-[46px] leading-tight">
          Advanced Health Care System
        </div>
      </div>

      <nav aria-label="Portal navigation" className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                active
                  ? 'bg-[#00B38F] text-white shadow-sm font-semibold'
                  : 'text-slate-200/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                    active ? 'bg-white/25 text-white' : 'bg-[#00B38F]/20 text-[#36C5D8]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-1">
        <Link
          href="/"
          className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
        >
          <span>← Back to Public Site</span>
        </Link>
        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium text-rose-300 hover:bg-rose-500/15 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F5F8FC]">
      {/* Desktop Navy Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#0B2342]/60 backdrop-blur-xs" onClick={() => setSidebarOpen(false)} />
          <div className="relative w-64 max-w-[82vw] h-full z-10 shadow-2xl">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute top-4 right-3 p-1.5 rounded-lg bg-white/10 text-white"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean White Topbar */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#DFE7F0] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#0B2342] hover:bg-[#F5F8FC] border border-[#DFE7F0]"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-sm font-bold text-[#0B2342] truncate">{portalTitle}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              aria-label="Notifications"
              className="p-2 rounded-full hover:bg-[#F5F8FC] text-[#64748B] hover:text-[#0B2342] transition-colors"
            >
              <Bell className="w-4 h-4" />
            </button>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F5F8FC] border border-[#DFE7F0] text-xs font-semibold text-[#0B2342]">
              <span className="w-5 h-5 rounded-full bg-[#0B2342] text-white text-[10px] font-bold flex items-center justify-center">
                {roleLabel.charAt(0).toUpperCase()}
              </span>
              <span className="hidden sm:inline">{roleLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
            </div>
          </div>
        </header>

        {/* Mint Banner Header matching Board 06 */}
        <div className="px-4 sm:px-6 lg:px-8 pt-6">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#E6F7F2] via-[#F2FBF8] to-[#E8F4FA] border border-[#CEEADF] px-6 py-5 sm:py-6 flex items-center justify-between gap-6">
            <div className="relative z-10 max-w-xl">
              {bannerBadge && (
                <span className="inline-block px-2 py-0.5 rounded bg-white text-[#00876C] text-[10px] font-bold uppercase tracking-wider border border-[#BEE9DC] mb-2">
                  {bannerBadge}
                </span>
              )}
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B2342] tracking-tight">
                {portalTitle}
              </h1>
              {portalSubtitle && (
                <p className="text-xs sm:text-sm text-[#475569] mt-1">{portalSubtitle}</p>
              )}
            </div>
            {bannerImage && (
              <div className="hidden md:block relative w-56 lg:w-72 h-24 rounded-xl overflow-hidden shrink-0 border border-white/80 shadow-subtle">
                <Image
                  src={bannerImage}
                  alt={portalTitle}
                  fill
                  className="object-cover object-center"
                  sizes="288px"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#E6F7F2]/60 to-transparent" />
              </div>
            )}
          </div>
        </div>

        {/* Portal Content */}
        <div className="flex-1 px-4 sm:px-6 lg:px-8 py-6">{children}</div>
      </div>
    </div>
  );
}
