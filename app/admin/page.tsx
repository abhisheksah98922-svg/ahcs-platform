'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  Users,
  CreditCard,
  ShieldCheck,
  FileText,
  Settings,
  Building2,
  Lock,
  ChevronRight,
  Activity,
  Truck,
  Home,
  LifeBuoy,
} from 'lucide-react';
import { PortalShell, PortalNavItem } from '@/components/PortalShell';

const ADMIN_NAV: PortalNavItem[] = [
  { label: 'Dashboard', href: '/admin', icon: LayoutDashboard },
  { label: 'Users & Roles', href: '/admin/users', icon: Users },
  { label: 'Verification Queue', href: '/officer', icon: ShieldCheck },
  { label: 'Card Lifecycle', href: '/admin/plans', icon: CreditCard },
  { label: 'Providers', href: '/admin/providers', icon: Building2 },
  { label: 'Audit Log', href: '/admin/audit', icon: FileText },
  { label: 'Support Tickets', href: '/admin/support', icon: LifeBuoy },
  { label: 'Platform Settings', href: '/admin/emergency', icon: Settings },
];

export default function AdminOperationsPage() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<any>(null);
  const [recentMobile, setRecentMobile] = useState<any[]>([]);
  const [recentHomeCare, setRecentHomeCare] = useState<any[]>([]);
  const [recentTickets, setRecentTickets] = useState<any[]>([]);
  const [unauthorized, setUnauthorized] = useState(false);

  useEffect(() => {
    fetch('/api/v1/admin/stats')
      .then(async (res) => {
        if (res.status === 401 || res.status === 403) {
          setUnauthorized(true);
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (data && data.success) {
          setStats(data.stats);
          setRecentMobile(data.recentMobile || []);
          setRecentHomeCare(data.recentHomeCare || []);
          setRecentTickets(data.recentTickets || []);
        }
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, []);

  if (unauthorized) {
    return (
      <PortalShell
        roleLabel="Admin"
        portalTitle="Admin Dashboard"
        portalSubtitle="Operational overview and platform management."
        bannerBadge="RESTRICTED"
        bannerImage="/images/doctor-consult.jpg"
        navItems={ADMIN_NAV}
      >
        <div className="max-w-md mx-auto bg-white rounded-2xl border border-[#DFE7F0] p-8 text-center shadow-card space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-[#DC2626] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-extrabold text-[#0B2342]">
            Back-Office Authorization Required
          </h2>
          <p className="text-xs text-[#64748B] leading-relaxed">
            You must sign in with an authorized AHCS Administrative Officer account to view live operational telemetry.
          </p>
          <div className="space-y-2.5 pt-2">
            <Link
              href="/officer/login"
              className="block w-full py-2.5 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs font-bold transition-colors"
            >
              Go to Officer Login
            </Link>
            <Link
              href="/dashboard"
              className="block w-full py-2.5 rounded-xl bg-[#F5F8FC] hover:bg-[#E6F7F2] text-[#0B2342] text-xs font-semibold border border-[#DFE7F0] transition-colors"
            >
              Return to Member Dashboard
            </Link>
          </div>
        </div>
      </PortalShell>
    );
  }

  const kpis = [
    { label: 'Total Users', value: stats?.totalUsers ?? 0, icon: Users },
    { label: 'Verified Health IDs', value: stats?.verifiedClientIds ?? 0, icon: ShieldCheck },
    { label: 'Active Cards', value: stats?.activeCards ?? 0, icon: CreditCard },
    { label: 'Verified Providers', value: stats?.verifiedProviders ?? 0, icon: Building2 },
  ];

  const actionTiles = [
    { title: 'User / Role Management', desc: 'Manage accounts & RBAC', href: '/admin/users', icon: Users },
    { title: 'Card Lifecycle', desc: 'Plans, activation & revocations', href: '/admin/plans', icon: CreditCard },
    { title: 'Audit Log', desc: 'Tamper-evident event trail', href: '/admin/audit', icon: FileText },
    { title: 'Platform Settings', desc: 'Emergency & system controls', href: '/admin/emergency', icon: Settings },
  ];

  return (
    <PortalShell
      roleLabel="Admin"
      portalTitle="Admin Dashboard"
      portalSubtitle="Operational overview and platform management. Live counts from the database."
      bannerBadge="LIVE TELEMETRY"
      bannerImage="/images/doctor-consult.jpg"
      navItems={ADMIN_NAV}
    >
      <div className="space-y-6">
        {/* Operational Overview KPIs — Board 06 */}
        <div>
          <h2 className="text-sm font-bold text-[#0B2342] mb-3">Operational Overview</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {kpis.map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div
                  key={kpi.label}
                  className="bg-white rounded-2xl border border-[#DFE7F0] p-5 shadow-subtle space-y-2.5"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-[#0B2342]">
                    {loading ? '—' : kpi.value}
                  </div>
                  <div className="text-xs font-medium text-[#64748B]">{kpi.label}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 4 Action Cards — Board 06 Exact Structure */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {actionTiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <Link
                key={tile.title}
                href={tile.href}
                className="group bg-white rounded-2xl border border-[#DFE7F0] p-5 shadow-subtle hover:border-[#00B38F] hover:shadow-card transition-all flex items-center justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center group-hover:bg-[#00B38F] group-hover:text-white transition-colors">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="text-sm font-bold text-[#0B2342] leading-snug">{tile.title}</div>
                  <div className="text-[11px] text-[#64748B] truncate">{tile.desc}</div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#94A3B8] group-hover:text-[#00B38F] shrink-0" />
              </Link>
            );
          })}
        </div>

        {/* Live Queues Snapshot */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {[
            { title: 'Recent Mobile Medical', icon: Truck, items: recentMobile, empty: 'No mobile medical requests logged yet.' },
            { title: 'Recent Home Care', icon: Home, items: recentHomeCare, empty: 'No home care requests logged yet.' },
            { title: 'Recent Support Tickets', icon: LifeBuoy, items: recentTickets, empty: 'No open support tickets.' },
          ].map((panel) => {
            const Icon = panel.icon;
            return (
              <div key={panel.title} className="bg-white rounded-2xl border border-[#DFE7F0] p-5 shadow-subtle space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0B2342] flex items-center gap-2">
                    <Icon className="w-4 h-4 text-[#00B38F]" />
                    <span>{panel.title}</span>
                  </h3>
                  <Activity className="w-3.5 h-3.5 text-[#94A3B8]" />
                </div>
                {panel.items.length === 0 ? (
                  <p className="text-xs text-[#64748B] py-4 text-center bg-[#F5F8FC] rounded-xl border border-dashed border-[#DFE7F0]">
                    {panel.empty}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {panel.items.slice(0, 4).map((item: any, i: number) => (
                      <div key={item.id || i} className="p-2.5 rounded-xl bg-[#F5F8FC] border border-[#DFE7F0] text-xs flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#0B2342] truncate">{item.subject || item.patientName || item.organizationName || item.id}</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-[#00876C] border border-[#BEE9DC] shrink-0">
                          {item.status || 'OPEN'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </PortalShell>
  );
}
