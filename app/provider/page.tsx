'use client';

import React from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  Search,
  Calendar,
  FileText,
  ShieldAlert,
  CreditCard,
  ArrowRight,
  Stethoscope,
  ClipboardCheck,
  Settings,
} from 'lucide-react';
import { PortalShell, PortalNavItem } from '@/components/PortalShell';

const PROVIDER_NAV: PortalNavItem[] = [
  { label: 'Dashboard', href: '/provider', icon: LayoutDashboard },
  { label: 'Patient Lookup', href: '/provider/portal', icon: Search },
  { label: 'Access Requests', href: '/provider/members', icon: ClipboardCheck },
  { label: 'Appointments', href: '/provider/appointments', icon: Calendar },
  { label: 'Records', href: '/provider/records', icon: FileText },
  { label: 'Emergency', href: '/provider/emergency', icon: ShieldAlert },
  { label: 'Profile & Settings', href: '/provider/profile', icon: Settings },
];

export default function ProviderDashboardPage() {
  const providerModules = [
    {
      title: 'Patient Lookup (Consent Required)',
      desc: 'Search a patient by AHCS Health ID with their explicit consent to review permitted care information.',
      href: '/provider/portal',
      icon: Search,
      badge: 'Consent Gate',
    },
    {
      title: 'Scheduled Appointments',
      desc: 'Review outpatient visits booked by verified AHCS members at your healthcare establishment.',
      href: '/provider/appointments',
      icon: Calendar,
      badge: 'Schedule',
    },
    {
      title: 'Member Verification',
      desc: 'Validate client credentials and check active card status without exposing private records.',
      href: '/provider/members',
      icon: Stethoscope,
      badge: 'Verify',
    },
    {
      title: 'Emergency Break-Glass',
      desc: 'Initiate authenticated emergency lookup with mandatory documented reason and audit logging.',
      href: '/provider/emergency',
      icon: ShieldAlert,
      badge: 'Audited',
    },
    {
      title: 'Permitted Clinical Records',
      desc: 'Access patient documents granted strictly through active time-limited consent sessions.',
      href: '/provider/records',
      icon: FileText,
      badge: 'Encrypted',
    },
    {
      title: 'Network Terms & Profile',
      desc: 'Inspect facility registration details and participating network commitments.',
      href: '/provider/benefits',
      icon: CreditCard,
      badge: 'Facility',
    },
  ];

  return (
    <PortalShell
      roleLabel="Provider"
      portalTitle="Healthcare Provider Dashboard"
      portalSubtitle="Consent-based patient access and care coordination."
      bannerBadge="PROVIDER PORTAL"
      bannerImage="/images/doctor-consult.jpg"
      navItems={PROVIDER_NAV}
    >
      <div className="space-y-6">
        {/* Consent Rule Notice */}
        <div className="bg-[#E6F7F2] border border-[#BEE9DC] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#0B2342]">
          <span>
            <strong>Strict Consent Barrier:</strong> Access to patient records is granted only after explicit member consent or an authenticated emergency break-glass request.
          </span>
          <Link
            href="/provider/portal"
            className="px-4 py-2 rounded-lg bg-[#00B38F] hover:bg-[#009E7E] text-white font-bold shrink-0 text-center"
          >
            Launch Patient Lookup →
          </Link>
        </div>

        {/* Module Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {providerModules.map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.title}
                href={m.href}
                className="group bg-white rounded-2xl border border-[#DFE7F0] p-6 flex flex-col justify-between shadow-subtle hover:border-[#00B38F] hover:shadow-card transition-all"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-10 h-10 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center group-hover:bg-[#00B38F] group-hover:text-white transition-colors">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#F5F8FC] text-[#475569] border border-[#DFE7F0]">
                      {m.badge}
                    </span>
                  </div>
                  <h2 className="font-bold text-[#0B2342] text-base mb-1.5">{m.title}</h2>
                  <p className="text-xs text-[#64748B] leading-relaxed">{m.desc}</p>
                </div>

                <div className="pt-4 mt-4 border-t border-[#DFE7F0] flex items-center justify-between text-xs font-bold text-[#00876C]">
                  <span>Open module</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </PortalShell>
  );
}
