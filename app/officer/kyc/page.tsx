'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Lock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';

type QueueItem = {
  userId: string;
  stage: string;
  assignedToMe: boolean;
  fullName: string | null;
  displayCardName: string | null;
  dateOfBirth: string | null;
  city: string | null;
  state: string | null;
  guardianRequired: boolean;
  selectedDocCategory: string | null;
  docPurposeNote: string | null;
  docNumberMasked: string | null;
  duplicateEscalated: boolean;
  photoCaptureSource: string | null;
  livenessVerified: boolean;
  consentIdentityVerif: boolean;
  consentPhoto: boolean;
  submittedAt: string | null;
  documentPreviewUrl: string | null;
  photoPreviewUrl: string | null;
};

export default function OfficerKycQueuePage() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [unauthorized, setUnauthorized] = useState(false);

  const loadQueue = async () => {
    setLoading(true);
    setError('');
    setUnauthorized(false);
    try {
      const res = await fetch('/api/v1/kyc/officer/queue');
      const data = await res.json();
      if (res.status === 401 || res.status === 403) {
        setUnauthorized(true);
        setError(data.error || 'Authorized reviewer role required.');
        return;
      }
      if (!res.ok) {
        setError(data.error || 'Failed to load KYC review queue.');
        return;
      }
      setItems(data.items || []);
      if (data.items?.length && !selectedId) {
        setSelectedId(data.items[0].userId);
      }
    } catch {
      setError('Network error loading KYC queue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = items.find((i) => i.userId === selectedId) || items[0] || null;

  const act = async (decision: 'CLAIM' | 'RESUBMISSION_REQUIRED' | 'REJECT' | 'APPROVE') => {
    if (!selected) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/v1/kyc/officer/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicantUserId: selected.userId,
          decision,
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Decision rejected.');
        return;
      }
      setMessage(
        decision === 'APPROVE'
          ? `Approved! Client ID ${data.clientId} & card ${data.cardNumber} issued (PENDING_ACTIVATION).`
          : `Updated stage to ${data.stage}.`
      );
      setReason('');
      await loadQueue();
    } catch {
      setError('Network error submitting decision.');
    } finally {
      setBusy(false);
    }
  };

  if (unauthorized) {
    return (
      <div className="min-h-[70vh] bg-[#F5F8FC] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-[#DFE7F0] rounded-3xl p-8 text-center space-y-4 shadow-card">
          <Lock className="w-10 h-10 text-[#00B38F] mx-auto" />
          <h1 className="text-xl font-extrabold text-[#0B2342]">Authorized Reviewer Sign-In Required</h1>
          <p className="text-xs text-[#64748B]">{error}</p>
          <Link
            href="/officer/login"
            className="inline-block w-full py-2.5 rounded-xl bg-[#0B2342] text-white text-xs font-bold"
          >
            Officer Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F8FC] py-8 px-4 sm:px-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E6F7F2] text-[#00876C] text-[11px] font-bold uppercase tracking-wider border border-[#BEE9DC]">
              <ShieldCheck className="w-3.5 h-3.5" /> Phase 2 KYC Human Review Queue
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B2342] mt-1">
              Enrollment Verification Console
            </h1>
          </div>
          <div className="flex gap-2">
            <Link href="/officer" className="px-4 py-2 rounded-xl bg-white border border-[#DFE7F0] text-xs font-bold text-[#0B2342]">
              Legacy Queue
            </Link>
            <button
              type="button"
              onClick={loadQueue}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B2342] text-white text-xs font-bold"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">{error}</div>}
        {message && <div className="p-3 rounded-xl bg-[#E6F7F2] border border-[#BEE9DC] text-xs text-[#0B2342] font-semibold">{message}</div>}

        {loading ? (
          <div className="h-48 rounded-2xl bg-white border border-[#DFE7F0] animate-pulse" />
        ) : items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#DFE7F0] p-10 text-center text-sm text-[#64748B]">
            No pending Phase 2 KYC applications awaiting review.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 space-y-2">
              {items.map((item) => (
                <button
                  key={item.userId}
                  type="button"
                  onClick={() => setSelectedId(item.userId)}
                  className={`w-full text-left p-4 rounded-2xl border transition-colors ${
                    selected?.userId === item.userId
                      ? 'bg-[#0B2342] text-white border-[#0B2342]'
                      : 'bg-white text-[#0B2342] border-[#DFE7F0] hover:border-[#00B38F]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm truncate">
                      {item.assignedToMe ? item.fullName : 'Unassigned Application'}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#00B38F]/20 text-[#00D2A8]">
                      {item.assignedToMe ? 'MINE' : 'OPEN'}
                    </span>
                  </div>
                  <div className="text-[11px] opacity-80 mt-1 font-mono">
                    {item.selectedDocCategory || 'DOC'} · {item.docNumberMasked || 'XXXX'}
                  </div>
                </button>
              ))}
            </div>

            {selected && (
              <div className="lg:col-span-8 bg-white rounded-3xl border border-[#DFE7F0] p-6 space-y-5 shadow-subtle">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-extrabold text-[#0B2342]">{selected.fullName}</h2>
                    <p className="text-xs text-[#64748B]">
                      DOB: {selected.dateOfBirth || '—'} · City: {selected.city || '—'}, {selected.state || '—'} · Masked ID:{' '}
                      <span className="font-mono font-bold text-[#0B2342]">{selected.docNumberMasked || 'XXXX'}</span>
                    </p>
                  </div>
                  {selected.duplicateEscalated && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                      <AlertTriangle className="w-3.5 h-3.5" /> Duplicate Flag — Human Review Required
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DFE7F0] space-y-2">
                    <div className="font-bold text-[#0B2342]">Portrait (Manual Check Only)</div>
                    <div className="text-[11px] text-[#64748B]">
                      Source: {selected.photoCaptureSource || 'UPLOAD'} · Certified liveness: <strong>Not Verified (Disabled)</strong>
                    </div>
                    {selected.photoPreviewUrl && (
                      <a
                        href={selected.photoPreviewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#00876C] font-bold underline"
                      >
                        <Eye className="w-3.5 h-3.5" /> Open Signed Evidence (120s TTL)
                      </a>
                    )}
                  </div>
                  <div className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DFE7F0] space-y-2">
                    <div className="font-bold text-[#0B2342]">Identity Proof ({selected.selectedDocCategory || '—'})</div>
                    <div className="text-[11px] text-[#64748B]">
                      Masked: {selected.docNumberMasked || 'XXXX'} {selected.docPurposeNote ? `· Purpose: ${selected.docPurposeNote}` : ''}
                    </div>
                    {selected.documentPreviewUrl && (
                      <a
                        href={selected.documentPreviewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#00876C] font-bold underline"
                      >
                        <Eye className="w-3.5 h-3.5" /> Open Signed Document (120s TTL)
                      </a>
                    )}
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Deliberate reviewer reason / note (required for Resubmission, Rejection, or Duplicate Override)..."
                  className="w-full rounded-xl border border-[#DFE7F0] p-3 text-xs focus:ring-2 focus:ring-[#00B38F] focus:outline-none"
                />

                <div className="flex flex-wrap gap-2">
                  {!selected.assignedToMe ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act('CLAIM')}
                      className="px-5 py-2.5 rounded-xl bg-[#0B2342] text-white text-xs font-bold disabled:opacity-40"
                    >
                      Claim Case for Review
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => act('RESUBMISSION_REQUIRED')}
                        className="px-4 py-2 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-950 disabled:opacity-40"
                      >
                        Request Resubmission
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => act('REJECT')}
                        className="px-4 py-2 rounded-xl bg-rose-50 border border-rose-300 text-xs font-bold text-[#DC2626] inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                      <button
                        type="button"
                        disabled={busy || selected.guardianRequired}
                        onClick={() => act('APPROVE')}
                        className="px-5 py-2 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Issue Health ID
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
