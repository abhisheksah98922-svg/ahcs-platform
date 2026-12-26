'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, Info, Mail, CheckCircle2 } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

const SHELL_EXCLUDED_PREFIXES = ['/dashboard', '/officer', '/admin', '/provider', '/corporate'];

export const Footer = () => {
  const pathname = usePathname() || '/';
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitted'>('idle');

  const isPortalRoute =
    SHELL_EXCLUDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) &&
    pathname !== '/officer/login' &&
    pathname !== '/provider/login' &&
    pathname !== '/provider/register';

  if (isPortalRoute) return null;

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus('submitted');
    setEmail('');
  };

  return (
    <footer className="bg-[#0B2342] text-slate-300 text-xs no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-6">
          {/* Brand Summary */}
          <div className="lg:col-span-3 space-y-4">
            <BrandLogo variant="dark" showTagline={false} />
            <div className="text-[11px] font-semibold text-slate-200 -mt-2">
              Advanced Health Care System
            </div>
            <p className="text-slate-300/90 leading-relaxed text-[12px] max-w-xs">
              A private health-tech platform for a more connected, coordinated and people-centric healthcare experience in India.
            </p>
          </div>

          {/* Quick Links */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-white font-bold text-[12px]">Quick Links</h4>
            <ul className="space-y-2 text-[12px] text-slate-300">
              <li><Link href="/" className="hover:text-[#00D2A8] transition-colors">Home</Link></li>
              <li><Link href="/about" className="hover:text-[#00D2A8] transition-colors">About</Link></li>
              <li><Link href="/services" className="hover:text-[#00D2A8] transition-colors">Services</Link></li>
              <li><Link href="/how-it-works" className="hover:text-[#00D2A8] transition-colors">How it works</Link></li>
            </ul>
          </div>

          {/* Health Card */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-white font-bold text-[12px]">Health Card</h4>
            <ul className="space-y-2 text-[12px] text-slate-300">
              <li><Link href="/apply" className="hover:text-[#00D2A8] transition-colors">Enrollment Status (Opening Soon)</Link></li>
              <li><Link href="/verify" className="hover:text-[#00D2A8] transition-colors">Verify Card</Link></li>
              <li><Link href="/health-card" className="hover:text-[#00D2A8] transition-colors">Card Studio & Specs</Link></li>
              <li><Link href="/emergency" className="hover:text-[#00D2A8] transition-colors">Emergency Access</Link></li>
            </ul>
          </div>

          {/* Membership & Support */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-white font-bold text-[12px]">Membership & Support</h4>
            <ul className="space-y-2 text-[12px] text-slate-300">
              <li><Link href="/membership" className="hover:text-[#00D2A8] transition-colors">About Membership</Link></li>
              <li><Link href="/network" className="hover:text-[#00D2A8] transition-colors">Healthcare Network</Link></li>
              <li><Link href="/support" className="hover:text-[#00D2A8] transition-colors">Help & Support</Link></li>
              <li><Link href="/contact" className="hover:text-[#00D2A8] transition-colors">Contact Us</Link></li>
            </ul>
          </div>

          {/* Stay Connected Newsletter */}
          <div className="lg:col-span-3 space-y-3">
            <h4 className="text-white font-bold text-[12px]">Stay connected</h4>
            <p className="text-[11.5px] text-slate-300/85 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#00D2A8]" />
              <span>Get platform updates from AHCS</span>
            </p>
            {status === 'submitted' ? (
              <div className="p-2.5 rounded-lg bg-white/10 border border-[#00B38F]/40 text-[11px] text-[#E6F7F2] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#00D2A8] shrink-0 mt-0.5" />
                <span>Newsletter mailing service is not yet configured. Use Contact Us for direct inquiries.</span>
              </div>
            ) : (
              <form onSubmit={handleSubscribe} className="flex rounded-lg overflow-hidden border border-white/20 bg-white">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  aria-label="Email address for AHCS updates"
                  className="flex-1 min-w-0 px-3 py-2 text-[12px] text-[#0B2342] placeholder-slate-400 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Subscribe"
                  className="px-3.5 bg-[#00B38F] hover:bg-[#009E7E] text-white transition-colors flex items-center justify-center"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Bottom Legal & Statutory Pill Bar */}
        <div className="mt-10 pt-6 border-t border-white/15 flex flex-col lg:flex-row items-center justify-between gap-4 text-[11px] text-slate-300/90">
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2">
            <span>© {new Date().getFullYear()} AHCS — Advanced Health Care System. All rights reserved.</span>
            <div className="flex items-center gap-3">
              <Link href="/privacy" className="hover:text-white transition-colors">Privacy</Link>
              <span className="text-white/25">|</span>
              <Link href="/terms" className="hover:text-white transition-colors">Terms of Use</Link>
              <span className="text-white/25">|</span>
              <Link href="/medical-disclaimer" className="hover:text-white transition-colors">Disclaimer</Link>
            </div>
          </div>

          <div className="inline-flex items-start sm:items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 border border-white/15 text-[10.5px] text-slate-200 max-w-md">
            <Info className="w-4 h-4 text-[#36C5D8] shrink-0 mt-0.5 sm:mt-0" />
            <span>
              AHCS is a private, independent healthcare platform. It is not a government platform and is not affiliated with any government health program.
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
};
