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
  Download,
  KeyRound,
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
  const [activationCode, setActivationCode] = useState('');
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

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activationCode.trim()) return;
    setBusy(true);
    setActionMessage('');
    setErrorMessage('');
    try {
      const res = await fetch('/api/v1/cards/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activationCode: activationCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) setErrorMessage(data.error || 'Could not activate card.');
      else {
        setActionMessage('Your AHCS Health Card is now ACTIVE and ready for QR verification & PDF download.');
        setActivationCode('');
        await loadData();
      }
    } catch {
      setErrorMessage('Network error while activating card.');
    } finally {
      setBusy(false);
    }
  };

  const handleReplace = async (reason: 'LOST' | 'DAMAGED') => {
    const label =
      reason === 'LOST'
        ? 'Revoke this card and issue a new replacement card reference?'
        : 'Issue a replacement card reference for this damaged card?';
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
      if (!res.ok) setErrorMessage(data.error || 'Could not replace card.');
      else {
        setActionMessage(
          data.activationCode
            ? `Replacement card ${data.card?.cardNumber || ''} issued (PENDING_ACTIVATION). Old QR revoked. Test activation code: ${data.activationCode}`
            : `Replacement card ${data.card?.cardNumber || ''} issued. Previous card and QR tokens revoked.`
        );
        await loadData();
      }
    } catch {
      setErrorMessage('Network error while replacing card.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!confirm('Permanently revoke this card and invalidate its QR verification token?')) return;
    setBusy(true);
    setActionMessage('');
    setErrorMessage('');
    try {
      const res = await fetch('/api/v1/cards/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'USER_REPORTED_LOST' }),
      });
      const data = await res.json();
      if (!res.ok) setErrorMessage(data.error || 'Could not revoke card.');
      else {
        setActionMessage('Card and QR verification token revoked. Public verification now reports REVOKED.');
        await loadData();
      }
    } catch {
      setErrorMessage('Network error while revoking card.');
    } finally {
      setBusy(false);
    }
  };

  const profile = userData?.profile;
  const activeCard = userData?.cards?.[0] || userData?.card;
  const clientId = userData?.clientId?.clientId || (typeof userData?.clientId === 'string' ? userData.clientId : '');
  const rawQrToken = userData?.qrToken?.token || activeCard?.qrToken || null;
  const isPendingActivation = Boolean(clientId && activeCard?.status === 'PENDING_ACTIVATION');
  const isRevoked = Boolean(activeCard?.status === 'REVOKED' || activeCard?.status === 'REPLACED');
  const hasIssuedActiveCard = Boolean(clientId && activeCard?.status === 'ACTIVE');

  const qrUrl =
    hasIssuedActiveCard && rawQrToken
      ? `${typeof window !== 'undefined' ? window.location.origin : 'https://ahcs.in'}/verify?token=${encodeURIComponent(rawQrToken)}`
      : null;

  const cardDisplayStatus = hasIssuedActiveCard
    ? 'ACTIVE'
    : isRevoked
      ? 'REVOKED'
      : isPendingActivation
        ? 'PENDING'
        : 'DEMO';

  return (
    <PortalShell
      roleLabel="Member"
      portalTitle="My Smart Health Card"
      portalSubtitle="View, activate, download CR80 PDF, and manage your private AHCS health ID card."
      bannerBadge={hasIssuedActiveCard ? 'ACTIVE CARD' : isPendingActivation ? 'PENDING ACTIVATION' : isRevoked ? 'REVOKED' : 'NOT YET ISSUED'}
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
              <CheckCircle2 className="w-4 h-4 text-[#00B38F] shrink-0" />
              <span>{actionMessage}</span>
            </div>
          )}
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {isPendingActivation && (
            <form
              onSubmit={handleActivate}
              className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <KeyRound className="w-4 h-4" />
                  <span>Activate Your Issued Card</span>
                </div>
                <p className="text-xs text-amber-950/90">
                  Your permanent Client ID <strong className="font-mono">{clientId}</strong> is approved. Enter your 6-digit activation code to activate QR verification and PDF export.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="text"
                  maxLength={6}
                  value={activationCode}
                  onChange={(e) => setActivationCode(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="6-digit code"
                  className="w-32 px-3 py-2 rounded-xl border border-amber-300 bg-white text-xs font-mono font-bold text-[#0B2342] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
                />
                <button
                  type="submit"
                  disabled={busy || activationCode.length !== 6}
                  className="px-4 py-2 rounded-xl bg-[#0B2342] hover:bg-[#14355E] disabled:opacity-40 text-white text-xs font-bold"
                >
                  Activate
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-3xl border border-[#DFE7F0] p-6 sm:p-8 shadow-subtle space-y-6">
            <AhcsSmartCard
              memberName={profile?.fullName || 'Applicant (Pending)'}
              clientId={clientId || 'PENDING-APPROVAL'}
              status={cardDisplayStatus}
              photoUrl={null}
              qrValue={qrUrl}
              isDemo={!hasIssuedActiveCard}
              mode="dual"
              printable={hasIssuedActiveCard}
            />

            {!clientId && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                Your permanent AHCS Client ID and functional QR card are issued only after officer verification approval. Complete or track your application from{' '}
                <Link href="/apply" className="font-bold underline">Apply Profile</Link>.
              </div>
            )}

            <div className="pt-4 border-t border-[#DFE7F0] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {hasIssuedActiveCard ? (
                  <a
                    href="/api/v1/cards/pdf"
                    className="px-5 py-2.5 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download CR80 PDF</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-400 text-xs font-bold inline-flex items-center gap-2 cursor-not-allowed"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download CR80 PDF</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={!hasIssuedActiveCard}
                  className="px-4 py-2.5 rounded-xl bg-[#0B2342] hover:bg-[#14355E] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-2"
                >
                  <Printer className="w-4 h-4 text-[#00D2A8]" />
                  <span>Print</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !hasIssuedActiveCard}
                  onClick={() => handleReplace('DAMAGED')}
                  className="px-4 py-2 rounded-xl bg-[#F5F8FC] hover:bg-[#E6F7F2] disabled:opacity-40 text-[#0B2342] border border-[#DFE7F0] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#00B38F]" />
                  <span>Replace Card</span>
                </button>
                <button
                  type="button"
                  disabled={busy || !hasIssuedActiveCard}
                  onClick={handleRevoke}
                  className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-[#DC2626] border border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Revoke Card</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
