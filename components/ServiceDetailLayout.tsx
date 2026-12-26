import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ChevronRight,
  FileText,
  Calendar,
  ShieldCheck,
  CheckCircle2,
  LucideIcon,
} from 'lucide-react';

interface ServiceDetailLayoutProps {
  title: string;
  description: string;
  summary: string;
  availability: string;
  heroImage: string;
  heroAlt: string;
  icon: LucideIcon;
  highlights: string[];
  disclaimer?: string;
  ctaLabel?: string;
  ctaHref?: string;
}

const THUMB_POOL = [
  { src: '/images/service-diagnostics.jpg', alt: 'Diagnostics laboratory care' },
  { src: '/images/service-mobile-clinic.jpg', alt: 'Mobile outreach medical clinic' },
  { src: '/images/service-home-care.jpg', alt: 'Home nursing and vitals check' },
  { src: '/images/service-health-camp.jpg', alt: 'Community screening health camp' },
];

export function ServiceDetailLayout({
  title,
  description,
  summary,
  availability,
  heroImage,
  heroAlt,
  icon: Icon,
  highlights,
  disclaimer = 'AHCS coordinates access to independent verified healthcare providers and does not practice medicine directly.',
  ctaLabel = 'Request Appointment',
  ctaHref = '/find-care',
}: ServiceDetailLayoutProps) {
  return (
    <div className="bg-[#F5F8FC] min-h-screen py-10 sm:py-12">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-[#64748B]" aria-label="Breadcrumb">
          <Link href="/services" className="hover:text-[#00876C] font-medium">
            Services
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-[#0B2342] font-semibold">{title}</span>
        </nav>

        {/* Main Detail Split — Board 02 Exact */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-3">
            <div className="relative rounded-2xl overflow-hidden border border-[#DFE7F0] shadow-card bg-white aspect-[16/10]">
              <Image
                src={heroImage}
                alt={heroAlt}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 650px"
                className="object-cover"
              />
            </div>

            <div className="grid grid-cols-4 gap-3">
              {THUMB_POOL.map((t) => (
                <div
                  key={t.alt}
                  className="relative aspect-[16/10] rounded-xl overflow-hidden border border-[#DFE7F0] bg-white"
                >
                  <Image src={t.src} alt={t.alt} fill sizes="160px" className="object-cover" />
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <h1 className="text-3xl font-extrabold text-[#0B2342] tracking-tight leading-tight">
                {title}
              </h1>
            </div>

            <p className="text-sm text-[#475569] leading-relaxed">{description}</p>

            <div className="bg-white rounded-2xl border border-[#DFE7F0] p-4 flex items-start gap-3 shadow-subtle">
              <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#0B2342]">Service summary</div>
                <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{summary}</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#DFE7F0] p-4 flex items-start gap-3 shadow-subtle">
              <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#0B2342]">Availability</div>
                <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{availability}</p>
              </div>
            </div>

            <Link
              href={ctaHref}
              className="w-full py-3.5 px-5 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] text-white text-sm font-bold flex items-center justify-between shadow-sm transition-all"
            >
              <span className="inline-flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                <span>{ctaLabel}</span>
              </span>
              <ChevronRight className="w-4 h-4" />
            </Link>

            <p className="text-[11px] text-[#64748B] flex items-start gap-1.5 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#00B38F] shrink-0 mt-0.5" />
              <span>{disclaimer}</span>
            </p>
          </div>
        </div>

        {/* Key Benefits Row */}
        <div className="bg-white rounded-2xl border border-[#DFE7F0] p-6 sm:p-8 shadow-subtle">
          <h2 className="text-base font-bold text-[#0B2342] mb-4">What to expect</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {highlights.map((item) => (
              <div
                key={item}
                className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F5F8FC] border border-[#DFE7F0] text-xs font-medium text-[#172B4D]"
              >
                <CheckCircle2 className="w-4 h-4 text-[#00B38F] shrink-0 mt-0.5" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
