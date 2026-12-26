'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import QRCode from 'qrcode';
import {
  RotateCw,
  UserRound,
  Layers,
  Leaf,
  Wifi,
  ShieldCheck,
  Printer,
} from 'lucide-react';
import { AhcsShieldMark } from './BrandLogo';

export interface AhcsSmartCardProps {
  /** Member full name — clearly labeled DEMO when isDemo is true */
  memberName?: string;
  /** Unique private AHCS Client ID */
  clientId?: string;
  /** Card status label */
  status?: 'ACTIVE' | 'PENDING' | 'SUSPENDED' | 'REVOKED' | 'DEMO';
  /** Validity text (e.g., "Valid Thru 12/2030") */
  validThru?: string;
  /** Optional portrait URL (only use fictional demo portrait for demos) */
  photoUrl?: string | null;
  /** Opaque revocable QR token URL (ONLY real issued tokens generate functional QR) */
  qrValue?: string | null;
  /** Whether this card is a fictional demonstration preview */
  isDemo?: boolean;
  /** Visual variant: light-wave (Board 07/08 primary) or dark-edition (Board 03 hero) */
  variant?: 'light' | 'dark';
  /** Display mode */
  mode?: 'flip' | 'front' | 'back' | 'dual';
  /** External flip control */
  flipped?: boolean;
  onFlipChange?: (flipped: boolean) => void;
  /** Show compact helper toolbar */
  showToolbar?: boolean;
  /** Printable CR80 card styling */
  printable?: boolean;
  /** Compact size for hero floating overlay */
  compact?: boolean;
  className?: string;
}

