'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log minimal diagnostic metadata without sensitive user/health payloads
    console.error('[AHCS_APP_ERROR]', error?.digest || error?.message || 'Unexpected error');
  }, [error]);

  return (
    <div className="min-h-[75vh] bg-[#F5F8FC] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full bg-white rounded-3xl border border-[#DFE7F0] p-8 sm:p-10 text-center shadow-card space-y-6">
        <div className="flex justify-center">
          <BrandLogo variant="light" />
        </div>

        <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-[#DC2626] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#DC2626]">
            Something went wrong
          </div>
          <h1 className="text-2xl font-extrabold text-[#0B2342] tracking-tight">
            Unable to Load This View
          </h1>
          <p className="text-sm text-[#64748B] leading-relaxed">
            An unexpected error occurred. Please retry, or return to the AHCS homepage.
          </p>
          {error?.digest && (
            <p className="text-[11px] font-mono text-[#64748B] pt-1">
              Ref: {error.digest}
            </p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs font-bold transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Try Again</span>
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#F5F8FC] hover:bg-[#E6F7F2] text-[#0B2342] border border-[#DFE7F0] text-xs font-bold transition-colors"
          >
            <Home className="w-4 h-4" />
            <span>Go Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
