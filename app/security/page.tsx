'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Laptop,
  LogOut,
  Lock,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ChevronLeft,
} from 'lucide-react';

interface ActiveSession {
  id: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

interface AuditEvent {
  id: string;
  action: string;
  targetResource: string;
  createdAt: string;
  ipAddress?: string | null;
}

export default function SecurityCenterPage() {
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [recentActivity, setRecentActivity] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [unauthorized, setUnauthorized] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchSecurityData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/security/sessions');
      if (res.status === 401 || res.status === 403) {
        setUnauthorized(true);
        return;
      }
      const data = await res.json();
      if (res.ok && data.success) {
        setUnauthorized(false);
        setSessions(data.sessions || []);
        setRecentActivity(data.recentActivity || []);
      }
    } catch {
      setNotification({ type: 'error', message: 'Failed to load session information.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSecurityData();
  }, []);

  const handleLogoutAllOther = async () => {
    setActionLoading(true);
    setNotification(null);
    try {
      const res = await fetch('/api/v1/security/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'LOGOUT_ALL_OTHER' }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setNotification({ type: 'success', message: data.message });
        await fetchSecurityData();
      } else {
        setNotification({ type: 'error', message: data.error || 'Failed to revoke other sessions.' });
      }
    } catch {
      setNotification({ type: 'error', message: 'Network error revoking sessions.' });
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] bg-[#F5F8FC] flex items-center justify-center p-6">
        <div className="text-xs text-[#64748B]">Checking session authorization…</div>
      </div>
    );
  }

  if (unauthorized) {
    return (
      <div className="min-h-[70vh] bg-[#F5F8FC] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#DFE7F0] p-8 text-center shadow-card space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F7F2] text-[#00B38F] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-extrabold text-[#0B2342]">Sign In Required</h1>
          <p className="text-xs text-[#64748B] leading-relaxed">
            Session management and activity logs are restricted to authenticated account holders. Sign in to review or revoke your active devices.
          </p>
          <div className="space-y-2.5 pt-2">
            <Link
              href="/login"
              className="block w-full py-2.5 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] text-white text-xs font-bold"
            >
              Member Sign In
            </Link>
            <Link
              href="/privacy"
              className="block w-full py-2 rounded-xl bg-[#F5F8FC] text-[#0B2342] text-xs font-semibold border border-[#DFE7F0]"
            >
              Read Privacy Policy
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F8FC] pb-20">
      <div className="bg-[#0B2342] text-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
          <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white mb-3">
            <ChevronLeft className="w-4 h-4" /> Back to Dashboard
          </Link>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold">Security &amp; Session Center</h1>
              <p className="text-xs text-slate-300 mt-1">
                Review authenticated devices and recent account activity.
              </p>
            </div>
            <button
              onClick={fetchSecurityData}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold border border-white/20"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 mt-8 space-y-6">
        {notification && (
          <div
            className={`p-4 rounded-2xl text-xs font-medium flex items-center gap-2.5 border ${
              notification.type === 'success'
                ? 'bg-[#E6F7F2] text-[#0B2342] border-[#BEE9DC]'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#00B38F]" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-[#DC2626]" />
            )}
            <span>{notification.message}</span>
          </div>
        )}

        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#DFE7F0] shadow-subtle space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#DFE7F0] pb-4">
            <h2 className="text-base font-bold text-[#0B2342] flex items-center gap-2">
              <Laptop className="w-5 h-5 text-[#00B38F]" />
              Active Sessions ({sessions.length})
            </h2>
            {sessions.length > 1 && (
              <button
                onClick={handleLogoutAllOther}
                disabled={actionLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-[#DC2626] border border-rose-200 text-xs font-bold"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out Other Devices
              </button>
            )}
          </div>
          <div className="space-y-3">
            {sessions.map((s) => (
              <div key={s.id} className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#DFE7F0] flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-[#0B2342] truncate">{s.userAgent || 'Browser session'}</div>
                  <div className="text-[#64748B] mt-0.5">{s.ipAddress || 'Unknown IP'}</div>
                </div>
                {s.isCurrent && (
                  <span className="px-2.5 py-1 rounded-full bg-[#E6F7F2] text-[#00876C] font-bold border border-[#BEE9DC] shrink-0">
                    Current
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#DFE7F0] shadow-subtle space-y-4">
          <h2 className="text-base font-bold text-[#0B2342] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#00B38F]" />
            Recent Account Activity
          </h2>
          {recentActivity.length === 0 ? (
            <p className="text-xs text-[#64748B]">No recent audit events recorded.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {recentActivity.map((ev) => (
                <div key={ev.id} className="p-3 rounded-xl bg-[#F5F8FC] border border-[#DFE7F0] flex items-center justify-between">
                  <span className="font-mono font-semibold text-[#0B2342]">{ev.action}</span>
                  <span className="text-[#64748B]">{new Date(ev.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
