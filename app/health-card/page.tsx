'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  UserRound,
  Share2,
  Building2,
  Download,
  CreditCard,
  Printer,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import { AhcsSmartCard } from '@/components/AhcsSmartCard';
import { Reveal } from '@/components/Reveal';

export default function HealthCardPage() {
  const [heroFlipped, setHeroFlipped] = useState(false);

  return (
    <div className="bg-[#F5F8FC] min-h-screen">
      {/* 1. HERO — Board 03 Smart Health Card */}
      <section className="relative bg-hero-wave border-b border-[#DFE7F0] overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-5 space-y-5">
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
                SMART HEALTH CARD
              </div>
              <h1 className="text-3xl sm:text-5xl font-extrabold text-[#0B2342] tracking-tight leading-[1.08]">
                Your Private Health ID for Coordinated Care
              </h1>
              <p className="text-sm sm:text-base text-[#64748B] leading-relaxed">
                A single health card to identify you across participating care settings and help coordinate your care journey — without exposing medical history.
              </p>

              <ul className="space-y-3 text-sm font-medium text-[#0B2342] pt-1">
                <li className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0">
                    <UserRound className="w-4 h-4" />
                  </span>
                  <span>A unique private health ID</span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0">
                    <Share2 className="w-4 h-4" />
                  </span>
                  <span>Coordinate your care with consent</span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </span>
                  <span>Use at participating healthcare facilities</span>
                </li>
              </ul>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <div className="inline-flex p-1 bg-white rounded-full border border-[#DFE7F0] shadow-subtle">
                  <button
                    type="button"
                    onClick={() => setHeroFlipped(false)}
                    className={`px-5 py-2 rounded-full text-xs font-bold transition-all ${
                      !heroFlipped ? 'bg-[#0B2342] text-white shadow-xs' : 'text-[#64748B] hover:text-[#0B2342]'
                    }`}
                  >
                    Front
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroFlipped(true)}
                    className={`px-5 py-2 rounded-full text-xs font-bold transition-all ${
                      heroFlipped ? 'bg-[#0B2342] text-white shadow-xs' : 'text-[#64748B] hover:text-[#0B2342]'
                    }`}
                  >
                    Back
                  </button>
                </div>

                <a
                  href="/downloads/ahcs_smart_card_cr80.pdf"
                  download="AHCS-Sample-Card-DEMO-CR80.pdf"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white hover:bg-[#E6F7F2] text-[#0B2342] border border-[#DFE7F0] text-xs font-bold shadow-subtle transition-colors"
                >
                  <Download className="w-4 h-4 text-[#00B38F]" />
                  <span>Sample card (DEMO) — PDF</span>
                </a>
              </div>
            </div>

            {/* Right Photo + Floating Dark-Edition 3D Flip Card */}
            <div className="lg:col-span-7 relative">
              <div className="hidden sm:block relative rounded-3xl overflow-hidden border border-white shadow-card aspect-[16/10]">
                <Image
                  src="/images/service-elderly-care.jpg"
                  alt="AHCS Smart Health Card care coordination"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 660px"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-tr from-[#0B2342]/35 via-transparent to-transparent" />
              </div>

              <div className="relative sm:absolute sm:bottom-6 sm:left-6 w-full max-w-[360px] mx-auto">
                <AhcsSmartCard
                  variant="dark"
                  memberName="Sample Member"
                  clientId="DEMO-0001"
                  status="DEMO"
                  photoUrl={null}
                  isDemo={true}
                  mode="flip"
                  flipped={heroFlipped}
                  onFlipChange={setHeroFlipped}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. CARD STUDIO — Printable CR80 Landscape Front & Back (Board 03/08) */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <Reveal>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
                CARD STUDIO
              </div>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-[#0B2342] tracking-tight mt-1">
                Print Your AHCS Health Card
              </h2>
              <p className="text-sm text-[#64748B] mt-1">
                CR80 landscape private health ID card preview. Issued cards use your verified photo and an opaque revocable QR token.
              </p>
            </div>
            <Link
              href="/dashboard/card"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs font-bold shrink-0 transition-colors"
            >
              <span>Open My Issued Card</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </Reveal>

        <div className="bg-white rounded-3xl border border-[#DFE7F0] p-6 sm:p-10 shadow-card space-y-8">
          <AhcsSmartCard
            variant="light"
            memberName="Sample Member"
            clientId="DEMO-0001"
            status="DEMO"
            validThru="Issued after officer approval"
            photoUrl={null}
            isDemo={true}
            mode="dual"
          />

          {/* Bottom Spec Pill + Download Button matching Board 03 */}
          <div className="pt-6 border-t border-[#DFE7F0] flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[#F5F8FC] border border-[#DFE7F0] text-xs font-semibold text-[#0B2342]">
              <CreditCard className="w-4 h-4 text-[#00B38F] shrink-0" />
              <span>CR80 (Standard ID Card)</span>
              <span className="text-slate-300">|</span>
              <span className="font-mono text-[#475569]">85.60 × 53.98 mm (Landscape)</span>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-[#E6F7F2] text-[#0B2342] border border-[#DFE7F0] text-xs font-bold transition-colors"
              >
                <Printer className="w-4 h-4 text-[#00B38F]" />
                <span>Print Preview</span>
              </button>
              <a
                href="/downloads/ahcs_smart_card_cr80.pdf"
                download="AHCS-Sample-Card-DEMO-CR80.pdf"
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0B2342] hover:bg-[#14355E] text-white text-xs font-bold shadow-sm transition-colors"
              >
                <Download className="w-4 h-4 text-[#00D2A8]" />
                <span>Sample card (DEMO) — PDF</span>
              </a>
            </div>
          </div>
        </div>

        {/* Truthful NFC & Privacy Note */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              title: 'Opaque Revocable QR',
              desc: 'Only an opaque HTTPS verification reference is encoded. Medical records are never placed inside QR codes.',
            },
            {
              title: 'NFC Hardware Notice',
              desc: 'NFC tap provisioning requires compatible NDEF cards and tested reader hardware. NFC is not claimed active without physical testing.',
            },
            {
              title: 'Private Credential Only',
              desc: 'Not a government ID, Aadhaar/ABHA substitute, or health insurance card. Verified IDs are issued only after officer review.',
            },
          ].map((item) => (
            <div key={item.title} className="bg-white rounded-2xl border border-[#DFE7F0] p-5 space-y-1.5 shadow-subtle">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B2342]">
                <ShieldCheck className="w-4 h-4 text-[#00B38F]" />
                <span>{item.title}</span>
              </div>
              <p className="text-xs text-[#64748B] leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
