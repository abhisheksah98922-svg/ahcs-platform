import Link from 'next/link';
import { ArrowLeft, Search, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';

export default function NotFound() {
  return (
    <div className="min-h-[75vh] bg-[#F5F8FC] flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full bg-white rounded-3xl border border-[#DFE7F0] p-8 sm:p-10 text-center shadow-card space-y-6">
        <div className="flex justify-center">
          <BrandLogo variant="light" />
        </div>

        <div className="w-14 h-14 rounded-2xl bg-[#E6F7F2] border border-[#BEE9DC] text-[#00B38F] flex items-center justify-center mx-auto">
          <Search className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#00876C]">
            Error 404
          </div>
          <h1 className="text-2xl font-extrabold text-[#0B2342] tracking-tight">
            Page Not Found
          </h1>
          <p className="text-sm text-[#64748B] leading-relaxed">
            The page you requested does not exist or may have moved. Please check the address or use the links below to return to AHCS.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B2342] hover:bg-[#14355E] text-white text-xs font-bold transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <Link
            href="/verify"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#E6F7F2] hover:bg-[#d5f0e8] text-[#0B2342] border border-[#BEE9DC] text-xs font-bold transition-colors"
          >
            <ShieldCheck className="w-4 h-4 text-[#00B38F]" />
            <span>Verify Card</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
