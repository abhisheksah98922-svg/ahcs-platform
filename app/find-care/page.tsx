'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  MapPin,
  ChevronRight,
  Building2,
  ShieldCheck,
  Info,
  Plus,
  Minus,
} from 'lucide-react';

interface ProviderRecord {
  id: string;
  name: string;
  category?: string;
  city?: string;
  state?: string;
  address?: string;
  services?: string[];
  status?: string;
}

export default function FindCarePage() {
  const [query, setQuery] = useState('');
  const [city, setCity] = useState('');
  const [providers, setProviders] = useState<ProviderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadProviders = async (searchTerm = '', selectedCity = '', selectedCategory = '') => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ status: 'VERIFIED' });
      if (searchTerm.trim()) params.set('query', searchTerm.trim());
      if (selectedCity) params.set('city', selectedCity);
      if (selectedCategory) params.set('category', selectedCategory);
      const res = await fetch(`/api/v1/providers?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load directory.');
      setProviders(Array.isArray(data.providers) ? data.providers : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to query healthcare directory.');
      setProviders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const cat = sp.get('category') || '';
    const cty = sp.get('city') || '';
    if (cty) setCity(cty);
    loadProviders('', cty, cat);
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadProviders(query, city);
  };

  return (
    <div className="bg-[#F5F8FC] min-h-screen py-10 sm:py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Header — Board 02 Directory */}
        <div>
          <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#00876C]">
            HEALTHCARE DIRECTORY
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0B2342] tracking-tight mt-1">
            Find a healthcare facility near you
          </h1>
          <p className="text-sm text-[#64748B] mt-1">
            Search verified clinics, diagnostic centres and care facilities enrolled on AHCS.
          </p>
        </div>

        {/* Search Filter Bar */}
        <form
          onSubmit={handleSearch}
          className="bg-white rounded-2xl border border-[#DFE7F0] p-3 shadow-subtle grid grid-cols-1 md:grid-cols-12 gap-3"
        >
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by service or facility (e.g., diagnostics, clinic)"
              className="w-full pl-10 pr-3 py-2.5 text-sm bg-[#F5F8FC] border border-[#DFE7F0] rounded-xl text-[#0B2342] placeholder-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
            />
          </div>
          <div className="md:col-span-4 relative">
            <MapPin className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full pl-10 pr-3 py-2.5 text-sm bg-[#F5F8FC] border border-[#DFE7F0] rounded-xl text-[#0B2342] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
            >
              <option value="">All cities</option>
              <option value="Bengaluru">Bengaluru</option>
              <option value="Delhi">Delhi NCR</option>
              <option value="Hyderabad">Hyderabad</option>
              <option value="Mumbai">Mumbai</option>
              <option value="Chennai">Chennai</option>
              <option value="Kolkata">Kolkata</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full h-full min-h-[42px] bg-[#00B38F] hover:bg-[#009E7E] text-white font-semibold text-sm rounded-xl transition-colors"
            >
              Search
            </button>
          </div>
        </form>

        {/* Results + Map Split — Board 02 Exact Composition */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Verified List */}
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0B2342]">
                Verified Facilities ({loading ? '…' : providers.length})
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#00876C]">
                <ShieldCheck className="w-3.5 h-3.5" />
                Live directory query
              </span>
            </div>

            {error && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {error}
              </div>
            )}

            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-24 rounded-2xl bg-white border border-[#DFE7F0] animate-pulse" />
                ))}
              </div>
            ) : providers.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#DFE7F0] p-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center mx-auto">
                  <Building2 className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-[#0B2342]">
                  Network Enrollment Coming Soon
                </h3>
                <p className="text-xs text-[#64748B] max-w-sm mx-auto leading-relaxed">
                  No verified healthcare facilities match this search yet. AHCS only displays providers after verifying establishment licensing and security compliance.
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-2">
                  <Link
                    href="/provider/register"
                    className="px-4 py-2 rounded-lg bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs font-semibold"
                  >
                    Register a Facility
                  </Link>
                  <Link
                    href="/network"
                    className="px-4 py-2 rounded-lg bg-[#F5F8FC] text-[#0B2342] text-xs font-semibold border border-[#DFE7F0]"
                  >
                    How Verification Works
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {providers.map((p) => (
                  <Link
                    key={p.id}
                    href={`/providers/${p.id}`}
                    className="flex items-center justify-between gap-4 bg-white rounded-2xl border border-[#DFE7F0] p-4 shadow-subtle hover:border-[#00B38F] hover:shadow-card transition-all group"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-14 h-14 rounded-xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center shrink-0">
                        <Building2 className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#0B2342] truncate group-hover:text-[#00876C]">
                          {p.name}
                        </div>
                        <div className="text-xs text-[#64748B] flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3 text-[#00B38F]" />
                          <span className="truncate">{[p.city, p.state].filter(Boolean).join(', ') || 'India'}</span>
                        </div>
                        <div className="text-[11px] text-[#475569] mt-0.5 truncate">
                          {p.category || 'Healthcare Facility'}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#94A3B8] group-hover:text-[#00B38F] shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Right Map Panel — Honest unconfigured map status */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl border border-[#DFE7F0] bg-[#EAF2EE] overflow-hidden shadow-subtle min-h-[360px] flex flex-col items-center justify-center p-8 text-center">
              {/* Subtle geometric street grid SVG backdrop matching Board 02 */}
              <svg
                className="absolute inset-0 w-full h-full opacity-55 pointer-events-none"
                viewBox="0 0 600 400"
                preserveAspectRatio="xMidYMid slice"
              >
                <rect width="600" height="400" fill="#E8F0EB" />
                <path d="M0 110 L600 180 M0 270 L600 220 M160 0 L210 400 M400 0 L360 400" stroke="#FFFFFF" strokeWidth="14" />
                <path d="M470 0 C430 120, 520 240, 440 400" stroke="#BBDDF0" strokeWidth="26" fill="none" />
                <rect x="60" y="30" width="90" height="60" rx="8" fill="#D5E8DC" />
                <rect x="240" y="250" width="100" height="75" rx="8" fill="#D5E8DC" />
              </svg>

              {/* Map UI Zoom Chrome */}
              <div className="absolute right-3 bottom-3 flex flex-col bg-white rounded-lg border border-[#DFE7F0] shadow-subtle overflow-hidden z-10">
                <span className="p-2 text-[#64748B] border-b border-[#DFE7F0]" aria-hidden="true"><Plus className="w-3.5 h-3.5" /></span>
                <span className="p-2 text-[#64748B]" aria-hidden="true"><Minus className="w-3.5 h-3.5" /></span>
              </div>

              <div className="relative z-10 bg-white/95 backdrop-blur-sm rounded-2xl border border-[#DFE7F0] shadow-card p-5 max-w-sm space-y-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#00876C] bg-[#E6F7F2] px-2.5 py-1 rounded-full">
                  <Info className="w-3.5 h-3.5" />
                  <span>Interactive Map Pending Configuration</span>
                </div>
                <h3 className="text-sm font-bold text-[#0B2342]">
                  Location Pins Activate With Map API
                </h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Real GPS facility pins display once a maps provider key (e.g. Mapbox / Google Maps) is configured and facilities complete verification.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
