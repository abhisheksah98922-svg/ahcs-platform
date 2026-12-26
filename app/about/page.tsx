import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Lock,
  Users,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { Reveal } from '@/components/Reveal';

export const metadata = {
  title: 'About AHCS — Private Health ID & Care Coordination',
  description:
    'Learn about AHCS mission, privacy-first design, and strict regulatory boundaries as an independent private healthcare identity platform.',
};

export default function AboutPage() {
  return (
    <div className="bg-[#F5F8FC] min-h-screen">
      {/* Hero */}
      <section className="bg-hero-wave border-b border-[#DFE7F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-4">
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
                ABOUT AHCS
              </div>
              <h1 className="text-3xl sm:text-5xl font-extrabold text-[#0B2342] tracking-tight leading-[1.08]">
                A clearer, more connected healthcare identity.
              </h1>
              <p className="text-sm sm:text-base text-[#475569] leading-relaxed max-w-xl">
                AHCS (Advanced Health Care System) is an independent private platform designed to help individuals and families keep essential health information organized and share it strictly with consent.
              </p>
            </div>
            <div className="lg:col-span-6">
              <div className="relative rounded-3xl overflow-hidden shadow-card border border-white aspect-[16/10]">
                <Image
                  src="/images/service-health-camp.jpg"
                  alt="Indian healthcare team speaking with families at a community camp"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 580px"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-12">
        {/* Demarcation */}
        <Reveal>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-3xl border border-[#BEE9DC] p-7 shadow-subtle space-y-4">
              <div className="flex items-center gap-2.5 text-[#00876C] font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>What AHCS Is</span>
              </div>
              <ul className="space-y-3 text-xs sm:text-sm text-[#334E68]">
                <li>• Private digital health identity issued only after officer approval.</li>
                <li>• Consent-based health record organization and sharing.</li>
                <li>• CR80 Smart Health Card with opaque, revocable verification QR.</li>
                <li>• Care coordination across participating verified facilities.</li>
              </ul>
            </div>

            <div className="bg-white rounded-3xl border border-rose-200 p-7 shadow-subtle space-y-4">
              <div className="flex items-center gap-2.5 text-[#DC2626] font-bold text-sm">
                <XCircle className="w-5 h-5" />
                <span>What AHCS Is Not</span>
              </div>
              <ul className="space-y-3 text-xs sm:text-sm text-[#334E68]">
                <li>• NOT a government portal or affiliated with Aadhaar / ABHA / PM-JAY.</li>
                <li>• NOT a health insurance company or claim reimbursement policy.</li>
                <li>• NOT a hospital, clinic, or substitute for licensed medical advice.</li>
                <li>• NOT an emergency ambulance dispatch service (call 108 / 112).</li>
              </ul>
            </div>
          </div>
        </Reveal>

        {/* Principles */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            { icon: Lock, title: 'Privacy First', desc: 'Medical records are never placed on cards, QR codes, or public verification lookups.' },
            { icon: ShieldCheck, title: 'Honest Claims', desc: 'Zero fabricated statistics, fake hospital partnerships, or unverified certifications.' },
            { icon: Users, title: 'Human Consent', desc: 'Adult medical records are never shared automatically with family or providers without consent.' },
          ].map((p) => {
            const Icon = p.icon;
            return (
              <div key={p.title} className="bg-white rounded-2xl border border-[#DFE7F0] p-6 space-y-2.5 shadow-subtle">
                <div className="w-10 h-10 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="text-base font-bold text-[#0B2342]">{p.title}</h2>
                <p className="text-xs text-[#64748B] leading-relaxed">{p.desc}</p>
              </div>
            );
          })}
        </div>

        {/* CTA */}
        <div className="bg-[#0B2342] text-white rounded-3xl p-8 sm:p-10 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="space-y-1 text-center sm:text-left">
            <h2 className="text-2xl font-extrabold">Ready to explore how AHCS works?</h2>
            <p className="text-xs sm:text-sm text-slate-300">Review the step-by-step verification and consent process.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/how-it-works" className="px-5 py-2.5 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs font-bold inline-flex items-center gap-1.5">
              <span>How it works</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link href="/contact" className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/20">
              Contact Us
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
