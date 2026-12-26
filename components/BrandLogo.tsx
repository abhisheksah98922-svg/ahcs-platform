import React from 'react';
import Link from 'next/link';

export interface BrandLogoProps {
  variant?: 'light' | 'dark' | 'compact';
  showTagline?: boolean;
  href?: string;
  className?: string;
}

export function AhcsShieldMark({
  inverted = false,
  className = 'w-9 h-9',
}: {
  inverted?: boolean;
  className?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M21 6.5L5.5 11.2C4.6 11.5 4 12.3 4 13.2V24.6C4 35.1 11.2 42.3 21 46.2C30.8 42.3 38 35.1 38 24.6V13.2C38 12.3 37.4 11.5 36.5 11.2L21 6.5Z"
        fill={inverted ? '#FFFFFF' : '#0B2342'}
      />
      <rect
        x="17.8"
        y="17"
        width="6.4"
        height="17"
        rx="1.2"
        fill={inverted ? '#0B2342' : '#FFFFFF'}
      />
      <rect
        x="12.5"
        y="22.3"
        width="17"
        height="6.4"
        rx="1.2"
        fill={inverted ? '#0B2342' : '#FFFFFF'}
      />
      <rect x="28.5" y="5" width="7" height="7" rx="1.3" fill="#00B38F" />
      <rect x="37" y="1.5" width="5.5" height="5.5" rx="1" fill="#36C5D8" />
      <rect x="37.2" y="9.2" width="4.8" height="4.8" rx="0.9" fill="#00D2A8" />
    </svg>
  );
}

export function BrandLogo({
  variant = 'light',
  showTagline = true,
  href = '/',
  className = '',
}: BrandLogoProps) {
  const isDark = variant === 'dark';
  const isCompact = variant === 'compact';

  const content = (
    <span className={`inline-flex items-center gap-2.5 group select-none ${className}`}>
      <AhcsShieldMark
        inverted={isDark}
        className={isCompact ? 'w-8 h-8 shrink-0' : 'w-9 h-9 shrink-0'}
      />
      <span
        className={`text-[22px] sm:text-[24px] font-extrabold tracking-tight leading-none ${
          isDark ? 'text-white' : 'text-[#0B2342]'
        }`}
      >
        AHCS
      </span>
      {showTagline && !isCompact && (
        <>
          <span
            className={`hidden sm:inline-block h-6 w-px ${
              isDark ? 'bg-white/25' : 'bg-slate-300'
            }`}
            aria-hidden="true"
          />
          <span
            className={`hidden sm:inline-block text-[11.5px] font-medium leading-tight whitespace-nowrap ${
              isDark ? 'text-slate-200' : 'text-[#0B2342]/90'
            }`}
          >
            Advanced Health Care System
          </span>
        </>
      )}
    </span>
  );

  if (!href) return content;

  return (
    <Link
      href={href}
      aria-label="AHCS — Advanced Health Care System Home"
      className="inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00B38F] rounded-lg"
    >
      {content}
    </Link>
  );
}
