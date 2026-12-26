'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldCheck, Lock, FileText, CheckCircle2, ChevronRight } from 'lucide-react';

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-slate-50 py-12">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        
        {/* Header */}
        <div className="border-b border-slate-200 pb-6">
          <span className="text-xs font-bold uppercase tracking-widest text-blue-700 bg-blue-50 px-3 py-1 rounded-full border border-blue-200">
            Legal & Data Protection
          </span>
          <h1 className="text-3xl sm:text-4xl font-black text-slate-900 mt-3">
            AHCS Privacy Policy
          </h1>
          <p className="text-xs text-slate-500 mt-2">
            Last Updated: September 2026 • Compliant with Digital Personal Data Protection (DPDP) Act 2023 & Information Technology Act 2000
          </p>
        </div>

        {/* Content Body */}
        <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-12 shadow-xs space-y-8 text-sm text-slate-700 leading-relaxed">
          
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-700" />
              1. Our Core Privacy Commitment
            </h2>
            <p>
              AHCS (Advanced Health Care System, &quot;we&quot;, &quot;us&quot;, or &quot;our&quot;) provides sovereign digital health identities and patient-directed clinical access. We believe that your health records belong solely to you. We do not sell, rent, commercialize, or monetize your health data under any circumstances.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Lock className="w-5 h-5 text-blue-700" />
              2. Data We Collect & Process
            </h2>
            <ul className="list-disc list-inside space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li><strong>Authentication Data:</strong> Mobile phone number and email address verified via cryptographic one-time passwords.</li>
              <li><strong>Demographics & Vitals:</strong> Full legal name, date of birth, gender, user-declared blood group, and emergency contact details.</li>
              <li><strong>Verification Proofs:</strong> Cryptographic SHA-256 hashes of government identity documents (Aadhaar, PAN, Voter ID, Passport) stored in private encrypted vaults.</li>
              <li><strong>Audit Telemetry:</strong> Immutable audit records of logins, document updates, QR scans, and consent grants including timestamps and masked IP addresses.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">
              3. Patient-Directed Consent Barrier
            </h2>
            <p>
              No healthcare provider, clinic, hospital, doctor, or corporate sponsor can access your clinical prescriptions, lab diagnostics, or doctor notes without your explicit, time-bounded consent. You maintain the right to revoke consent at any moment with instant effect.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-[#0B2342]">
              4. Privacy-Minimizing Verification &amp; Emergency Access
            </h2>
            <p>
              Public verification returns card status only (zero personal names, contact numbers, or medical data). By default, no public health data is disclosed via QR scan. Emergency access to restricted health information requires an authenticated, verified healthcare responder, documented emergency reason, short time-limited scope, and audit logging.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-[#0B2342]">
              5. Security Safeguards &amp; Compliance Review
            </h2>
            <p>
              AHCS is designed to use encrypted HTTPS transport, role-based server authorization, private document storage, and minimal audit logging. Formal third-party security audits, penetration testing, and independent DPDP Act compliance review are required before ingesting live patient records in production.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">
              6. Your Rights Under DPDP Act 2023
            </h2>
            <p>
              As a Data Principal under Indian law, you have the right to access your health data, request correction of inaccurate records, nominate emergency representatives, and request account deletion or data portability through our Data Protection Officer at <strong>privacy@ahcs.in</strong>.
            </p>
          </section>

        </div>

      </div>
    </div>
  );
}
