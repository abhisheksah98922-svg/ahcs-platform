'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  UserRound,
  Users,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Info,
} from 'lucide-react';

const PLANS = [
  {
    id: 'essential',
    name: 'Essential',
    desc: 'A simple plan to get started with AHCS.',
    icon: UserRound,
    highlight: false,
    features: [
      'Private AHCS Client ID (upon officer approval)',
      'Digital Smart Health Card & verification QR',
      'Basic self-reported health profile',
      'Consent-based provider sharing controls',
    ],
  },
  {
    id: 'plus',
    name: 'Plus',
    desc: 'A more comprehensive plan for individuals and families.',
    icon: Users,
    highlight: true,
    features: [
      'Everything in Essential',
      'Structured medical report vault',
      'Care coordination & appointment tracking',
      'Priority support requests',
      'Optional physical CR80 card request (when enabled)',
    ],
  },
  {
    id: 'family',
    name: 'Family',
    desc: 'Extended coordination for your loved ones.',
    icon: ShieldCheck,
    highlight: false,
    features: [
      'Everything in Plus',
      'Multiple linked family profiles with consent',
      'Guardian & caregiver access controls',
      'Separate privacy logs per family member',
    ],
  },
];

export default function MembershipPage() {
  const [billing, setBilling] = useState<'monthly' | 'annual'>('monthly');

  return (
    <div className="bg-[#F5F8FC] min-h-screen py-14 sm:py-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Heading — Board 02 Exact Membership Layout */}
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
            MEMBERSHIP PLANS
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-[#0B2342] tracking-tight leading-tight">
            Choose a plan that fits your needs
          </h1>
          <p className="text-sm sm:text-base text-[#64748B]">
            Simple, flexible membership for coordinated healthcare on AHCS.
          </p>

          {/* Monthly / Annual Toggle */}
          <div className="pt-3 flex justify-center">
            <div className="inline-flex p-1 bg-white rounded-full border border-[#DFE7F0] shadow-subtle">
              <button
                type="button"
                onClick={() => setBilling('monthly')}
                className={`px-6 py-2 rounded-full text-xs font-bold transition-all ${
                  billing === 'monthly'
                    ? 'bg-[#00B38F] text-white shadow-xs'
                    : 'text-[#64748B] hover:text-[#0B2342]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBilling('annual')}
                className={`px-6 py-2 rounded-full text-xs font-bold transition-all ${
                  billing === 'annual'
                    ? 'bg-[#00B38F] text-white shadow-xs'
                    : 'text-[#64748B] hover:text-[#0B2342]'
                }`}
              >
                Annual
              </button>
            </div>
          </div>
        </div>

        {/* 3 Clean Plan Cards — Honest "To be configured" Pricing matching Board 02 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {PLANS.map((plan) => {
            const Icon = plan.icon;
            return (
              <div
                key={plan.id}
                className={`bg-white rounded-2xl p-7 flex flex-col justify-between transition-all ${
                  plan.highlight
                    ? 'border-2 border-[#00B38F] shadow-card-hover'
                    : 'border border-[#DFE7F0] shadow-subtle hover:border-[#00B38F]/50'
                }`}
              >
                <div className="space-y-5">
                  <div className="text-center space-y-2.5">
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
                        plan.highlight
                          ? 'bg-[#E6F7F2] text-[#00B38F]'
                          : 'bg-[#F5F8FC] text-[#00B38F]'
                      }`}
                    >
                      <Icon className="w-6 h-6" />
                    </div>
                    <h2 className="text-2xl font-extrabold text-[#0B2342]">{plan.name}</h2>
                    <p className="text-xs text-[#64748B] leading-relaxed min-h-[32px]">
                      {plan.desc}
                    </p>
                  </div>

                  {/* Honest Price Banner (Board 02 Exact) */}
                  <div className="py-3 px-4 rounded-xl bg-[#F0FBF8] border border-[#BEE9DC] text-center">
                    <div className="text-sm font-bold text-[#0B2342]">To be configured</div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">
                      {billing === 'monthly' ? 'Monthly billing' : 'Annual billing'} · Final rates pending approval
                    </div>
                  </div>

                  <ul className="space-y-2.5 text-xs text-[#334E68]">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#00B38F] shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-6 mt-6 border-t border-[#DFE7F0]">
                  <Link
                    href={`/contact?inquiry=membership&plan=${plan.id}&billing=${billing}`}
                    className={`w-full py-2.5 px-4 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      plan.highlight
                        ? 'bg-[#00B38F] hover:bg-[#009E7E] text-white shadow-sm'
                        : 'bg-white hover:bg-[#E6F7F2] text-[#0B2342] border border-[#0B2342]/25'
                    }`}
                  >
                    <span>Request information</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>

        {/* Corporate Strip & Honest Payment Gateway Notice */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-[#DFE7F0] p-6 space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0B2342]">
              <Info className="w-4 h-4 text-[#00B38F]" />
              <span>Important Transparency Notice</span>
            </div>
            <p className="text-xs text-[#64748B] leading-relaxed">
              AHCS memberships are <strong>not health insurance</strong> and do not provide guaranteed free treatment, cashless hospital coverage, or claim reimbursement. Online payment checkout is disabled until live payment gateway credentials are configured.
            </p>
          </div>

          <div className="bg-gradient-to-r from-[#0B2342] to-[#14355E] text-white rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold">Corporate Healthcare</h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Aggregate employee enrollment with strict medical privacy.
              </p>
            </div>
            <Link
              href="/contact?inquiry=corporate"
              className="px-4 py-2.5 rounded-lg bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs font-semibold shrink-0"
            >
              Contact Us
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
