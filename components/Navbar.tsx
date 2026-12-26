'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Menu,
  X,
  ChevronDown,
  ArrowRight,
  HelpCircle,
  Phone,
  UserRound,
  Globe,
  Truck,
  FlaskConical,
  Stethoscope,
  Home,
  Heart,
  Users,
  Video,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

const SERVICE_MENU = [
  { label: 'Mobile Clinics', desc: 'Primary care closer to you', href: '/services/mobile-medical', icon: Truck },
  { label: 'Diagnostics', desc: 'Lab tests and digital reports', href: '/services/diagnostics', icon: FlaskConical },
  { label: 'Doctor Consultation', desc: 'In-person & coordinated care', href: '/services/specialists', icon: Stethoscope },
  { label: 'Teleconsultation', desc: 'Consult a doctor online', href: '/services/telemedicine', icon: Video },
  { label: 'Home Care', desc: 'Professional care at home', href: '/services/home-care', icon: Home },
  { label: 'Elderly Care', desc: 'Ongoing geriatric support', href: '/services/senior-care', icon: Heart },
  { label: 'Health Camps', desc: 'Community screening drives', href: '/services/health-camps', icon: Users },
];

// Portal routes render their own dedicated navy sidebar shell (Board 06)
const SHELL_EXCLUDED_PREFIXES = ['/dashboard', '/officer', '/admin', '/provider', '/corporate'];

