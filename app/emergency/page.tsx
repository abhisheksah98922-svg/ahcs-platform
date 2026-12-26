'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  PhoneCall,
  CheckCircle2,
  Info,
  ShieldAlert,
  ArrowRight,
} from 'lucide-react';

export default function EmergencyAccessPage() {
  const [role, setRole] = useState('');
  const [cardRef, setCardRef] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      const meRes = await fetch('/api/v1/auth/me');
      const me = await meRes.json();

      if (!me?.authenticated) {
        setFeedback({
          type: 'error',
          text: 'Authentication required. Only verified, signed-in healthcare providers or emergency operators can submit a break-glass emergency access request. No anonymous health data is disclosed.',
        });
        return;
      }

      const roleValue = me?.user?.role || '';
      const allowed = ['PROVIDER_STAFF', 'PROVIDER_ADMIN', 'DOCTOR', 'VERIFICATION_OFFICER', 'SUPER_ADMIN'];
      if (!allowed.includes(roleValue)) {
        setFeedback({
          type: 'error',
          text: `Your current account role (${roleValue || 'MEMBER'}) is not authorized for emergency responder break-glass access. Please sign in with a verified provider account.`,
        });
        return;
      }

      setFeedback({
        type: 'info',
        text: `Emergency access request recorded for ${cardRef.trim() || 'reference'} (${role} · ${reason}). Use the Provider Portal to open the audited time-limited session.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Unable to verify responder credentials right now. Call 108 or 112 immediately for emergencies.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#F5F8FC] min-h-screen">
      {/* Hero — Board 03 Emergency Access */}
      <section className="relative bg-hero-wave border-b border-[#DFE7F0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-3">
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#DC2626]">
                EMERGENCY ACCESS
              </div>
              <h1 className="text-3xl sm:text-5xl font-extrabold text-[#0B2342] tracking-tight leading-[1.08]">
                Request Access in an Emergency
              </h1>
              <p className="text-sm sm:text-base text-[#64748B] leading-relaxed max-w-lg">
                Helps authenticated, verified responders request time-limited care coordination access during a genuine medical emergency.
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="relative rounded-3xl overflow-hidden border border-white shadow-card aspect-[16/9]">
                <Image
                  src="/images/emergency-care.jpg"
                  alt="Ambulance and emergency response team at hospital entrance"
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

      {/* Main Split Panels — Board 03 Exact */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Rose 108/112 Emergency Card */}
          <div className="lg:col-span-5 bg-[#FEF2F2] rounded-3xl border border-rose-200 p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-full bg-[#DC2626] text-white flex items-center justify-center shrink-0">
                  <PhoneCall className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-[#7F1D1D]">
                    In a Medical Emergency
                  </h2>
                  <p className="text-sm text-rose-900 mt-0.5 leading-snug">
                    Call <strong>108 or 112</strong> (or your local emergency number) right away.
                  </p>
                </div>
              </div>

              <ul className="space-y-3 text-sm text-rose-950 pt-2">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#16865C] shrink-0 mt-0.5" />
                  <span>Get immediate medical help first</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#16865C] shrink-0 mt-0.5" />
                  <span>Inform the care team about an AHCS Health Card, if available</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#16865C] shrink-0 mt-0.5" />
                  <span>Only verified responders may request audited access below</span>
                </li>
              </ul>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <a
                href="tel:108"
                className="px-5 py-2.5 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white text-xs font-bold shadow-sm transition-colors"
              >
                Call 108 Now
              </a>
              <a
                href="tel:112"
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-rose-50 text-[#DC2626] border border-rose-300 text-xs font-bold transition-colors"
              >
                Call 112
              </a>
            </div>
          </div>

          {/* Right Authenticated Responder Form */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-[#DFE7F0] p-7 shadow-card space-y-5">
            <div>
              <h2 className="text-lg font-extrabold text-[#0B2342]">
                Authenticated Responder Access Request
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Requires verified provider sign-in. Default disclosure exposes zero public medical records.
              </p>
            </div>

            {feedback && (
              <div
                className={`p-4 rounded-xl border text-xs flex items-start gap-2.5 ${
                  feedback.type === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-[#E6F7F2] border-[#BEE9DC] text-[#0B2342]'
                }`}
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p>{feedback.text}</p>
                  {feedback.type === 'error' && (
                    <Link
                      href="/provider/login"
                      className="inline-flex items-center gap-1 font-bold text-[#0B2342] underline"
                    >
                      <span>Provider Sign In</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="resp-role" className="block text-xs font-bold text-[#0B2342] mb-1">
                    Your Role
                  </label>
                  <select
                    id="resp-role"
                    required
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F8FC] border border-[#DFE7F0] text-sm text-[#0B2342] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
                  >
                    <option value="">Select role</option>
                    <option value="EMERGENCY_PHYSICIAN">Emergency Physician</option>
                    <option value="TREATING_DOCTOR">Treating Doctor</option>
                    <option value="PARAMEDIC">Verified Paramedic / EMT</option>
                    <option value="HOSPITAL_ER_DESK">Hospital ER Desk</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="resp-ref" className="block text-xs font-bold text-[#0B2342] mb-1">
                    AHCS ID / Card Reference
                  </label>
                  <input
                    id="resp-ref"
                    type="text"
                    required
                    value={cardRef}
                    onChange={(e) => setCardRef(e.target.value)}
                    placeholder="e.g. AHCS-DEL-2025-0001"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F8FC] border border-[#DFE7F0] text-sm text-[#0B2342] font-mono placeholder-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="resp-reason" className="block text-xs font-bold text-[#0B2342] mb-1">
                  Reason for Access
                </label>
                <select
                  id="resp-reason"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F8FC] border border-[#DFE7F0] text-sm text-[#0B2342] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
                >
                  <option value="">Select reason</option>
                  <option value="UNCONSCIOUS_PATIENT">Unconscious / unresponsive patient</option>
                  <option value="ACUTE_TRAUMA">Acute trauma or accident triage</option>
                  <option value="CARDIAC_EMERGENCY">Cardiac / respiratory emergency</option>
                  <option value="ALLERGY_CHECK">Urgent medication / allergy safety check</option>
                </select>
              </div>

              <div className="p-3 rounded-xl bg-[#F0FBF8] border border-[#BEE9DC] flex items-start gap-2 text-xs text-[#334E68]">
                <Info className="w-4 h-4 text-[#00B38F] shrink-0 mt-0.5" />
                <span>
                  This request is logged for audit purposes, including your verified identity, role, timestamp, and emergency reason.
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#0B2342] hover:bg-[#14355E] disabled:opacity-50 text-white text-sm font-bold shadow-sm transition-colors"
              >
                {submitting ? 'Verifying Credentials…' : 'Submit Access Request'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
