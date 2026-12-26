'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  Mail,
  Phone,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Info,
} from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [channel, setChannel] = useState<'MOBILE' | 'EMAIL'>('MOBILE');
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'REQUEST' | 'VERIFY'>('REQUEST');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [stagingCode, setStagingCode] = useState('');
  const [googleNotice, setGoogleNotice] = useState(false);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const payload =
        channel === 'EMAIL'
          ? { email: identifier.trim().toLowerCase() }
          : { mobileNumber: identifier.trim().startsWith('+') ? identifier.trim() : `+91${identifier.replace(/[^0-9]/g, '')}` };

      const res = await fetch('/api/v1/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to dispatch verification code.');
      } else {
        setStep('VERIFY');
        setNotice(data.message || 'Verification code sent. Please check your device.');
        if (data.stagingTestMode && data.devCode) {
          setStagingCode(data.devCode);
          setOtp(data.devCode);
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

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const normalized =
        channel === 'EMAIL'
          ? identifier.trim().toLowerCase()
          : identifier.trim().startsWith('+')
            ? identifier.trim()
            : `+91${identifier.replace(/[^0-9]/g, '')}`;

      const res = await fetch('/api/v1/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobileNumber: normalized,
          email: channel === 'EMAIL' ? normalized : undefined,
          code: otp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid or expired verification code.');
      } else {
        router.push('/dashboard');
      }
    } catch {
      setError('Network error while verifying code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-104px)] bg-[#F5F8FC] flex items-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto bg-white rounded-3xl border border-[#DFE7F0] shadow-card overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Auth Form — Board 04 Sign In */}
        <div className="lg:col-span-6 p-7 sm:p-10 lg:p-12 flex flex-col justify-center space-y-6">
          <div className="space-y-2">
            <h1 className="text-3xl font-extrabold text-[#0B2342] tracking-tight">
              Sign In to AHCS
            </h1>
            <p className="text-sm text-[#64748B]">
              Access your health ID and care coordination in one place.
            </p>
          </div>

          {/* Channel Toggle */}
          <div className="inline-flex p-1 bg-[#F5F8FC] rounded-xl border border-[#DFE7F0] w-full sm:w-max">
            <button
              type="button"
              onClick={() => {
                setChannel('MOBILE');
                setIdentifier('');
                setStep('REQUEST');
                setError('');
              }}
              className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                channel === 'MOBILE' ? 'bg-white text-[#0B2342] shadow-subtle' : 'text-[#64748B]'
              }`}
            >
              <Phone className="w-3.5 h-3.5 text-[#00B38F]" />
              <span>Mobile OTP</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setChannel('EMAIL');
                setIdentifier('');
                setStep('REQUEST');
                setError('');
              }}
              className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                channel === 'EMAIL' ? 'bg-white text-[#0B2342] shadow-subtle' : 'text-[#64748B]'
              }`}
            >
              <Mail className="w-3.5 h-3.5 text-[#00B38F]" />
              <span>Email OTP</span>
            </button>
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

          {step === 'REQUEST' ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <label htmlFor="login-id" className="block text-xs font-bold text-[#0B2342] mb-1.5">
                  {channel === 'EMAIL' ? 'Email Address' : 'Mobile Number'}
                </label>
                <div className="relative">
                  {channel === 'EMAIL' ? (
                    <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  ) : (
                    <Phone className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  )}
                  <input
                    id="login-id"
                    type={channel === 'EMAIL' ? 'email' : 'tel'}
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={channel === 'EMAIL' ? 'Enter your email' : 'Enter 10-digit mobile number'}
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-white border border-[#DFE7F0] text-sm text-[#0B2342] placeholder-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#0B2342] hover:bg-[#14355E] disabled:opacity-50 text-white text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                <span>{loading ? 'Sending code…' : 'Send Verification Code'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-otp" className="text-xs font-bold text-[#0B2342]">
                    6-Digit Verification Code
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('REQUEST');
                      setOtp('');
                    }}
                    className="text-[11px] font-semibold text-[#00876C] hover:underline"
                  >
                    Change {channel === 'EMAIL' ? 'email' : 'number'}
                  </button>
                </div>
                <input
                  id="login-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="Enter 6-digit code"
                  className="w-full px-4 py-3 rounded-xl bg-[#F5F8FC] border border-[#DFE7F0] text-center tracking-[0.35em] font-mono text-lg text-[#0B2342] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
                />
              </div>

              <button
                type="submit"
                disabled={loading || otp.length < 6}
                className="w-full py-3 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] disabled:opacity-50 text-white text-sm font-bold transition-colors"
              >
                {loading ? 'Verifying…' : 'Sign In'}
              </button>
            </form>
          )}

          {/* Honest Google Sign-In Status */}
          <div className="space-y-2">
            <div className="relative text-center">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#DFE7F0]" />
              </div>
              <span className="relative bg-white px-3 text-[11px] text-[#94A3B8]">or</span>
            </div>
            <button
              type="button"
              onClick={() => setGoogleNotice(true)}
              className="w-full py-2.5 rounded-xl border border-[#DFE7F0] bg-white hover:bg-[#F5F8FC] text-xs font-semibold text-[#0B2342] flex items-center justify-center gap-2 transition-colors"
            >
              <span className="font-bold text-base leading-none text-[#1769AA]">G</span>
              <span>Continue with Google</span>
            </button>
            {googleNotice && (
              <p className="text-[11px] text-[#64748B] bg-[#F5F8FC] border border-[#DFE7F0] rounded-lg p-2.5 flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 text-[#00B38F] shrink-0 mt-0.5" />
                <span>Google OAuth credentials are not configured in this environment. Please sign in with Mobile or Email OTP.</span>
              </p>
            )}
          </div>

          <p className="text-center text-xs text-[#64748B]">
            New to AHCS?{' '}
            <Link href="/register" className="font-bold text-[#00876C] hover:underline">
              Register now
            </Link>
          </p>
        </div>

        {/* Right Curved Mint Photo Panel — Board 04 */}
        <div className="hidden lg:block lg:col-span-6 relative bg-gradient-to-br from-[#E6F7F2] via-[#DDF3ED] to-[#E8F4FA]">
          <Image
            src="/images/doctor-consult.jpg"
            alt="Smiling Indian healthcare doctor at modern clinic"
            fill
            priority
            sizes="560px"
            className="object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B2342]/75 via-[#0B2342]/15 to-transparent" />
          <div className="absolute bottom-8 left-8 right-8 text-white space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-[11px] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-[#00D2A8]" />
              Private &amp; Consent-First
            </span>
            <p className="text-lg font-bold leading-snug">
              Your medical information stays encrypted and shared only with your consent.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
