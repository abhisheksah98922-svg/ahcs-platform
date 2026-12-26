import Link from 'next/link';
import { ArrowRight, CreditCard, Info, Lock, ShieldCheck } from 'lucide-react';

export const metadata = {
  title: 'Enrollment Availability — AHCS',
  description:
    'Private AHCS Health ID enrollment status. Full identity document collection is paused until live private storage, malware scanning, and verification integrations are complete.',
};

export default function EnrollmentComingSoonPage() {
  return (
    <div className="min-h-[75vh] bg-[#F5F8FC] py-12 sm:py-16 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto bg-white rounded-3xl border border-[#DFE7F0] shadow-card p-7 sm:p-10 space-y-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E6F7F2] text-[#00876C] text-[11px] font-bold uppercase tracking-wider border border-[#BEE9DC]">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Enrollment Availability Notice</span>
        </div>

        <div className="space-y-2.5">
          <h1 className="text-2xl sm:text-4xl font-extrabold text-[#0B2342] tracking-tight">
            Private Health ID Enrollment Is Opening Soon
          </h1>
          <p className="text-sm text-[#64748B] leading-relaxed">
            New identity document and portrait submissions are intentionally paused on the live website while AHCS completes live private encrypted storage, malware scanning, SMS OTP delivery, and legal retention review.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-3">
          <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Do not submit identity documents on this page yet.</p>
            <p>
              AHCS does not collect full Aadhaar numbers, unmasked Aadhaar copies, or biometric fingerprints/iris scans here. When enrollment opens, voluntary non-Aadhaar proofs (Passport, Driving Licence, Voter ID, or other permitted government proof) will be supported.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DFE7F0] text-xs text-[#334E68] flex items-start gap-3">
          <Lock className="w-4 h-4 text-[#00B38F] shrink-0 mt-0.5" />
          <p>
            AHCS is an independent private platform. It is not a government portal, ABHA/Aadhaar replacement, or insurance scheme. Existing account holders can still sign in to view account status or verify a card reference.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/health-card"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B2342] hover:bg-[#14355E] text-white text-xs font-bold transition-colors"
          >
            <CreditCard className="w-4 h-4 text-[#00D2A8]" />
            <span>View Sample Health Card (DEMO)</span>
          </Link>
          <Link
            href="/verify"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E6F7F2] hover:bg-[#d5f0e8] text-[#0B2342] border border-[#BEE9DC] text-xs font-bold transition-colors"
          >
            <span>Verify Card Status</span>
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-[#F5F8FC] text-[#0B2342] border border-[#DFE7F0] text-xs font-bold transition-colors"
          >
            <span>Member Sign In</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
