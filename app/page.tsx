'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  Users,
  Layers,
  ShieldCheck,
  Leaf,
  Truck,
  FlaskConical,
  Stethoscope,
  Home,
  Heart,
  Phone,
  UserRound,
  FileCheck2,
  CreditCard,
  Share2,
  FileText,
  CalendarCheck,
  ChevronDown,
  Activity,
} from 'lucide-react';
import { AhcsSmartCard } from '@/components/AhcsSmartCard';
import { Reveal } from '@/components/Reveal';

const SERVICES = [
  {
    title: 'Mobile Clinics',
    desc: 'Primary care closer to you',
    href: '/services/mobile-medical',
    image: '/images/service-mobile-clinic.jpg',
    icon: Truck,
  },
  {
    title: 'Diagnostics',
    desc: 'Quality tests and digital reports',
    href: '/services/diagnostics',
    image: '/images/service-diagnostics.jpg',
    icon: FlaskConical,
  },
  {
    title: 'Doctor Consultation',
    desc: 'In-person and coordinated care',
    href: '/services/specialists',
    image: '/images/doctor-consult.jpg',
    icon: Stethoscope,
  },
  {
    title: 'Home Care',
    desc: 'Care at home for greater comfort',
    href: '/services/home-care',
    image: '/images/service-home-care.jpg',
    icon: Home,
  },
  {
    title: 'Elderly Care',
    desc: 'Ongoing care and family support',
    href: '/services/senior-care',
    image: '/images/service-elderly-care.jpg',
    icon: Heart,
  },
  {
    title: 'Health Camps',
    desc: 'Screening and preventive care',
    href: '/services/health-camps',
    image: '/images/service-health-camp.jpg',
    icon: Users,
  },
];

const STEPS = [
  {
    num: 1,
    title: 'Verify contact',
    desc: 'Confirm your mobile number or email',
    icon: Phone,
  },
  {
    num: 2,
    title: 'Create profile',
    desc: 'Add your basic details to set up your identity',
    icon: UserRound,
  },
  {
    num: 3,
    title: 'Review & confirm',
    desc: 'Officer verifies your submitted information',
    icon: FileCheck2,
  },
  {
    num: 4,
    title: 'Get health card',
    desc: 'Receive your issued AHCS Health Card',
    icon: CreditCard,
  },
];

const FAQS = [
  {
    q: 'What is AHCS?',
    a: 'AHCS (Advanced Health Care System) is an independent private health identity and care coordination platform. It is not a government portal, not affiliated with ABHA/Aadhaar/Ayushman Bharat, and not a health insurance policy.',
  },
  {
    q: 'How do I get an AHCS Health Card?',
    a: 'Public online enrollment is opening soon while live SMS OTP, private encrypted storage, and security screening are finalized. Once open, you will verify your contact details, complete your profile, submit supporting identity proof, and receive a permanent AHCS Client ID and digital Health Card only after authorized officer review and approval.',
  },
  {
    q: 'Where can I use the AHCS Health Card?',
    a: 'You can use your card at participating AHCS healthcare facilities and clinics as our verified network expands. The QR code on your card holds only an opaque revocable reference — zero medical history is exposed publicly.',
  },
  {
    q: 'What are the benefits of membership?',
    a: 'AHCS membership brings together enhanced care coordination, priority support, preventive wellness tracking, and access to participating services. Plan pricing and terms are configurable and displayed transparently before enrollment.',
  },
];