function SampleQrPattern({ label = 'SAMPLE' }: { label?: string }) {
  // Deterministic non-functional visual placeholder QR for demo cards only
  const cells = [
    1,1,1,1,1,0,1,0,1,1,1,1,1,
    1,0,0,0,1,0,0,1,1,0,0,0,1,
    1,0,1,0,1,0,1,0,1,0,1,0,1,
    1,0,0,0,1,0,1,1,1,0,0,0,1,
    1,1,1,1,1,0,1,0,1,1,1,1,1,
    0,0,0,0,0,0,1,0,0,0,0,0,0,
    1,0,1,1,0,1,0,1,1,0,1,1,0,
    0,1,0,0,1,0,1,0,0,1,0,0,1,
    1,1,1,1,1,0,1,1,0,1,0,1,1,
    1,0,0,0,1,0,0,1,1,0,1,0,0,
    1,0,1,0,1,0,1,0,0,1,0,1,1,
    1,0,0,0,1,0,1,1,1,0,1,0,0,
    1,1,1,1,1,0,0,1,0,1,1,1,1,
  ];
  return (
    <div
      className="relative w-full h-full bg-white rounded-md p-1 border border-slate-200 flex items-center justify-center"
      aria-label="Non-functional sample QR code for demonstration only"
    >
      <svg viewBox="0 0 13 13" className="w-full h-full" shapeRendering="crispEdges">
        {cells.map((v, i) =>
          v ? (
            <rect
              key={i}
              x={i % 13}
              y={Math.floor(i / 13)}
              width="0.96"
              height="0.96"
              fill="#0B2342"
            />
          ) : null
        )}
      </svg>
      {label && (
        <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center bg-white/95 text-[#0B2342] text-[6.5px] font-black tracking-wider py-[1px] border-y border-slate-300">
          {label}
        </span>
      )}
    </div>
  );
}

function CardFront({
  memberName,
  clientId,
  status,
  validThru,
  photoUrl,
  qrDataUrl,
  isDemo,
  variant,
  compact,
}: {
  memberName: string;
  clientId: string;
  status: string;
  validThru?: string;
  photoUrl?: string | null;
  qrDataUrl: string | null;
  isDemo: boolean;
  variant: 'light' | 'dark';
  compact?: boolean;
}) {
  if (variant === 'dark') {
    return (
      <div className="relative w-full h-full rounded-[16px] overflow-hidden bg-gradient-to-br from-[#0B2342] via-[#10325C] to-[#081A33] text-white shadow-id-card border border-white/15 select-none">
        {/* Teal diagonal wave swoosh */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 400 252"
          preserveAspectRatio="none"
        >
          <path
            d="M250 252 C300 180, 340 120, 400 85 L400 252 Z"
            fill="url(#ahcsTealGradDark)"
          />
          <defs>
            <linearGradient id="ahcsTealGradDark" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#00B38F" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#36C5D8" stopOpacity="0.72" />
            </linearGradient>
          </defs>
        </svg>
        {/* Subtle digital pixel squares bottom right */}
        <div className="absolute bottom-4 right-5 grid grid-cols-3 gap-1 opacity-75">
          <span className="w-2 h-2 bg-white/40 rounded-[2px]" />
          <span className="w-2 h-2 bg-[#E6F7F2]/80 rounded-[2px]" />
          <span className="w-2 h-2 bg-transparent" />
          <span className="w-2 h-2 bg-[#E6F7F2]/70 rounded-[2px]" />
          <span className="w-2 h-2 bg-white/90 rounded-[2px]" />
          <span className="w-2 h-2 bg-[#E6F7F2]/60 rounded-[2px]" />
        </div>

        <div className="relative z-10 h-full flex flex-col justify-between p-5 sm:p-6">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <AhcsShieldMark inverted className="w-9 h-9" />
              <div>
                <div className="text-xl font-extrabold tracking-tight leading-none">AHCS</div>
                <div className="text-[9.5px] text-slate-200/90 mt-0.5">
                  Advanced Health Care System
                </div>
              </div>
            </div>
            {isDemo && (
              <span className="px-2 py-0.5 rounded bg-white/15 border border-white/25 text-[9px] font-bold tracking-wider uppercase">
                DEMO
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold tracking-[0.22em] text-mint/95 uppercase">
              SMART HEALTH CARD
            </div>
            <div className="flex items-center justify-between pt-1">
              <div>
                <div className="text-sm font-bold text-white leading-tight">{memberName}</div>
                <div className="font-mono text-[11px] text-teal-bright tracking-wide mt-0.5">
                  {clientId}
                </div>
              </div>
              <div className="w-11 h-11 rounded-lg overflow-hidden bg-white p-0.5 shadow-md">
                {qrDataUrl && !isDemo ? (
                  <Image src={qrDataUrl} alt="Card verification QR" width={44} height={44} unoptimized className="w-full h-full object-contain" />
                ) : (
                  <SampleQrPattern label="" />
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="card-sheen absolute inset-0" />
      </div>
    );
  }

  // Light Wave CR80 Authoritative Design (Board 07 & Board 08)
  return (
    <div className="relative w-full h-full rounded-[14px] overflow-hidden bg-white text-[#0B2342] shadow-id-card border border-[#D4E2EE] select-none print-cr80">
      {/* Subtle bottom teal/navy sweeping ribbon matching Board 07/08 */}
      <svg
        className="absolute inset-x-0 bottom-0 w-full h-[38%] pointer-events-none"
        viewBox="0 0 420 96"
        preserveAspectRatio="none"
      >
        <path
          d="M0 68 C95 88, 220 90, 420 12 L420 96 L0 96 Z"
          fill="#00B38F"
          fillOpacity="0.16"
        />
        <path
          d="M0 80 C120 92, 260 66, 420 34 L420 96 L0 96 Z"
          fill="#00B38F"
        />
        <path
          d="M0 90 C150 96, 290 74, 420 52 L420 96 L0 96 Z"
          fill="#0B2342"
        />
      </svg>

      {/* Top-right subtle mint band */}
      <div className="absolute top-0 right-0 w-[34%] h-[26%] bg-gradient-to-bl from-[#E6F7F2] via-[#E6F7F2]/60 to-transparent pointer-events-none" />

      {/* Content */}
      <div className={`relative z-10 h-full flex flex-col justify-between ${compact ? 'p-3.5' : 'p-4 sm:p-5'}`}>
        {/* Header Row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <AhcsShieldMark className={compact ? 'w-6 h-6 shrink-0' : 'w-7 h-7 sm:w-8 sm:h-8 shrink-0'} />
            <div className="min-w-0">
              <div className={`font-extrabold tracking-tight text-[#0B2342] leading-none ${compact ? 'text-[15px]' : 'text-[17px] sm:text-[19px]'}`}>
                AHCS
              </div>
              <div className={`text-[#334E68] font-medium leading-tight ${compact ? 'text-[7px]' : 'text-[8px] sm:text-[8.5px]'}`}>
                Advanced Health Care System
              </div>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className={`block font-bold text-[#0B2342] leading-tight ${compact ? 'text-[9px]' : 'text-[10.5px] sm:text-[11px]'}`}>
              Health Card
            </span>
            <span
              className={`inline-block mt-0.5 px-1.5 py-[1px] rounded text-[7.5px] font-extrabold tracking-wider uppercase ${
                isDemo
                  ? 'bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D]'
                  : status === 'ACTIVE'
                    ? 'bg-[#E6F7F2] text-[#00876C] border border-[#BEE9DC]'
                    : 'bg-rose-50 text-[#DC2626] border border-rose-200'
              }`}
            >
              {isDemo ? 'DEMO' : status}
            </span>
          </div>
        </div>

        {/* Middle Photo + Identity + QR Row */}
        <div className={`flex items-center ${compact ? 'gap-2.5 my-1' : 'gap-3 sm:gap-3.5 my-1.5'}`}>
          {/* Member Photo */}
          <div
            className={`relative rounded-full overflow-hidden border-2 border-[#E6F7F2] ring-1 ring-[#00B38F]/30 bg-slate-100 shrink-0 ${
              compact ? 'w-11 h-11' : 'w-14 h-14 sm:w-16 sm:h-16'
            }`}
          >
            {photoUrl ? (
              <Image
                src={photoUrl}
                alt={isDemo ? 'Fictional demo portrait' : memberName}
                fill
                className="object-cover"
                sizes="64px"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-[#E6F7F2] text-[#0B2342]">
                <UserRound className={compact ? 'w-6 h-6' : 'w-8 h-8'} />
              </div>
            )}
          </div>

          {/* Identity Fields */}
          <div className="flex-1 min-w-0">
            <div className={`text-[#64748B] font-semibold uppercase tracking-wider leading-none ${compact ? 'text-[6.5px]' : 'text-[7.5px]'}`}>
              AHCS ID {isDemo ? '(DEMO)' : ''}
            </div>
            <div className={`font-mono font-extrabold text-[#0B2342] tracking-tight truncate mt-0.5 ${compact ? 'text-[10.5px]' : 'text-[12px] sm:text-[13px]'}`}>
              {clientId}
            </div>
            <div className={`text-[#64748B] font-semibold uppercase tracking-wider leading-none mt-1.5 ${compact ? 'text-[6.5px]' : 'text-[7.5px]'}`}>
              Name {isDemo ? '(DEMO)' : ''}
            </div>
            <div className={`font-bold text-[#0B2342] truncate mt-0.5 ${compact ? 'text-[10.5px]' : 'text-[12px] sm:text-[13px]'}`}>
              {memberName}
            </div>
            {validThru && !compact && (
              <div className="text-[7.5px] font-medium text-[#64748B] mt-1">
                {validThru}
              </div>
            )}
          </div>

          {/* QR Code */}
          <div className={`shrink-0 ${compact ? 'w-11 h-11' : 'w-14 h-14 sm:w-16 sm:h-16'}`}>
            {qrDataUrl && !isDemo ? (
              <Image
                src={qrDataUrl}
                alt="Opaque revocable AHCS card verification QR"
                width={64}
                height={64}
                unoptimized
                className="w-full h-full object-contain bg-white p-0.5 rounded-md border border-slate-200"
              />
            ) : (
              <SampleQrPattern label={isDemo ? 'DEMO' : ''} />
            )}
          </div>
        </div>

        {/* Footer Micro Line on Dark Ribbon */}
        <div className={`flex items-center justify-between text-white/95 font-medium ${compact ? 'text-[6.5px] pt-1' : 'text-[7.5px] pt-2'}`}>
          <span className="truncate">Private Health ID · Not a government ID</span>
          <span className="font-mono opacity-85 shrink-0">ahcs.in</span>
        </div>
      </div>

      {/* Specular Sheen */}
      <div className="card-sheen absolute inset-0" />
    </div>
  );
}

function CardBack({
  qrDataUrl,
  isDemo,
  compact,
}: {
  qrDataUrl: string | null;
  isDemo: boolean;
  compact?: boolean;
}) {
  return (
    <div className="relative w-full h-full rounded-[14px] overflow-hidden bg-white text-[#0B2342] shadow-id-card border border-[#D4E2EE] select-none print-cr80">
      {/* Dark Navy Top Strip matching Board 07/08 */}
      <div className={`bg-[#0B2342] text-white flex items-center justify-between px-4 ${compact ? 'h-8' : 'h-10 sm:h-11'}`}>
        <div className="flex items-center gap-2">
          <AhcsShieldMark inverted className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
          <span className={`font-bold tracking-tight ${compact ? 'text-[8.5px]' : 'text-[10px]'}`}>
            AHCS · Private Health ID
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-[8px] text-slate-300" title="NFC capability requires compatible provisioned hardware">
          <Wifi className="w-3 h-3 rotate-90 text-[#00D2A8]" />
          <span>{isDemo ? 'NFC-ready (spec)' : 'QR Verify'}</span>
        </span>
      </div>

      {/* Middle Body */}
      <div className={`relative z-10 flex items-center justify-between gap-3 ${compact ? 'px-3.5 py-2.5' : 'px-4 sm:px-5 py-3.5 sm:py-4'}`}>
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className={`font-bold text-[#0B2342] ${compact ? 'text-[9px]' : 'text-[10.5px]'}`}>
            How to use this card
          </div>
          <ul className={`space-y-1 text-[#475569] leading-snug ${compact ? 'text-[7.5px]' : 'text-[8.5px] sm:text-[9px]'}`}>
            <li className="flex items-start gap-1.5">
              <span className="w-1 h-1 rounded-full bg-[#00B38F] mt-1 shrink-0" />
              <span>Present at participating AHCS healthcare facilities.</span>
            </li>
            <li className="flex items-start gap-1.5">
              <span className="w-1 h-1 rounded-full bg-[#00B38F] mt-1 shrink-0" />
              <span>QR contains only an opaque revocable reference — zero medical data.</span>
            </li>
            <li className="flex items-start gap-1.5">
              <span className="w-1 h-1 rounded-full bg-[#00B38F] mt-1 shrink-0" />
              <span>In an emergency, call <strong>108 / 112</strong> immediately.</span>
            </li>
          </ul>

          {/* 3 Mini Pillars from Board 07 Back */}
          {!compact && (
            <div className="flex items-center gap-3 pt-1.5 border-t border-slate-100 text-[7.5px] font-semibold text-[#0B2342]">
              <span className="inline-flex items-center gap-1">
                <UserRound className="w-3 h-3 text-[#00B38F]" />
                Health identity
              </span>
              <span className="inline-flex items-center gap-1">
                <Layers className="w-3 h-3 text-[#00B38F]" />
                Care coordination
              </span>
              <span className="inline-flex items-center gap-1">
                <Leaf className="w-3 h-3 text-[#00B38F]" />
                Your choice
              </span>
            </div>
          )}
        </div>

        {/* Right QR Code */}
        <div className={`shrink-0 ${compact ? 'w-12 h-12' : 'w-16 h-16 sm:w-[70px] sm:h-[70px]'}`}>
          {qrDataUrl && !isDemo ? (
            <Image
              src={qrDataUrl}
              alt="Verify card QR"
              width={70}
              height={70}
              unoptimized
              className="w-full h-full object-contain bg-white p-0.5 rounded-md border border-slate-200"
            />
          ) : (
            <SampleQrPattern label={isDemo ? 'SAMPLE' : ''} />
          )}
        </div>
      </div>

      {/* Bottom Disclaimer Band */}
      <div className="absolute inset-x-0 bottom-0 bg-[#E6F7F2] border-t border-[#BEE9DC] py-1.5 px-3 text-center">
        <p className={`font-semibold text-[#0B2342] ${compact ? 'text-[6.8px]' : 'text-[8px]'}`}>
          Not a government or insurance card. Verify status at ahcs.in/verify
        </p>
      </div>
    </div>
  );
}

export function AhcsSmartCard({
  memberName = 'Anita Sharma',
  clientId = 'AHCS-0001-2345',
  status = 'DEMO',
  validThru,
  photoUrl = '/images/demo-avatar-female.jpg',
  qrValue = null,
  isDemo = true,
  variant = 'light',
  mode = 'flip',
  flipped: externalFlipped,
  onFlipChange,
  showToolbar = false,
  printable = false,
  compact = false,
  className = '',
}: AhcsSmartCardProps) {
  const [internalFlipped, setInternalFlipped] = useState(mode === 'back');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const isFlipped = externalFlipped !== undefined ? externalFlipped : internalFlipped;

  const toggleFlip = () => {
    const next = !isFlipped;
    if (onFlipChange) onFlipChange(next);
    else setInternalFlipped(next);
  };

  useEffect(() => {
    let active = true;
    if (qrValue && !isDemo) {
      QRCode.toDataURL(qrValue, {
        width: 240,
        margin: 1,
        color: { dark: '#0B2342', light: '#FFFFFF' },
      })
        .then((url) => {
          if (active) setQrDataUrl(url);
        })
        .catch(() => {
          if (active) setQrDataUrl(null);
        });
    } else {
      setQrDataUrl(null);
    }
    return () => {
      active = false;
    };
  }, [qrValue, isDemo]);

  if (mode === 'dual') {
    return (
      <div className={`grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 ${className}`}>
        <div className="space-y-2">
          <div className="aspect-[1.586/1] w-full max-w-[420px] mx-auto transition-transform duration-300 hover:-translate-y-1">
            <CardFront
              memberName={memberName}
              clientId={clientId}
              status={status}
              validThru={validThru}
              photoUrl={photoUrl}
              qrDataUrl={qrDataUrl}
              isDemo={isDemo}
              variant={variant}
              compact={compact}
            />
          </div>
          <p className="text-center text-xs font-medium text-[#64748B]">
            Front {isDemo ? '(DEMO)' : '(Printable)'}
          </p>
        </div>

        <div className="space-y-2">
          <div className="aspect-[1.586/1] w-full max-w-[420px] mx-auto transition-transform duration-300 hover:-translate-y-1">
            <CardBack qrDataUrl={qrDataUrl} isDemo={isDemo} compact={compact} />
          </div>
          <p className="text-center text-xs font-medium text-[#64748B]">
            Back {isDemo ? '(DEMO)' : '(Printable)'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-3 ${className}`}>
      <div
        className={`perspective-1200 w-full aspect-[1.586/1] cursor-pointer group ${
          printable ? 'print-cr80' : ''
        }`}
        onClick={mode === 'flip' ? toggleFlip : undefined}
        role={mode === 'flip' ? 'button' : undefined}
        tabIndex={mode === 'flip' ? 0 : undefined}
        onKeyDown={
          mode === 'flip'
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggleFlip();
                }
              }
            : undefined
        }
        aria-label={mode === 'flip' ? 'Click or press Enter to flip AHCS Health Card' : 'AHCS Health Card'}
      >
        <div
          className={`relative w-full h-full transform-style-3d transition-transform duration-700 ease-out ${
            isFlipped ? 'rotate-y-180' : ''
          }`}
        >
          {/* Front Face */}
          <div className="absolute inset-0 backface-hidden">
            <CardFront
              memberName={memberName}
              clientId={clientId}
              status={status}
              validThru={validThru}
              photoUrl={photoUrl}
              qrDataUrl={qrDataUrl}
              isDemo={isDemo}
              variant={variant}
              compact={compact}
            />
          </div>

          {/* Back Face */}
          <div className="absolute inset-0 backface-hidden rotate-y-180">
            <CardBack qrDataUrl={qrDataUrl} isDemo={isDemo} compact={compact} />
          </div>
        </div>
      </div>

      {showToolbar && (
        <div className="flex flex-wrap items-center justify-center gap-2 no-print">
          <div className="inline-flex items-center p-1 bg-white rounded-full border border-[#DFE7F0] shadow-subtle">
            <button
              type="button"
              onClick={() => (onFlipChange ? onFlipChange(false) : setInternalFlipped(false))}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
                !isFlipped
                  ? 'bg-[#0B2342] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#0B2342]'
              }`}
            >
              Front
            </button>
            <button
              type="button"
              onClick={() => (onFlipChange ? onFlipChange(true) : setInternalFlipped(true))}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all ${
                isFlipped
                  ? 'bg-[#0B2342] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#0B2342]'
              }`}
            >
              Back
            </button>
          </div>

          <button
            type="button"
            onClick={toggleFlip}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[#E6F7F2] text-[#0B2342] border border-[#BEE9DC] hover:bg-[#d5f0e8] transition-colors"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#00B38F]" />
            <span>Flip Card</span>
          </button>

          {!isDemo && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-white text-[#0B2342] border border-[#DFE7F0] hover:border-[#00B38F] transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-[#00B38F]" />
              <span>Print CR80</span>
            </button>
          )}
        </div>
      )}

      {!compact && isDemo && (
        <p className="text-center text-[11px] text-[#64748B] flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[#00B38F]" />
          <span>Fictional demonstration card — real cards issue only after officer approval.</span>
        </p>
      )}
    </div>
  );
}
