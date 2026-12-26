'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  CreditCard,
  FileText,
  Users,
  Calendar,
  ShieldAlert,
  ShieldCheck,
  Lock,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Printer,
} from 'lucide-react';
import { PortalShell, PortalNavItem } from '@/components/PortalShell';
import { AhcsSmartCard } from '@/components/AhcsSmartCard';

const MEMBER_NAV: PortalNavItem[] = [
  { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
  { label: 'My Health Card', href: '/dashboard/card', icon: CreditCard },
  { label: 'Medical Records', href: '/dashboard/records', icon: FileText },
  { label: 'Family & Dependents', href: '/dashboard/family', icon: Users },
  { label: 'Appointments', href: '/dashboard/appointments', icon: Calendar },
  { label: 'Emergency Contacts', href: '/dashboard/emergency', icon: ShieldAlert },
  { label: 'Consent & Privacy', href: '/dashboard/privacy', icon: ShieldCheck },
  { label: 'Security', href: '/dashboard/security', icon: Lock },
];

export default function DashboardCardPage() {
  const [userData, setUserData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    try {
      const res = await fetch('/api/v1/auth/me');
      const data = await res.json();
      if (data.authenticated) {
        setUserData(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleReplace = async (reason: 'LOST' | 'DAMAGED_REPLACE') => {
    const label =
      reason === 'LOST'
        ? 'Block this card immediately and issue a new replacement reference?'
        : 'Request a replacement card reference?';
    if (!confirm(label)) return;
    setBusy(true);
    setActionMessage('');
    setErrorMessage('');
    try {
      const res = await fetch('/api/v1/cards/replace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok) setErrorMessage(data.error || 'Could not update card.');
      else {
        setActionMessage('Card status updated successfully.');
        await loadData();
      }
    } catch {
      setErrorMessage('Network error while updating card.');
    } finally {
      setBusy(false);
    }
  };

  const profile = userData?.profile;
  const activeCard = userData?.cards?.[0] || userData?.card;
  const clientId = userData?.clientId?.clientId || userData?.clientId || '';
  const hasIssuedCard = Boolean(clientId && activeCard?.status === 'ACTIVE');
  const qrUrl =
    hasIssuedCard && activeCard?.qrToken
      ? `https://ahcs.in/verify?token=${encodeURIComponent(activeCard.qrToken)}`
      : null;

  return (
    <PortalShell
      roleLabel="Member"
      portalTitle="My Smart Health Card"
      portalSubtitle="View, print, and control your CR80 private AHCS health ID card."
      bannerBadge={hasIssuedCard ? 'ACTIVE CARD' : 'NOT YET ISSUED'}
      bannerImage="/images/service-elderly-care.jpg"
      navItems={MEMBER_NAV}
    >
      {loading ? (
        <div className="h-64 rounded-2xl bg-white border border-[#DFE7F0] animate-pulse" />
      ) : !userData ? (
        <div className="max-w-md mx-auto bg-white p-8 rounded-2xl border border-[#DFE7F0] text-center space-y-4 shadow-subtle">
          <Lock className="w-10 h-10 text-[#00B38F] mx-auto" />
          <h2 className="text-lg font-extrabold text-[#0B2342]">Sign In Required</h2>
          <p className="text-xs text-[#64748B]">Sign in to view and manage your issued AHCS Health Card.</p>
          <Link
            href="/login"
            className="inline-block w-full py-2.5 bg-[#00B38F] hover:bg-[#009E7E] text-white rounded-xl text-xs font-bold"
          >
            Member Sign In
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {actionMessage && (
            <div className="p-3.5 rounded-xl bg-[#E6F7F2] border border-[#BEE9DC] text-xs text-[#0B2342] flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-[#00B38F]" />
              <span>{actionMessage}</span>
            </div>
          )}
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-[#DC2626]" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Dual CR80 Card Preview / Issued Card */}
          <div className="bg-white rounded-3xl border border-[#DFE7F0] p-6 sm:p-8 shadow-subtle space-y-6">
            <AhcsSmartCard
              memberName={profile?.fullName || 'Applicant (Pending)'}
              clientId={clientId || 'PENDING-APPROVAL'}
              status={hasIssuedCard ? 'ACTIVE' : 'DEMO'}
              photoUrl={null}
              qrValue={qrUrl}
              isDemo={!hasIssuedCard}
              mode="dual"
              printable={hasIssuedCard}
            />

            {!hasIssuedCard && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                Your permanent AHCS Client ID and functional QR card are issued only after officer verification approval. Complete or track your application from{' '}
                <Link href="/apply" className="font-bold underline">Apply Profile</Link>.
              </div>
            )}

            <div className="pt-4 border-t border-[#DFE7F0] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                disabled={!hasIssuedCard}
                className="px-5 py-2.5 rounded-xl bg-[#0B2342] hover:bg-[#14355E] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-2"
              >
                <Printer className="w-4 h-4 text-[#00D2A8]" />
                <span>Print CR80 Card</span>
              </button>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !hasIssuedCard}
                  onClick={() => handleReplace('DAMAGED_REPLACE')}
                  className="px-4 py-2 rounded-xl bg-[#F5F8FC] hover:bg-[#E6F7F2] disabled:opacity-40 text-[#0B2342] border border-[#DFE7F0] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#00B38F]" />
                  <span>Replace Card</span>
                </button>
                <button
                  type="button"
                  disabled={busy || !hasIssuedCard}
                  onClick={() => handleReplace('LOST')}
                  className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-[#DC2626] border border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Block Lost Card</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
