import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  ChevronRight,
  Truck,
  Home,
  FlaskConical,
  Video,
  Users,
  Heart,
  Stethoscope,
  Pill,
} from 'lucide-react';
import { Reveal } from '@/components/Reveal';

export const metadata = {
  title: 'Healthcare Services — Coordinated Care Ecosystem',
  description:
    'Explore AHCS connected healthcare services: Mobile Clinics, Home Care, Diagnostics, Teleconsultation, Health Camps, and Elderly Care.',
};

const SERVICES_GRID = [
  {
    title: 'Mobile Clinic',
    desc: 'Care at your doorstep',
    href: '/services/mobile-medical',
    image: '/images/service-mobile-clinic.jpg',
    icon: Truck,
  },
  {
    title: 'Home Care',
    desc: 'Professional care at home',
    href: '/services/home-care',
    image: '/images/service-home-care.jpg',
    icon: Home,
  },
  {
    title: 'Diagnostics',
    desc: 'Accurate and convenient',
    href: '/services/diagnostics',
    image: '/images/service-diagnostics.jpg',
    icon: FlaskConical,
  },
  {
    title: 'Teleconsultation',
    desc: 'Consult a doctor online',
    href: '/services/telemedicine',
    image: '/images/service-telemedicine.jpg',
    icon: Video,
  },
  {
    title: 'Health Camps',
    desc: 'Community health services',
    href: '/services/health-camps',
    image: '/images/service-health-camp.jpg',
    icon: Users,
  },
  {
    title: 'Elderly Care',
    desc: 'Supportive care for healthy ageing',
    href: '/services/senior-care',
    image: '/images/service-elderly-care.jpg',
    icon: Heart,
  },
  {
    title: 'Specialists',
    desc: 'Coordinated specialty referrals',
    href: '/services/specialists',
    image: '/images/doctor-consult.jpg',
    icon: Stethoscope,
  },
  {
    title: 'Pharmacy Access',
    desc: 'Prescription fulfillment guidance',
    href: '/services/pharmacy',
    image: '/images/service-pharmacy.jpg',
    icon: Pill,
  },
];

export default function ServicesPage() {
  return (
    <div className="bg-[#F5F8FC] min-h-screen">
      {/* Hero Banner — Board 02 Exact Layout */}
      <section className="relative bg-hero-wave border-b border-[#DFE7F0] overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-4">
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
                HEALTHCARE SERVICES
              </div>
              <h1 className="text-3xl sm:text-5xl font-extrabold text-[#0B2342] tracking-tight leading-[1.1]">
                Access coordinated care, wherever you are
              </h1>
              <p className="text-sm sm:text-base text-[#64748B] max-w-lg leading-relaxed">
                A connected range of healthcare coordination services for you and your family. Availability depends on participating providers in your city.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <a
                  href="#services-grid"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#00B38F] hover:bg-[#009E7E] text-white text-sm font-semibold shadow-sm transition-all"
                >
                  <span>Browse Services</span>
                  <ChevronRight className="w-4 h-4" />
                </a>
                <Link
                  href="/find-care"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white hover:bg-[#E6F7F2] text-[#0B2342] text-sm font-semibold border border-[#DFE7F0] transition-all"
                >
                  <span>Healthcare Directory</span>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative rounded-3xl overflow-hidden shadow-card border border-white aspect-[16/9]">
                <Image
                  src="/images/service-elderly-care.jpg"
                  alt="Healthcare coordinator supporting an elderly Indian woman"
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

      {/* Services 3-Col Card Grid — Board 02 Exact Style */}
      <section id="services-grid" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {SERVICES_GRID.map((svc, idx) => {
            const Icon = svc.icon;
            return (
              <Reveal key={svc.title} delay={idx * 50}>
                <Link
                  href={svc.href}
                  className="group block bg-white rounded-2xl border border-[#DFE7F0] overflow-hidden shadow-subtle hover:shadow-card-hover hover:border-[#00B38F]/50 transition-all duration-300"
                >
                  <div className="relative aspect-[16/10] bg-[#EEF4FA] overflow-hidden">
                    <Image
                      src={svc.image}
                      alt={svc.title}
                      fill
                      sizes="(max-width: 768px) 100vw, 380px"
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0 group-hover:bg-[#00B38F] group-hover:text-white transition-colors">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-[15px] font-bold text-[#0B2342] truncate group-hover:text-[#00876C]">
                          {svc.title}
                        </h2>
                        <p className="text-xs text-[#64748B] truncate">{svc.desc}</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#94A3B8] group-hover:text-[#00B38F] group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>
                </Link>
              </Reveal>
            );
          })}
        </div>

        {/* Honest Availability Note */}
        <div className="mt-10 p-5 rounded-2xl bg-white border border-[#DFE7F0] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#64748B]">
          <div>
            <strong className="text-[#0B2342] block text-sm mb-0.5">
              Service Availability &amp; Provider Enrollment
            </strong>
            <span>
              Individual services depend on verified provider enrollment in your location. AHCS coordinates access and does not replace licensed clinical practitioners.
            </span>
          </div>
          <Link
            href="/provider/register"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B2342] text-white font-semibold shrink-0 hover:bg-[#14355E]"
          >
            <span>Register a Facility</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>
    </div>
  );
}