export default function HomePage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="bg-white text-[#172B4D] overflow-x-hidden">
      {/* 1. HERO SECTION — Board 07 Exact Composition */}
      <section className="relative bg-hero-wave border-b border-[#DFE7F0]/70 overflow-hidden">
        {/* Soft curved ambient SVG wave bottom-right */}
        <svg
          className="absolute inset-x-0 bottom-0 w-full h-24 text-white pointer-events-none"
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
        >
          <path
            d="M0 95 C380 125, 920 30, 1440 85 L1440 120 L0 120 Z"
            fill="#E6F7F2"
            fillOpacity="0.6"
          />
        </svg>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 lg:pt-14 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-6 space-y-6 animate-fade-up">
              <h1 className="text-[38px] sm:text-[48px] lg:text-[54px] font-extrabold text-[#0B2342] tracking-[-0.03em] leading-[1.08]">
                Your health identity,
                <br />
                connected.
              </h1>

              <p className="text-[15.5px] sm:text-[17px] text-[#475569] leading-relaxed max-w-lg">
                A private health ID and care coordination platform that brings your health information, care and services together for a simpler, more connected healthcare journey.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/apply"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] text-white text-sm font-semibold shadow-card transition-all hover:-translate-y-0.5"
                >
                  <span>Enrollment Opening Soon</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <Link
                  href="/verify"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-[#F5F8FC] text-[#0B2342] text-sm font-semibold border border-[#0B2342]/25 hover:border-[#0B2342] transition-all"
                >
                  <span>Verify Card</span>
                </Link>
              </div>
              <p className="text-[12px] text-[#475569] font-medium">
                New public applications are paused while live verification infrastructure is completed. Existing members can sign in or verify an issued card status anytime.
              </p>

              {/* 4 Compact Value Icons Row matching Board 07 */}
              <div className="pt-4 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-x-6 gap-y-3 text-[12px] font-semibold text-[#0B2342]">
                <span className="inline-flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#00B38F] shrink-0" />
                  <span>One health identity</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#00B38F] shrink-0" />
                  <span>Coordinated care</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#00B38F] shrink-0" />
                  <span>Simple &amp; useful</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <Leaf className="w-4 h-4 text-[#00B38F] shrink-0" />
                  <span>Your data, your choice</span>
                </span>
              </div>
            </div>

            {/* Right Doctor + Floating Tilted CR80 Health Card */}
            <div className="lg:col-span-6 relative">
              <div className="relative rounded-3xl overflow-hidden shadow-elevated border border-white/80 bg-white aspect-[16/10] sm:aspect-[16/10]">
                <Image
                  src="/images/doctor-consult.jpg"
                  alt="Indian doctor consulting warmly with patients at a modern clinic"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 620px"
                  className="object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-tr from-[#0B2342]/18 via-transparent to-transparent" />
              </div>

              {/* Floating Realistic CR80 Health Card Overlay (DEMO) */}
              <div className="relative sm:absolute sm:-bottom-8 sm:-right-2 lg:-bottom-6 lg:-left-10 lg:right-auto mt-5 sm:mt-0 w-full max-w-[300px] sm:max-w-[295px] mx-auto sm:mx-0 animate-float-soft z-10">
                <AhcsSmartCard
                  memberName="Anita Sharma"
                  clientId="AHCS-0001-2345"
                  status="DEMO"
                  photoUrl={null}
                  isDemo={true}
                  mode="front"
                  compact={true}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. OUR SERVICES — 3×2 Photo + Icon Cards (Board 07) */}
      <section className="py-16 sm:py-20 bg-mint-wave border-b border-[#DFE7F0]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <Reveal>
            <div className="max-w-2xl mb-10">
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
                OUR SERVICES
              </div>
              <h2 className="text-[28px] sm:text-[36px] font-extrabold text-[#0B2342] tracking-tight mt-1.5 leading-tight">
                A connected health ecosystem for real needs
              </h2>
              <p className="text-sm sm:text-[15px] text-[#64748B] mt-2">
                Services designed to help make healthcare more accessible, coordinated and people-centric across India.
              </p>
            </div>
          </Reveal>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            {SERVICES.map((svc, idx) => {
              const Icon = svc.icon;
              return (
                <Reveal key={svc.title} delay={idx * 60}>
                  <Link
                    href={svc.href}
                    className="group flex h-full min-h-[156px] bg-white rounded-2xl border border-[#DFE7F0] overflow-hidden shadow-card hover:shadow-card-hover hover:border-[#00B38F]/50 transition-all duration-300"
                  >
                    {/* Left Photo */}
                    <div className="relative w-[54%] shrink-0 overflow-hidden bg-[#EEF4FA]">
                      <Image
                        src={svc.image}
                        alt={svc.title}
                        fill
                        sizes="(max-width: 768px) 50vw, 240px"
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>

                    {/* Right Icon & Copy */}
                    <div className="flex-1 p-4 flex flex-col justify-between min-w-0">
                      <div className="space-y-1.5">
                        <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center group-hover:bg-[#00B38F] group-hover:text-white transition-colors">
                          <Icon className="w-4 h-4" />
                        </div>
                        <h3 className="text-[14.5px] font-bold text-[#0B2342] leading-snug group-hover:text-[#00876C] transition-colors">
                          {svc.title}
                        </h3>
                        <p className="text-[11.5px] text-[#64748B] leading-snug">
                          {svc.desc}
                        </p>
                      </div>
                      <div className="flex justify-end pt-2">
                        <ArrowRight className="w-4 h-4 text-[#0B2342]/70 group-hover:text-[#00B38F] group-hover:translate-x-1 transition-all" />
                      </div>
                    </div>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. GET STARTED — 4-Step Connected Timeline (Board 07) */}
      <section className="py-16 bg-white border-b border-[#DFE7F0]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <Reveal className="lg:col-span-4 space-y-2">
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
                GET STARTED
              </div>
              <h2 className="text-[28px] sm:text-[32px] font-extrabold text-[#0B2342] tracking-tight leading-tight">
                How enrollment will work
              </h2>
              <p className="text-sm text-[#64748B]">
                Planned 4-step enrollment flow — public applications are opening soon pending live verification readiness.
              </p>
            </Reveal>

            <div className="lg:col-span-8 relative">
              {/* Connecting Horizontal Line (Desktop) */}
              <div
                className="hidden sm:block absolute top-4 left-8 right-8 h-[2px] bg-gradient-to-r from-[#00B38F] via-[#36C5D8] to-[#00B38F]/40"
                aria-hidden="true"
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 relative">
                {STEPS.map((step, idx) => {
                  const Icon = step.icon;
                  return (
                    <Reveal key={step.num} delay={idx * 80} className="space-y-3">
                      <div className="w-8 h-8 rounded-full bg-[#00B38F] text-white text-xs font-bold flex items-center justify-center shadow-sm ring-4 ring-white relative z-10">
                        {step.num}
                      </div>
                      <div className="space-y-1">
                        <Icon className="w-5 h-5 text-[#00B38F]" />
                        <h3 className="text-[14px] font-bold text-[#0B2342]">{step.title}</h3>
                        <p className="text-[12px] text-[#64748B] leading-snug">{step.desc}</p>
                      </div>
                    </Reveal>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. THE AHCS HEALTH CARD — Front & Back Dual CR80 Showcase (Board 07/08) */}
      <section className="py-16 sm:py-20 bg-mint-wave border-b border-[#DFE7F0]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <Reveal className="lg:col-span-4 space-y-4">
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
                THE AHCS HEALTH CARD
              </div>
              <h2 className="text-[28px] sm:text-[34px] font-extrabold text-[#0B2342] tracking-tight leading-tight">
                A smart health card for a connected care journey
              </h2>
              <p className="text-sm text-[#64748B] leading-relaxed">
                Your issued AHCS Health Card links your private health identity with an opaque, revocable verification QR — without exposing medical records.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/health-card"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B2342] hover:bg-[#14355E] text-white text-xs font-semibold transition-all"
                >
                  <span>Explore Card Studio</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href="/verify"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-[#E6F7F2] text-[#0B2342] text-xs font-semibold border border-[#DFE7F0] transition-all"
                >
                  <span>Verify Status</span>
                </Link>
              </div>
            </Reveal>

            <Reveal delay={100} className="lg:col-span-8">
              <AhcsSmartCard
                memberName="Anita Sharma"
                clientId="AHCS-0001-2345"
                status="DEMO"
                validThru="Issued after officer approval"
                photoUrl={null}
                isDemo={true}
                mode="dual"
              />
            </Reveal>
          </div>
        </div>
      </section>

      {/* 5. CARE COORDINATION & CONSENT (Board 07) */}
      <section className="py-16 sm:py-20 bg-white border-b border-[#DFE7F0]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <Reveal className="lg:col-span-5">
              <div className="relative rounded-3xl overflow-hidden shadow-card border border-[#DFE7F0] aspect-[16/10]">
                <Image
                  src="/images/doctor-consult.jpg"
                  alt="Doctor reviewing care coordination plan with Indian family"
                  fill
                  sizes="(max-width: 1024px) 100vw, 480px"
                  className="object-cover object-center"
                />
              </div>
            </Reveal>

            <Reveal delay={100} className="lg:col-span-7 space-y-5">
              <div>
                <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
                  CARE COORDINATION &amp; CONSENT
                </div>
                <h2 className="text-[28px] sm:text-[34px] font-extrabold text-[#0B2342] tracking-tight mt-1.5 leading-tight">
                  Connected care, with your consent
                </h2>
                <p className="text-sm sm:text-[15px] text-[#64748B] mt-2 leading-relaxed">
                  Bring your care information together, share it securely with your choice of registered providers, and get more coordinated, informed care.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DFE7F0] space-y-2">
                  <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center">
                    <Share2 className="w-4 h-4" />
                  </div>
                  <h3 className="text-[13.5px] font-bold text-[#0B2342]">Coordinate care</h3>
                  <p className="text-[12px] text-[#64748B] leading-snug">
                    Keep your care journey organized in one place.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DFE7F0] space-y-2">
                  <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <h3 className="text-[13.5px] font-bold text-[#0B2342]">Your consent</h3>
                  <p className="text-[12px] text-[#64748B] leading-snug">
                    You decide what to share and with whom.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DFE7F0] space-y-2">
                  <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center">
                    <FileText className="w-4 h-4" />
                  </div>
                  <h3 className="text-[13.5px] font-bold text-[#0B2342]">Stay informed</h3>
                  <p className="text-[12px] text-[#64748B] leading-snug">
                    View and revoke shared access anytime.
                  </p>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* 6. MEMBERSHIP STRIP (Board 07) */}
      <section className="py-14 bg-[#F5F8FC] border-b border-[#DFE7F0]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <Reveal>
            <div className="rounded-3xl bg-gradient-to-r from-[#E6F7F2] via-[#F2FBF8] to-[#E8F4FA] border border-[#CEEADF] p-7 sm:p-10 shadow-subtle">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-5 space-y-3">
                  <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
                    MEMBERSHIP
                  </div>
                  <h2 className="text-[24px] sm:text-[30px] font-extrabold text-[#0B2342] tracking-tight leading-tight">
                    More connected care with AHCS Membership
                  </h2>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    A simple membership that helps you get a smoother, more coordinated care experience. Not health insurance.
                  </p>
                  <div className="pt-2">
                    <Link
                      href="/membership"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs sm:text-sm font-semibold shadow-sm transition-all"
                    >
                      <span>Explore Membership</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>

                <div className="lg:col-span-7 lg:pl-8 lg:border-l border-[#CEEADF]">
                  <div className="text-xs font-bold text-[#0B2342] mb-4">Membership includes</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {[
                      { label: 'Enhanced care coordination', icon: Users },
                      { label: 'Priority support', icon: CalendarCheck },
                      { label: 'Wellness & preventive care', icon: Heart },
                      { label: 'Access to more services', icon: Layers },
                    ].map((feat) => {
                      const Icon = feat.icon;
                      return (
                        <div
                          key={feat.label}
                          className="bg-white/90 rounded-2xl p-4 border border-white text-center space-y-2 shadow-subtle"
                        >
                          <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center mx-auto">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="text-[11.5px] font-semibold text-[#0B2342] leading-snug">
                            {feat.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 7. FAQ SECTION (Board 07) */}
      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <Reveal className="lg:col-span-4 space-y-2">
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
                FREQUENTLY ASKED QUESTIONS
              </div>
              <h2 className="text-[28px] sm:text-[32px] font-extrabold text-[#0B2342] tracking-tight">
                Have a question?
              </h2>
              <p className="text-sm text-[#64748B]">
                Find quick answers to common questions about AHCS, the Health Card and membership.
              </p>
              <Link
                href="/support"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#00876C] hover:text-[#0B2342] pt-2"
              >
                <span>Visit Help &amp; Support</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </Reveal>

            <div className="lg:col-span-8 space-y-2.5">
              {FAQS.map((faq, idx) => {
                const open = openFaq === idx;
                return (
                  <div
                    key={faq.q}
                    className={`rounded-xl border transition-colors ${
                      open ? 'border-[#00B38F]/50 bg-[#F0FBF8]/50' : 'border-[#DFE7F0] bg-[#F5F8FC]/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      aria-expanded={open}
                      className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left text-sm font-semibold text-[#0B2342] hover:text-[#00876C] transition-colors"
                    >
                      <span>{faq.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#00B38F] shrink-0 transition-transform duration-200 ${
                          open ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {open && (
                      <div className="px-5 pb-4 text-[13px] text-[#475569] leading-relaxed border-t border-[#DFE7F0]/60 pt-3 bg-white rounded-b-xl">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Emergency 108/112 strip */}
          <div className="mt-12 p-4 rounded-2xl bg-[#FEF2F2] border border-rose-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-rose-900">
            <div className="flex items-center gap-2.5">
              <Activity className="w-4 h-4 text-[#DC2626] shrink-0" />
              <span>
                <strong>Medical Emergency?</strong> Call <strong>108 or 112</strong> immediately. AHCS supports care coordination and is not an ambulance dispatch service.
              </span>
            </div>
            <Link
              href="/emergency"
              className="px-4 py-1.5 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white font-semibold shrink-0 transition-colors"
            >
              Emergency Access
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
