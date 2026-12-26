'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ShieldCheck,
  Lock,
  Info,
} from 'lucide-react';

interface VerifyResult {
  valid: boolean;
  status: string;
  cardType?: string;
  issuedAt?: string | null;
  disclaimer?: string;
  message?: string;
}

export default function VerifyCardPage() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState('');

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError('Please enter an AHCS Client ID or Card Verification Reference.');
      return;
    }

    setLoading(true);
    setError('');
    setResult(null);

    try {
      const res = await fetch('/api/v1/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed }),
      });
      const data = await res.json();

      if (res.status === 400) {
        setResult({
          valid: false,
          status: data.status || 'INVALID_FORMAT',
          message: data.message || 'Invalid identifier format.',
        });
      } else if (res.status === 404) {
        setResult({
          valid: false,
          status: 'NOT_FOUND',
          message: data.message || 'No registered AHCS credential matches the provided identifier.',
        });
      } else if (res.status === 429) {
        setError(data.message || 'Too many verification attempts. Please wait a minute.');
      } else if (res.status === 503 || !res.ok) {
        setResult({
          valid: false,
          status: 'TEMPORARILY_UNAVAILABLE',
          message: data.message || 'Verification service is temporarily unavailable. Please try again shortly.',
        });
      } else {
        setResult(data);
      }
    } catch {
      setError('Network error while checking card verification status. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[#F5F8FC] min-h-screen">
      <section className="relative bg-hero-wave border-b border-[#DFE7F0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-3">
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
                VERIFY CARD
              </div>
              <h1 className="text-3xl sm:text-5xl font-extrabold text-[#0B2342] tracking-tight leading-[1.08]">
                Verify an AHCS Health Card
              </h1>
              <p className="text-sm sm:text-base text-[#64748B] max-w-md leading-relaxed">
                Check if a Health Card is valid and active in the AHCS system. Status only — no patient names or medical details are ever shown publicly.
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="relative rounded-3xl overflow-hidden border border-white shadow-card aspect-[16/9]">
                <Image
                  src="/images/service-diagnostics.jpg"
                  alt="Staff verifying AHCS health card status at modern clinic"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 560px"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 -mt-8 relative z-10 space-y-6">
        <div className="bg-white rounded-3xl border border-[#DFE7F0] shadow-card p-6 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <form onSubmit={handleVerify} className="lg:col-span-7 space-y-3">
              <label htmlFor="verify-input" className="block text-sm font-bold text-[#0B2342]">
                Enter AHCS Card Reference or Client ID
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="verify-input"
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="e.g. opaque card reference token"
                    className="w-full pl-10 pr-4 py-3 text-sm bg-[#F5F8FC] border border-[#DFE7F0] rounded-xl text-[#0B2342] placeholder-[#94A3B8] font-mono focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-7 py-3 rounded-xl bg-[#0B2342] hover:bg-[#14355E] disabled:opacity-50 text-white text-sm font-bold transition-colors shrink-0"
                >
                  {loading ? 'Checking…' : 'Verify'}
                </button>
              </div>
              {error && (
                <p role="alert" className="text-xs font-medium text-[#DC2626]">{error}</p>
              )}
            </form>

            <div className="lg:col-span-5" aria-live="polite">
              {!result ? (
                <div className="rounded-2xl bg-[#F5F8FC] border border-[#DFE7F0] p-5 text-center space-y-1.5">
                  <div className="text-xs font-bold text-[#0B2342]">Awaiting verification lookup</div>
                  <p className="text-[11.5px] text-[#64748B]">
                    Public verification returns status only — zero personal or medical data is displayed.
                  </p>
                </div>
              ) : result.valid ? (
                <div className="rounded-2xl bg-[#E6F7F2] border border-[#BEE9DC] p-5 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-6 h-6 text-[#16865C] shrink-0" />
                    <div>
                      <div className="text-base font-extrabold text-[#0B2342]">Card Verified</div>
                      <p className="text-xs text-[#334E68]">This is a valid, active AHCS Health Card.</p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[#BEE9DC] flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-full bg-white text-[#00876C] font-bold border border-[#BEE9DC]">
                      Status: {result.status}
                    </span>
                    <span className="text-[11px] text-[#475569]">No patient details shown</span>
                  </div>
                </div>
              ) : result.status === 'INVALID_FORMAT' || result.status === 'NOT_FOUND' ? (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-5 flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-[#D99A24] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-bold text-amber-950">
                      {result.status === 'INVALID_FORMAT' ? 'Invalid Reference Format' : 'Card Not Found'}
                    </div>
                    <p className="text-xs text-amber-900 mt-0.5">{result.message}</p>
                  </div>
                </div>
              ) : result.status === 'TEMPORARILY_UNAVAILABLE' ? (
                <div className="rounded-2xl bg-slate-100 border border-slate-300 p-5 flex items-start gap-2.5">
                  <Info className="w-5 h-5 text-slate-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-bold text-[#0B2342]">Temporarily Unavailable</div>
                    <p className="text-xs text-[#475569] mt-0.5">{result.message}</p>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-rose-50 border border-rose-200 p-5 flex items-start gap-2.5">
                  <XCircle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-bold text-rose-950">Status: {result.status}</div>
                    <p className="text-xs text-rose-900 mt-0.5">This credential is not currently active.</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-[#DFE7F0] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs font-semibold text-[#0B2342]">
            <div className="flex items-center justify-center sm:justify-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#00B38F]" />
              <span>Quick &amp; simple</span>
            </div>
            <div className="flex items-center justify-center gap-2">
              <Lock className="w-4 h-4 text-[#00B38F]" />
              <span>Privacy protected</span>
            </div>
            <div className="flex items-center justify-center sm:justify-end gap-2">
              <Info className="w-4 h-4 text-[#00B38F]" />
              <span>No patient details shown</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