export const Navbar = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname() || '/';

  const isPortalRoute =
    SHELL_EXCLUDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) &&
    pathname !== '/officer/login' &&
    pathname !== '/provider/login' &&
    pathname !== '/provider/register';

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setServicesOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setServicesOpen(false);
  }, [pathname]);

  if (isPortalRoute) return null;

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="no-print">
      {/* 1. TOP NAVY UTILITY BAR — Board 07 Exact Structure */}
      <div className="bg-[#0B2342] text-slate-200 text-[11.5px] font-medium">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-9 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-white/95">
              <Globe className="w-3.5 h-3.5 text-[#36C5D8]" />
              <span>India</span>
            </span>
            <span className="text-white/25">|</span>
            <span className="text-slate-300">English</span>
          </div>

          <div className="flex items-center gap-3 sm:gap-5">
            <Link
              href="/support"
              className="hidden sm:inline-flex items-center gap-1.5 text-slate-200 hover:text-white transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#00D2A8]" />
              <span>Help & Support</span>
            </Link>
            <span className="hidden sm:inline text-white/25">|</span>
            <Link
              href="/contact"
              className="hidden md:inline-flex items-center gap-1.5 text-slate-200 hover:text-white transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-[#00D2A8]" />
              <span>Contact Us</span>
            </Link>
            <span className="hidden md:inline text-white/25">|</span>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-white font-semibold hover:text-[#36C5D8] transition-colors"
            >
              <UserRound className="w-3.5 h-3.5" />
              <span>Member Login</span>
            </Link>
          </div>
        </div>
      </div>

      {/* 2. MAIN WHITE STICKY NAVBAR — Board 07 Exact Structure */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-[#DFE7F0] shadow-subtle">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-[68px] gap-4">
            {/* Single Unified Brand Logo */}
            <BrandLogo variant="light" />

            {/* Desktop Navigation */}
            <nav
              aria-label="Main navigation"
              className="hidden xl:flex items-center gap-1 text-[13px] font-medium text-[#172B4D]"
            >
              <Link
                href="/"
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  isActive('/')
                    ? 'bg-[#E6F7F2] text-[#00876C] font-semibold'
                    : 'hover:text-[#00B38F] hover:bg-[#F5F8FC]'
                }`}
              >
                Home
              </Link>

              <Link
                href="/about"
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  isActive('/about')
                    ? 'bg-[#E6F7F2] text-[#00876C] font-semibold'
                    : 'hover:text-[#00B38F] hover:bg-[#F5F8FC]'
                }`}
              >
                About
              </Link>

              {/* Services Dropdown */}
              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setServicesOpen((v) => !v)}
                  aria-expanded={servicesOpen}
                  className={`px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1 ${
                    isActive('/services')
                      ? 'bg-[#E6F7F2] text-[#00876C] font-semibold'
                      : 'hover:text-[#00B38F] hover:bg-[#F5F8FC]'
                  }`}
                >
                  <span>Services</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${servicesOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {servicesOpen && (
                  <div className="absolute left-0 top-full mt-2 w-72 bg-white rounded-2xl border border-[#DFE7F0] shadow-elevated p-2 z-50">
                    <Link
                      href="/services"
                      className="block px-3 py-2 rounded-xl text-xs font-bold text-[#00876C] bg-[#E6F7F2]/70 hover:bg-[#E6F7F2] mb-1"
                    >
                      Browse All Services →
                    </Link>
                    {SERVICE_MENU.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className="flex items-start gap-2.5 px-3 py-2 rounded-xl hover:bg-[#F5F8FC] transition-colors group"
                        >
                          <div className="w-8 h-8 rounded-lg bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0 mt-0.5">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-[#0B2342] group-hover:text-[#00876C]">
                              {item.label}
                            </div>
                            <div className="text-[11px] text-[#64748B]">{item.desc}</div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>

              <Link
                href="/how-it-works"
                className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                  isActive('/how-it-works')
                    ? 'bg-[#E6F7F2] text-[#00876C] font-semibold'
                    : 'hover:text-[#00B38F] hover:bg-[#F5F8FC]'
                }`}
              >
                How it works
              </Link>

              <Link
                href="/health-card"
                className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                  isActive('/health-card') || isActive('/smart-card')
                    ? 'bg-[#E6F7F2] text-[#00876C] font-semibold'
                    : 'hover:text-[#00B38F] hover:bg-[#F5F8FC]'
                }`}
              >
                Health Card
              </Link>

              <Link
                href="/network"
                className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                  isActive('/network') || isActive('/find-care') || isActive('/providers')
                    ? 'bg-[#E6F7F2] text-[#00876C] font-semibold'
                    : 'hover:text-[#00B38F] hover:bg-[#F5F8FC]'
                }`}
              >
                Healthcare Network
              </Link>

              <Link
                href="/membership"
                className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                  isActive('/membership')
                    ? 'bg-[#E6F7F2] text-[#00876C] font-semibold'
                    : 'hover:text-[#00B38F] hover:bg-[#F5F8FC]'
                }`}
              >
                Membership
              </Link>
            </nav>

            {/* Right Teal CTA */}
            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                href="/apply"
                className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs sm:text-[13px] font-semibold shadow-sm transition-all hover:-translate-y-0.5 whitespace-nowrap"
              >
                <span>Enrollment Opening Soon</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="xl:hidden p-2 rounded-lg text-[#0B2342] hover:bg-[#F5F8FC] border border-[#DFE7F0]"
                aria-label="Toggle navigation menu"
                aria-expanded={mobileMenuOpen}
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="xl:hidden border-t border-[#DFE7F0] bg-white px-4 py-4 space-y-2 shadow-elevated">
            <nav className="flex flex-col space-y-1 text-sm font-medium">
              {[
                { label: 'Home', href: '/' },
                { label: 'About', href: '/about' },
                { label: 'Services', href: '/services' },
                { label: 'How it works', href: '/how-it-works' },
                { label: 'Health Card', href: '/health-card' },
                { label: 'Verify Card', href: '/verify' },
                { label: 'Emergency Access', href: '/emergency' },
                { label: 'Healthcare Network', href: '/network' },
                { label: 'Membership', href: '/membership' },
                { label: 'Help & Support', href: '/support' },
                { label: 'Contact Us', href: '/contact' },
              ].map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`px-3 py-2.5 rounded-xl flex items-center justify-between ${
                    isActive(link.href)
                      ? 'bg-[#E6F7F2] text-[#00876C] font-semibold'
                      : 'text-[#172B4D] hover:bg-[#F5F8FC]'
                  }`}
                >
                  <span>{link.label}</span>
                  <span className="text-[#94A3B8] text-xs">→</span>
                </Link>
              ))}
            </nav>

            <div className="pt-3 border-t border-[#DFE7F0] grid grid-cols-2 gap-2">
              <Link
                href="/login"
                className="py-2.5 text-center text-xs font-bold text-[#0B2342] bg-[#F5F8FC] rounded-xl border border-[#DFE7F0]"
              >
                Member Login
              </Link>
              <Link
                href="/apply"
                className="py-2.5 text-center text-xs font-bold text-white bg-[#00B38F] rounded-xl"
              >
                Opening Soon
              </Link>
            </div>
          </div>
        )}
      </header>
    </div>
  );
};
