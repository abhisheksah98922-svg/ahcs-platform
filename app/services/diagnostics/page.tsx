import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  FlaskConical,
  FileText,
  Calendar,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';

export const metadata = {
  title: 'Diagnostics — Lab Tests & Digital Reports',
  description: 'A range of diagnostic tests with convenient access and coordinated digital reporting on AHCS.',
};

const THUMBS = [
  { src: '/images/service-diagnostics.jpg', alt: 'Clinical lab technician examining sample' },
  { src: '/images/service-mobile-clinic.jpg', alt: 'Mobile screening clinic unit' },
  { src: '/images/service-health-camp.jpg', alt: 'Community screening camp' },
  { src: '/images/service-home-care.jpg', alt: 'Home health monitoring visit' },
];

export default function DiagnosticsServicePage() {
  return (
    <div className="bg-[#F5F8FC] min-h-screen py-10 sm:py-12">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Breadcrumb — Board 02 Exact */}
        <nav className="flex items-center gap-2 text-xs text-[#64748B]" aria-label="Breadcrumb">
          <Link href="/services" className="hover:text-[#00876C] font-medium">
            Services
          </Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-[#0B2342] font-semibold">Diagnostics</span>
        </nav>

        {/* Main Detail Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Gallery */}
          <div className="lg:col-span-7 space-y-3">
            <div className="relative rounded-2xl overflow-hidden border border-[#DFE7F0] shadow-card bg-white aspect-[16/10]">
              <Image
                src="/images/service-diagnostics.jpg"
                alt="Indian laboratory technician examining diagnostic sample through microscope"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 650px"
                className="object-cover"
              />
            </div>

            <div className="grid grid-cols-4 gap-3">
              {THUMBS.map((t) => (
                <div
                  key={t.alt}
                  className="relative aspect-[16/10] rounded-xl overflow-hidden border border-[#DFE7F0] bg-white"
                >
                  <Image src={t.src} alt={t.alt} fill sizes="160px" className="object-cover" />
                </div>
              ))}
            </div>
          </div>

          {/* Right Info Panel */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0">
                <FlaskConical className="w-5 h-5" />
              </div>
              <h1 className="text-3xl font-extrabold text-[#0B2342] tracking-tight">
                Diagnostics
              </h1>
            </div>

            <p className="text-sm text-[#475569] leading-relaxed">
              A range of diagnostic tests with convenient access and coordinated report storage on AHCS, shared strictly with your explicit consent.
            </p>

            {/* Service Summary Card */}
            <div className="bg-white rounded-2xl border border-[#DFE7F0] p-4 flex items-start gap-3 shadow-subtle">
              <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#0B2342]">Service summary</div>
                <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                  Organize lab test requests and keep your diagnostic reports inside your private AHCS vault in one place.
                </p>
              </div>
            </div>

            {/* Availability Card */}
            <div className="bg-white rounded-2xl border border-[#DFE7F0] p-4 flex items-start gap-3 shadow-subtle">
              <div className="w-9 h-9 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#0B2342]">Availability</div>
                <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                  Slots become visible once participating diagnostic centres complete verification in your city.
                </p>
              </div>
            </div>

            {/* Full-width Teal CTA */}
            <Link
              href="/find-care?category=LAB"
              className="w-full py-3.5 px-5 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] text-white text-sm font-bold flex items-center justify-between shadow-sm transition-all"
            >
              <span className="inline-flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                <span>Find a Diagnostic Provider</span>
              </span>
              <ChevronRight className="w-4 h-4" />
            </Link>

            <p className="text-[11px] text-[#64748B] flex items-start gap-1.5 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#00B38F] shrink-0 mt-0.5" />
              <span>AHCS coordinates access to independent labs and does not operate diagnostic laboratories directly.</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
