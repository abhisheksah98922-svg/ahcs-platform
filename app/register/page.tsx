'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';

export default function RegisterPage() {
  const router = useRouter();
  const [channel, setChannel] = useState<'MOBILE' | 'EMAIL'>('MOBILE');
  const [contact, setContact] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [stagingCode, setStagingCode] = useState('');

  const handleSendCode = async () => {
    setError('');
    setNotice('');
    if (!contact.trim()) {
      setError(`Please enter your ${channel === 'EMAIL' ? 'email address' : 'mobile number'}.`);
      return;
    }
    setLoading(true);
    try {
      const payload =
        channel === 'EMAIL'
          ? { email: contact.trim().toLowerCase() }
          : {
              mobileNumber: contact.trim().startsWith('+')
                ? contact.trim()
                : `+91${contact.replace(/[^0-9]/g, '')}`,
            };
      const res = await fetch('/api/v1/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not dispatch verification code.');
      } else {
        setSent(true);
        setNotice(data.message || 'Verification code sent.');
        if (data.stagingTestMode && data.devCode) {
          setStagingCode(data.devCode);
          setCode(data.devCode);
        } else {
          setStagingCode('');
        }
      }
    } catch {
      setError('Network error while requesting verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sent) {
      await handleSendCode();
      return;
    }
    setError('');
    setLoading(true);
    try {
      const normalized =
        channel === 'EMAIL'
          ? contact.trim().toLowerCase()
          : contact.trim().startsWith('+')
            ? contact.trim()
            : `+91${contact.replace(/[^0-9]/g, '')}`;
      const res = await fetch('/api/v1/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobileNumber: channel === 'MOBILE' ? normalized : undefined,
          email: channel === 'EMAIL' ? normalized : undefined,
          code: code.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid or expired verification code.');
      } else {
        router.push('/apply');
      }
    } catch {
      setError('Network error while verifying code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-104px)] bg-hero-wave py-10 sm:py-14 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Top heading + 3-step horizontal bar (Board 04) */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0B2342] tracking-tight">
              Create Your AHCS Account
            </h1>
            <p className="text-sm text-[#64748B] mt-1">
              Get your private health ID and manage care coordination with ease.
            </p>
          </div>
          <div className="text-xs text-[#64748B]">
            Already have an account?{' '}
            <Link href="/login" className="font-bold text-[#00876C] hover:underline">
              Sign In
            </Link>
          </div>
        </div>

        {/* 3-Step Indicator */}
        <div className="max-w-xl grid grid-cols-3 gap-2 items-center relative">
          <div className="absolute top-3.5 left-8 right-8 h-[2px] bg-[#DFE7F0]" aria-hidden="true" />
          {[
            { n: 1, label: 'Verify Contact', active: true },
            { n: 2, label: 'Create Profile', active: false },
            { n: 3, label: 'Submit & Track', active: false },
          ].map((s) => (
            <div key={s.n} className="relative z-10 flex flex-col items-center gap-1.5">
              <div
                className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center ${
                  s.active ? 'bg-[#00B38F] text-white ring-4 ring-[#E6F7F2]' : 'bg-white border border-[#DFE7F0] text-[#64748B]'
                }`}
              >
                {s.n}
              </div>
              <span className={`text-[11px] font-semibold ${s.active ? 'text-[#00876C]' : 'text-[#64748B]'}`}>
                {s.label}
              </span>
            </div>
          ))}
        </div>

        {/* Card + Photo Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <form
            onSubmit={handleContinue}
            className="lg:col-span-7 bg-white rounded-3xl border border-[#DFE7F0] shadow-card p-7 sm:p-8 space-y-5"
          >
            <div>
              <h2 className="text-lg font-extrabold text-[#0B2342]">Verify Contact Details</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Enter your mobile number or email to receive a 6-digit verification code.
              </p>
            </div>

            {/* Radio Selector */}
            <div className="flex items-center gap-6 text-xs font-semibold text-[#0B2342]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="channel"
                  checked={channel === 'MOBILE'}
                  onChange={() => {
                    setChannel('MOBILE');
                    setSent(false);
                    setContact('');
                    setCode('');
                  }}
                  className="accent-[#00B38F]"
                />
                <span>Mobile Number</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="channel"
                  checked={channel === 'EMAIL'}
                  onChange={() => {
                    setChannel('EMAIL');
                    setSent(false);
                    setContact('');
                    setCode('');
                  }}
                  className="accent-[#00B38F]"
                />
                <span>Email</span>
              </label>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="p-3 rounded-xl bg-[#E6F7F2] border border-[#BEE9DC] text-xs text-[#0B2342] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#00B38F] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <span>{notice}</span>
                  {stagingCode && (
                    <div className="font-mono font-bold text-[#0B2342] bg-amber-100 border border-amber-300 px-2 py-0.5 rounded inline-block">
                      STAGING TEST OTP: {stagingCode}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type={channel === 'EMAIL' ? 'email' : 'tel'}
                required
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder={channel === 'EMAIL' ? 'Enter your email address' : 'Enter 10-digit mobile number'}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#F5F8FC] border border-[#DFE7F0] text-sm text-[#0B2342] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
              />
              <button
                type="button"
                disabled={loading}
                onClick={handleSendCode}
                className="px-5 py-2.5 rounded-xl bg-[#0B2342] hover:bg-[#14355E] disabled:opacity-50 text-white text-xs font-bold shrink-0 transition-colors"
              >
                {loading && !sent ? 'Sending…' : sent ? 'Resend Code' : 'Send Verification Code'}
              </button>
            </div>

            <div>
              <label htmlFor="reg-code" className="block text-xs font-bold text-[#0B2342] mb-1.5">
                Enter Verification Code
              </label>
              <input
                id="reg-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                disabled={!sent}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="Enter 6-digit verification code"
                className="w-full px-4 py-2.5 rounded-xl bg-[#F5F8FC] disabled:opacity-60 border border-[#DFE7F0] text-sm font-mono text-[#0B2342] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-[#64748B] inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#00B38F]" />
                No fake verification · real OTP only
              </span>
              <button
                type="submit"
                disabled={loading || (sent && code.length < 6)}
                className="px-6 py-2.5 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <span>{sent ? 'Continue' : 'Verify First'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>

          <div className="hidden lg:block lg:col-span-5">
            <div className="relative rounded-3xl overflow-hidden shadow-card border border-white aspect-[4/3]">
              <Image
                src="/images/doctor-consult.jpg"
                alt="Couple completing their AHCS profile online"
                fill
                sizes="420px"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
