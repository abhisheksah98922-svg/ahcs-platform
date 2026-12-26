import React from 'react';
import Link from 'next/link';
import {
  Phone,
  UserRound,
  FileText,
  Upload,
  Search,
  UserCheck,
  ShieldCheck,
  CreditCard,
  QrCode,
  ArrowRight,
} from 'lucide-react';
import { Reveal } from '@/components/Reveal';

export const metadata = {
  title: 'How It Works — AHCS Enrollment & Verification',
  description: 'Step-by-step overview of how AHCS verifies applications, issues private Client IDs, and manages consent-based access.',
};

const WORKFLOW = [
  { n: 1, title: 'Verify contact', desc: 'Confirm your mobile number or email with a real one-time verification code.', icon: Phone },
  { n: 2, title: 'Accept privacy & consent', desc: 'Review the privacy notice and accept explicit terms before entering profile details.', icon: ShieldCheck },
  { n: 3, title: 'Create personal profile', desc: 'Provide basic details and optional emergency contact information.', icon: UserRound },
  { n: 4, title: 'Upload evidence', desc: 'Attach supporting identity proof securely for authorized verification.', icon: Upload },
  { n: 5, title: 'Duplicate check', desc: 'Automated privacy-preserving check prevents duplicate Client ID issuance.', icon: Search },
  { n: 6, title: 'Officer review', desc: 'A verification officer reviews the application and may request corrections if needed.', icon: UserCheck },
  { n: 7, title: 'Client ID issued', desc: 'Only after approval is your unique private AHCS Client ID generated.', icon: FileText },
  { n: 8, title: 'Digital card activation', desc: 'Your CR80 digital Health Card becomes available inside your member portal.', icon: CreditCard },
  { n: 9, title: 'Opaque QR verification', desc: 'Your QR encodes only an opaque revocable reference — zero medical history.', icon: QrCode },
];

export default function HowItWorksPage() {
  return (
    <div className="bg-[#F5F8FC] min-h-screen">
      <section className="bg-hero-wave border-b border-[#DFE7F0] py-14 sm:py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-3">
          <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
            HOW IT WORKS
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-[#0B2342] tracking-tight">
            From signup to a verified private Health ID
          </h1>
          <p className="text-sm sm:text-base text-[#64748B] max-w-2xl mx-auto">
            Planned transparent, officer-reviewed process for verified identities and consent-controlled care coordination. Public enrollment is opening soon.
          </p>
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {WORKFLOW.map((step, idx) => {
            const Icon = step.icon;
            return (
              <Reveal key={step.n} delay={idx * 45}>
                <div className="bg-white rounded-2xl border border-[#DFE7F0] p-6 h-full shadow-subtle hover:border-[#00B38F]/50 transition-all space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="w-8 h-8 rounded-full bg-[#00B38F] text-white text-xs font-bold flex items-center justify-center">
                      {step.n}
                    </span>
                    <Icon className="w-5 h-5 text-[#00B38F]" />
                  </div>
                  <h2 className="text-base font-bold text-[#0B2342]">{step.title}</h2>
                  <p className="text-xs text-[#64748B] leading-relaxed">{step.desc}</p>
                </div>
              </Reveal>
            );
          })}
        </div>

        <div className="bg-white rounded-3xl border border-[#DFE7F0] p-8 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-subtle">
          <div className="space-y-1 text-center sm:text-left">
            <h2 className="text-xl font-extrabold text-[#0B2342]">Public enrollment is opening soon</h2>
            <p className="text-xs text-[#64748B]">Check current enrollment availability or preview the AHCS Health Card studio.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/apply" className="px-6 py-3 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs font-bold inline-flex items-center gap-1.5">
              <span>Enrollment Status</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link href="/health-card" className="px-5 py-3 rounded-xl bg-[#F5F8FC] text-[#0B2342] text-xs font-bold border border-[#DFE7F0]">
              Preview Card Studio
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
