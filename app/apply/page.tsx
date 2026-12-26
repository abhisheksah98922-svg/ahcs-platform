'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  Globe,
  Info,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  UserCheck,
} from 'lucide-react';

type DocOption = {
  id: string;
  label: string;
  labelHi: string;
  optional: boolean;
  helper: string;
};

type Capabilities = {
  aadhaarOfflineQrAvailable: boolean;
  aadhaarOfflineQrNotice: string;
  certifiedLivenessAvailable: boolean;
  certifiedLivenessNotice: string;
  smsGatewayConfigured: boolean;
  malwareScannerConfigured: boolean;
  storageMode: string;
  pilotAgeMinimum: number;
};

type DraftState = {
  stage: string;
  fullName: string | null;
  displayCardName: string | null;
  dateOfBirth: string | null;
  city: string | null;
  state: string | null;
  pinCode: string | null;
  isAdultConfirmed: boolean;
  guardianRequired: boolean;
  optionalEmail: string | null;
  selectedDocCategory: string | null;
  docPurposeNote: string | null;
  docNumberMasked: string | null;
  hasDocumentUpload: boolean;
  documentObjectKey: string | null;
  documentScanStatus: string | null;
  hasPhotoUpload: boolean;
  photoObjectKey: string | null;
  photoCaptureSource: string | null;
  livenessVerified: boolean;
  consentIdentityVerif: boolean;
  consentPhoto: boolean;
  consentOptionalComms: boolean;
  resubmissionNote: string | null;
  rejectionReason: string | null;
  duplicateEscalated: boolean;
  lastStepCompleted: number;
  clientId: string | null;
  cardStatus: string | null;
};

type BilingualNotice = { en: string; hi: string };

const STEP_LABELS = [
  'Mobile OTP',
  'Profile (18+)',
  'ID Proof',
  'Portrait',
  'Consent',
  'Status',
];

export default function KycEnrollmentPage() {
  const [step, setStep] = useState(1);
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [authenticated, setAuthenticated] = useState(false);
  const [verifiedMobile, setVerifiedMobile] = useState('');
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [docOptions, setDocOptions] = useState<DocOption[]>([]);
  const [notices, setNotices] = useState<Record<string, BilingualNotice> | null>(null);

  // Step 1: Mobile OTP
  const [countryCode, setCountryCode] = useState('+91');
  const [mobileInput, setMobileInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [stagingDevCode, setStagingDevCode] = useState('');
  const [cooldown, setCooldown] = useState(0);

  // Step 2: Profile
  const [fullName, setFullName] = useState('');
  const [displayCardName, setDisplayCardName] = useState('');
  const [dob, setDob] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [optionalEmail, setOptionalEmail] = useState('');

  // Step 3: ONE voluntary document
  const [docCategory, setDocCategory] = useState('PASSPORT');
  const [docNumber, setDocNumber] = useState('');
  const [docPurposeNote, setDocPurposeNote] = useState('');

  // Step 4: Live Camera / Upload Portrait
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);

  // Step 5: Separate unchecked-by-default affirmative consents
  const [consentIdentity, setConsentIdentity] = useState(false);
  const [consentPhoto, setConsentPhoto] = useState(false);
  const [consentComms, setConsentComms] = useState(false);

  // Privacy Request panel
  const [privacyType, setPrivacyType] = useState<'WITHDRAW_CONSENT' | 'CORRECT_DATA' | 'DELETE_DATA'>('WITHDRAW_CONSENT');
  const [privacyReason, setPrivacyReason] = useState('');

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => () => stopCamera(), []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const applyDraftToForm = (d: DraftState) => {
    setDraft(d);
    if (d.fullName) setFullName(d.fullName);
    if (d.displayCardName) setDisplayCardName(d.displayCardName);
    if (d.dateOfBirth) setDob(d.dateOfBirth);
    if (d.city) setCity(d.city);
    if (d.state) setStateName(d.state);
    if (d.pinCode) setPinCode(d.pinCode);
    if (d.optionalEmail) setOptionalEmail(d.optionalEmail);
    if (d.selectedDocCategory) setDocCategory(d.selectedDocCategory);
    if (d.docPurposeNote) setDocPurposeNote(d.docPurposeNote);

    if (['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'GUARDIAN_REQUIRED'].includes(d.stage)) {
      setStep(6);
    } else if (d.stage === 'RESUBMISSION_REQUIRED') {
      setStep(3);
    } else if (d.hasPhotoUpload) {
      setStep(5);
    } else if (d.hasDocumentUpload) {
      setStep(4);
    } else if (d.lastStepCompleted >= 2) {
      setStep(3);
    } else {
      setStep(2);
    }
  };

  const loadDraft = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/kyc/draft');
      const data = await res.json();
      setCapabilities(data.capabilities || null);
      setDocOptions(data.docOptions || []);
      setNotices(data.notices || null);
      if (data.authenticated && data.draft) {
        setAuthenticated(true);
        setVerifiedMobile(data.user?.mobileNumber || '');
        applyDraftToForm(data.draft);
      } else {
        setAuthenticated(false);
        setStep(1);
      }
    } catch {
      setError('Unable to load enrollment status. Please refresh.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDraft();
  }, []);

  // Step 1 handlers
  const handleSendOtp = async () => {
    setError('');
    setNotice('');
    const digits = mobileInput.replace(/[^0-9]/g, '');
    if (digits.length < 10) {
      setError('Enter a valid 10-digit mobile number.');
      return;
    }
    const e164 = `${countryCode}${digits.slice(-10)}`;
    setBusy(true);
    try {
      const res = await fetch('/api/v1/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobileNumber: e164 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not send OTP.');
        return;
      }
      setOtpSent(true);
      setCooldown(60);
      setStagingDevCode(data.stagingTestMode && data.devCode ? data.devCode : '');
      setNotice(data.message || 'Verification code requested.');
    } catch {
      setError('Network error while requesting OTP.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError('');
    const digits = mobileInput.replace(/[^0-9]/g, '');
    const e164 = `${countryCode}${digits.slice(-10)}`;
    setBusy(true);
    try {
      const res = await fetch('/api/v1/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobileNumber: e164, code: otpCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid or expired OTP.');
        return;
      }
      setNotice('Mobile number verified. Continuing to profile.');
      await loadDraft();
    } catch {
      setError('Network error while verifying OTP.');
    } finally {
      setBusy(false);
    }
  };

  // Step 2 handler
  const handleSaveProfile = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await fetch('/api/v1/kyc/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'PROFILE',
          fullName,
          displayCardName,
          dateOfBirth: dob,
          city,
          state: stateName,
          pinCode,
          optionalEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not save profile.');
        return;
      }
      setDraft(data.draft);
      if (data.draft.guardianRequired) {
        setStep(6);
        setNotice('18+ pilot: Applicants under 18 are routed to manual guardian consent review.');
      } else {
        setStep(3);
        setNotice('Profile draft saved.');
      }
    } catch {
      setError('Network error saving profile.');
    } finally {
      setBusy(false);
    }
  };

  // Step 3 handlers
  const handleSaveDocMetaAndUpload = async (file: File | null) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await fetch('/api/v1/kyc/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'CONSENT',
          consentIdentityVerif: consentIdentity,
          consentPhoto,
          consentOptionalComms: consentComms,
          language: lang,
        }),
      });
      const consentData = await res.json();
      if (!res.ok) {
        setError(consentData.error || 'Could not record consent.');
        return;
      }
      setDraft(consentData.draft);
      const metaRes = await fetch('/api/v1/kyc/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'DOCUMENT_META',
          category: docCategory,
          docNumber,
          purposeNote: docPurposeNote,
        }),
      });
      const metaData = await metaRes.json();
      if (!metaRes.ok) {
        setError(metaData.error || 'Invalid document details.');
        return;
      }
      setDraft(metaData.draft);
      setDocNumber(''); // Clear full number from browser state immediately after masking!

      if (file) {
        const fd = new FormData();
        fd.append('purpose', 'IDENTITY_DOC');
        fd.append('file', file);
        const upRes = await fetch('/api/v1/kyc/upload', { method: 'POST', body: fd });
        const upData = await upRes.json();
        if (!upRes.ok) {
          setError(upData.error || 'Document upload rejected.');
          return;
        }
        setDraft(upData.draft);
        setNotice('Document encrypted and stored privately (masked reference saved).');
        setStep(4);
      } else {
        setNotice('Masked document reference saved. Please upload your document file to continue.');
      }
    } catch {
      setError('Network error uploading document.');
    } finally {
      setBusy(false);
    }
  };

  const [selectedDocFile, setSelectedDocFile] = useState<File | null>(null);

  const savePortraitConsentFirst = async (): Promise<boolean> => {
    const res = await fetch('/api/v1/kyc/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        step: 'CONSENT',
        consentIdentityVerif: consentIdentity,
        consentPhoto,
        consentOptionalComms: consentComms,
        language: lang,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not record portrait consent.');
      return false;
    }
    setDraft(data.draft);
    return true;
  };

  // Step 4 camera handlers (requires affirmative portrait consent FIRST)
  const startCamera = async () => {
    setCameraError('');
    if (!consentPhoto) {
      setCameraError('Please check the affirmative portrait photograph consent box before opening the camera.');
      return;
    }
    const ok = await savePortraitConsentFirst();
    if (!ok) return;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera API unavailable on this browser. Please use the accessible file upload below.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch {
      setCameraError('Camera permission denied or unavailable. Use the portrait file upload option below.');
    }
  };

  const captureSquarePortrait = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const size = Math.min(video.videoWidth || 480, video.videoHeight || 480);
    const sx = ((video.videoWidth || size) - size) / 2;
    const sy = ((video.videoHeight || size) - size) / 2;
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, sx, sy, size, size, 0, 0, 480, 480);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setCapturedBlob(blob);
        setCapturedPreviewUrl(URL.createObjectURL(blob));
        stopCamera();
      },
      'image/jpeg',
      0.88
    );
  };

  const uploadPortraitBlob = async (blob: Blob, source: 'CAMERA' | 'UPLOAD') => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('purpose', 'PORTRAIT_PHOTO');
      fd.append('captureSource', source);
      fd.append('file', blob, source === 'CAMERA' ? 'portrait.jpg' : 'upload-portrait.jpg');
      const res = await fetch('/api/v1/kyc/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Portrait upload failed.');
        return;
      }
      setDraft(data.draft);
      setNotice('Portrait encrypted and saved for manual reviewer comparison (not biometric liveness).');
      setStep(5);
    } catch {
      setError('Network error uploading portrait.');
    } finally {
      setBusy(false);
    }
  };

  // Step 5 submit handler
  const handleFinalSubmit = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await fetch('/api/v1/kyc/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consentIdentityVerif: consentIdentity,
          consentPhoto,
          consentOptionalComms: consentComms,
          language: lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Submission failed.');
        return;
      }
      setDraft(data.draft);
      setNotice('Application submitted for authorized human reviewer verification.');
      setStep(6);
    } catch {
      setError('Network error submitting KYC application.');
    } finally {
      setBusy(false);
    }
  };

  const handlePrivacyRequest = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await fetch('/api/v1/kyc/privacy-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestType: privacyType, reason: privacyReason }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not submit privacy request.');
        return;
      }
      setPrivacyReason('');
      setNotice(`Privacy request recorded (${privacyType}).`);
    } catch {
      setError('Network error submitting privacy request.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] bg-[#F5F8FC] flex items-center justify-center p-6">
        <div className="text-sm font-semibold text-[#0B2342]">Loading AHCS enrollment workspace...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F8FC] py-8 sm:py-12 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E6F7F2] text-[#00876C] text-[11px] font-bold uppercase tracking-wider border border-[#BEE9DC]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Private Health ID Enrollment (18+ Pilot)
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B2342] mt-2 tracking-tight">
              Verified AHCS Enrollment & KYC
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] mt-1">
              Independent private platform — not affiliated with any government portal, ABHA, or insurance scheme.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#DFE7F0] text-xs font-bold text-[#0B2342] hover:border-[#00B38F] self-start sm:self-auto"
          >
            <Globe className="w-4 h-4 text-[#00B38F]" />
            {lang === 'en' ? 'हिन्दी' : 'English'}
          </button>
        </div>

        {/* Mobile-first Progress Bar */}
        <ol className="grid grid-cols-3 sm:grid-cols-6 gap-2" aria-label="Enrollment steps">
          {STEP_LABELS.map((label, idx) => {
            const num = idx + 1;
            const active = step === num;
            const done = step > num || (draft && num <= draft.lastStepCompleted && authenticated);
            return (
              <li
                key={label}
                className={`rounded-xl px-2.5 py-2 text-center border text-[11px] font-bold transition-colors ${
                  active
                    ? 'bg-[#0B2342] text-white border-[#0B2342]'
                    : done
                      ? 'bg-[#E6F7F2] text-[#00876C] border-[#BEE9DC]'
                      : 'bg-white text-[#64748B] border-[#DFE7F0]'
                }`}
              >
                <span className="block text-[10px] opacity-80">Step {num}</span>
                <span>{label}</span>
              </li>
            );
          })}
        </ol>

        {/* Honest Environment Status Banner */}
        {capabilities && !capabilities.malwareScannerConfigured && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Synthetic Staging Mode Disclosures:</strong> Storage mode:{' '}
              <code className="font-mono">{capabilities.storageMode}</code>. Malware scanning is pending configuration. Do <strong>not</strong> upload real Aadhaar, PAN, passports, or personal photos.
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div role="status" className="p-3.5 rounded-2xl bg-[#E6F7F2] border border-[#BEE9DC] text-xs text-[#0B2342] flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#00B38F] shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {/* Main Card */}
        <div className="bg-white rounded-3xl border border-[#DFE7F0] shadow-card p-6 sm:p-8 space-y-6">
          {/* STEP 1: MOBILE OTP */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-extrabold text-[#0B2342]">Step 1: Verify Your Mobile Number</h2>
                <p className="text-xs text-[#64748B] mt-1">
                  Required 6-digit OTP verification with resend countdown and replay protection. No SMS is faked when gateways are unconfigured.
                </p>
              </div>

              <div className="flex gap-2">
                <select
                  aria-label="Country code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="w-24 rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-2.5 text-sm font-semibold text-[#0B2342]"
                >
                  <option value="+91">+91 IN</option>
                </select>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={mobileInput}
                  onChange={(e) => setMobileInput(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="10-digit mobile number"
                  className="flex-1 rounded-xl border border-[#DFE7F0] px-3.5 py-2.5 text-sm font-mono text-[#0B2342] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
                />
              </div>

              {!otpSent ? (
                <button
                  type="button"
                  disabled={busy || mobileInput.length < 10}
                  onClick={handleSendOtp}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <span>{busy ? 'Requesting...' : 'Send 6-Digit OTP'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <div className="space-y-4">
                  {stagingDevCode && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950">
                      <strong>STAGING TEST OTP (Allowlisted Synthetic Account Only):</strong>{' '}
                      <span className="font-mono font-extrabold text-sm bg-white px-2 py-0.5 rounded border border-amber-300">
                        {stagingDevCode}
                      </span>
                    </div>
                  )}
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="Enter 6-digit OTP"
                    className="w-full sm:w-56 text-center font-mono text-xl tracking-widest rounded-xl border border-[#DFE7F0] px-3 py-2.5 font-bold text-[#0B2342] focus:outline-none focus:ring-2 focus:ring-[#00B38F]"
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={busy || otpCode.length !== 6}
                      onClick={handleVerifyOtp}
                      className="px-6 py-3 rounded-xl bg-[#0B2342] hover:bg-[#14355E] disabled:opacity-40 text-white text-xs font-bold"
                    >
                      {busy ? 'Verifying...' : 'Verify OTP & Continue'}
                    </button>
                    <button
                      type="button"
                      disabled={busy || cooldown > 0}
                      onClick={handleSendOtp}
                      className="text-xs font-semibold text-[#00876C] disabled:text-[#64748B]"
                    >
                      {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: MINIMUM PROFILE (18+ PILOT) */}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-extrabold text-[#0B2342]">Step 2: Minimum Identity Profile</h2>
                <p className="text-xs text-[#64748B] mt-1">
                  Verified mobile: <strong className="font-mono text-[#0B2342]">{verifiedMobile}</strong>. No medical data is required to verify identity.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#0B2342] mb-1">Full Legal Name *</label>
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="As on selected ID proof"
                    className="w-full rounded-xl border border-[#DFE7F0] px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-[#00B38F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2342] mb-1">Displayed Card Name (Optional)</label>
                  <input
                    value={displayCardName}
                    onChange={(e) => setDisplayCardName(e.target.value)}
                    placeholder="Max 32 chars"
                    maxLength={32}
                    className="w-full rounded-xl border border-[#DFE7F0] px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-[#00B38F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2342] mb-1">Date of Birth * (18+ Pilot)</label>
                  <input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full rounded-xl border border-[#DFE7F0] px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-[#00B38F] focus:outline-none"
                  />
                  <span className="text-[11px] text-[#64748B]">Under-18 applicants are routed to manual guardian consent review.</span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2342] mb-1">Optional Email (Recovery)</label>
                  <input
                    type="email"
                    value={optionalEmail}
                    onChange={(e) => setOptionalEmail(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-[#DFE7F0] px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-[#00B38F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B2342] mb-1">City (Optional, for service matching)</label>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-[#DFE7F0] px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-[#00B38F] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-[#0B2342] mb-1">State</label>
                    <input
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="w-full rounded-xl border border-[#DFE7F0] px-3 py-2.5 text-sm focus:ring-2 focus:ring-[#00B38F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0B2342] mb-1">PIN Code</label>
                    <input
                      maxLength={6}
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value.replace(/[^0-9]/g, ''))}
                      className="w-full rounded-xl border border-[#DFE7F0] px-3 py-2.5 text-sm font-mono focus:ring-2 focus:ring-[#00B38F] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={busy || !fullName.trim() || !dob}
                onClick={handleSaveProfile}
                className="px-6 py-3 rounded-xl bg-[#0B2342] hover:bg-[#14355E] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-2"
              >
                <span>{busy ? 'Saving...' : 'Save Profile & Continue'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* STEP 3: ONE VOLUNTARY IDENTITY PROOF */}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-extrabold text-[#0B2342]">Step 3: Select ONE Permitted Identity Proof</h2>
                <p className="text-xs text-[#64748B] mt-1">
                  Only the masked reference (last 4 characters) is retained for display. Full numbers are never logged or placed on your QR card.
                </p>
              </div>

              {/* Aadhaar Honest Compliance Disclosure */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-[#DFE7F0] text-xs text-[#334E68] space-y-1">
                <div className="font-bold text-[#0B2342] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#00B38F]" />
                  <span>Aadhaar Secure QR / Offline e-KYC: Unavailable</span>
                </div>
                <p>{capabilities?.aadhaarOfflineQrNotice}</p>
                <p className="text-[11px] text-[#64748B]">
                  No full Aadhaar number, unmasked copy, fingerprint/iris biometric, or Aadhaar OTP is collected. References:{' '}
                  <a href="https://uidai.gov.in/en/aadhaar-act" target="_blank" rel="noreferrer" className="underline text-[#00876C]">
                    UIDAI Aadhaar Act
                  </a>{' '}
                  ·{' '}
                  <a href="https://uidai.gov.in/en/aadhaar-paperless-offline-e-kyc" target="_blank" rel="noreferrer" className="underline text-[#00876C]">
                    Offline e-KYC Framework
                  </a>
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {docOptions.map((opt) => (
                  <label
                    key={opt.id}
                    className={`cursor-pointer rounded-xl border p-3.5 flex items-start gap-2.5 text-xs transition-colors ${
                      docCategory === opt.id
                        ? 'border-[#00B38F] bg-[#E6F7F2]/60'
                        : 'border-[#DFE7F0] bg-white hover:border-[#00B38F]/50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="docCategory"
                      checked={docCategory === opt.id}
                      onChange={() => setDocCategory(opt.id)}
                      className="mt-0.5 accent-[#00B38F]"
                    />
                    <div>
                      <div className="font-bold text-[#0B2342]">
                        {lang === 'hi' ? opt.labelHi : opt.label}
                      </div>
                      <div className="text-[11px] text-[#64748B]">{opt.helper}</div>
                    </div>
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#0B2342] mb-1">
                    Document Reference Number * (synthetic in staging)
                  </label>
                  <input
                    value={docNumber}
                    onChange={(e) => setDocNumber(e.target.value)}
                    placeholder="e.g. Z9999999 (synthetic)"
                    className="w-full rounded-xl border border-[#DFE7F0] px-3.5 py-2.5 text-sm font-mono focus:ring-2 focus:ring-[#00B38F] focus:outline-none"
                  />
                  {draft?.docNumberMasked && (
                    <span className="text-[11px] text-[#00876C] font-semibold mt-1 block">
                      Saved masked reference: {draft.docNumberMasked}
                    </span>
                  )}
                </div>
                {docCategory === 'PAN_OPTIONAL' && (
                  <div>
                    <label className="block text-xs font-bold text-[#0B2342] mb-1">
                      Documented Purpose for Optional PAN *
                    </label>
                    <input
                      value={docPurposeNote}
                      onChange={(e) => setDocPurposeNote(e.target.value)}
                      placeholder="Explain why PAN is voluntarily provided"
                      className="w-full rounded-xl border border-[#DFE7F0] px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-[#00B38F] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="rounded-2xl border-2 border-dashed border-[#DFE7F0] bg-[#F5F8FC] p-5 text-center space-y-2">
                <UploadCloud className="w-7 h-7 text-[#00B38F] mx-auto" />
                <div className="text-xs font-bold text-[#0B2342]">
                  Upload Document File (JPEG, PNG, or PDF — max 5 MB)
                </div>
                <input
                  type="file"
                  accept="image/jpeg,image/png,application/pdf"
                  onChange={(e) => setSelectedDocFile(e.target.files?.[0] || null)}
                  className="text-xs mx-auto block"
                />
                {selectedDocFile && (
                  <p className="text-[11px] text-[#00876C] font-semibold">Selected: {selectedDocFile.name}</p>
                )}
                {draft?.hasDocumentUpload && (
                  <p className="text-[11px] text-[#00876C] font-semibold">
                    Encrypted copy on file (scan status: {draft.documentScanStatus || 'PENDING'})
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2.5 rounded-xl bg-white border border-[#DFE7F0] text-xs font-bold text-[#0B2342] inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#E6F7F2]/60 border border-[#BEE9DC] text-[11px] text-[#0B2342] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentIdentity}
                    onChange={(e) => setConsentIdentity(e.target.checked)}
                    className="mt-0.5 accent-[#00B38F]"
                  />
                  <span>
                    <strong>Consent Required Before Upload:</strong> {notices?.identityVerification?.[lang]}
                  </span>
                </label>

                <button
                  type="button"
                  disabled={busy || !consentIdentity || (!docNumber.trim() && !draft?.docNumberMasked) || (!selectedDocFile && !draft?.hasDocumentUpload)}
                  onClick={() => handleSaveDocMetaAndUpload(selectedDocFile)}
                  className="px-6 py-2.5 rounded-xl bg-[#0B2342] hover:bg-[#14355E] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-2"
                >
                  <span>{busy ? 'Encrypting & Uploading...' : 'Save Document & Continue'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: LIVE CAMERA / UPLOAD PORTRAIT */}
          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-extrabold text-[#0B2342]">Step 4: Member Portrait Capture or Upload</h2>
                <p className="text-xs text-[#64748B] mt-1">
                  {capabilities?.certifiedLivenessNotice}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-[#DFE7F0] bg-[#F5F8FC] p-4 space-y-3">
                  <div className="text-xs font-bold text-[#0B2342] flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-[#00B38F]" />
                    <span>Front Camera Capture (Manual Review Only)</span>
                  </div>

                  {cameraError && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950">
                      {cameraError}
                    </div>
                  )}

                  <div className="relative aspect-square rounded-xl bg-[#0B2342] overflow-hidden flex items-center justify-center">
                    {cameraActive ? (
                      <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                    ) : capturedPreviewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={capturedPreviewUrl} alt="Portrait crop preview" className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-center text-slate-300 text-xs px-4">
                        No camera active. Click &ldquo;Open Front Camera&rdquo; or use the accessible upload fallback.
                      </div>
                    )}
                  </div>
                  <canvas ref={canvasRef} className="hidden" />

                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#E6F7F2]/60 border border-[#BEE9DC] text-[11px] text-[#0B2342] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentPhoto}
                      onChange={(e) => setConsentPhoto(e.target.checked)}
                      className="mt-0.5 accent-[#00B38F]"
                    />
                    <span>
                      <strong>Consent Required Before Camera/Upload:</strong> {notices?.portraitCapture?.[lang]}
                    </span>
                  </label>

                  <div className="flex flex-wrap gap-2">
                    {!cameraActive ? (
                      <button
                        type="button"
                        disabled={!consentPhoto}
                        onClick={startCamera}
                        className="px-4 py-2 rounded-xl bg-[#0B2342] disabled:opacity-40 text-white text-xs font-bold"
                      >
                        {capturedPreviewUrl ? 'Retake with Camera' : 'Open Front Camera'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={captureSquarePortrait}
                        className="px-4 py-2 rounded-xl bg-[#00B38F] text-white text-xs font-bold"
                      >
                        Capture Square Portrait
                      </button>
                    )}
                    {capturedBlob && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => uploadPortraitBlob(capturedBlob, 'CAMERA')}
                        className="px-4 py-2 rounded-xl bg-[#00B38F] text-white text-xs font-bold"
                      >
                        {busy ? 'Encrypting...' : 'Save Captured Portrait'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-[#DFE7F0] bg-white p-4 space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-[#0B2342]">Accessible Upload Fallback</div>
                    <p className="text-[11px] text-[#64748B]">
                      If camera access is unavailable or denied, upload a plain JPEG or PNG portrait (max 2 MB). Signature-checked and encrypted before storage.
                    </p>
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) uploadPortraitBlob(f, 'UPLOAD');
                      }}
                      className="text-xs block pt-2"
                    />
                    {draft?.hasPhotoUpload && (
                      <div className="p-2.5 rounded-xl bg-[#E6F7F2] border border-[#BEE9DC] text-[11px] text-[#00876C] font-bold">
                        Encrypted portrait on file ({draft.photoCaptureSource || 'UPLOAD'}). Certified liveness: Not active.
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-3 pt-4">
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="px-4 py-2 rounded-xl bg-[#F5F8FC] border border-[#DFE7F0] text-xs font-bold text-[#0B2342]"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={!draft?.hasPhotoUpload}
                      onClick={() => setStep(5)}
                      className="px-5 py-2 rounded-xl bg-[#0B2342] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      Continue to Consent <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: BILINGUAL CONSENTS (UNCHECKED BY DEFAULT) */}
          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-extrabold text-[#0B2342]">
                  {lang === 'hi' ? 'चरण 5: सहमति और डेटा उपयोग सूचना' : 'Step 5: Consent & Plain-Language Data Notice'}
                </h2>
                <p className="text-xs text-[#64748B] mt-1">
                  {notices?.retention?.[lang]}
                </p>
              </div>

              <div className="space-y-3">
                <label className="flex items-start gap-3 p-4 rounded-2xl border border-[#DFE7F0] bg-[#F5F8FC] cursor-pointer text-xs text-[#0B2342]">
                  <input
                    type="checkbox"
                    checked={consentIdentity}
                    onChange={(e) => setConsentIdentity(e.target.checked)}
                    className="mt-0.5 accent-[#00B38F]"
                  />
                  <span>
                    <strong className="block mb-0.5">Required — Identity Verification Consent</strong>
                    {notices?.identityVerification?.[lang]}
                  </span>
                </label>

                <label className="flex items-start gap-3 p-4 rounded-2xl border border-[#DFE7F0] bg-[#F5F8FC] cursor-pointer text-xs text-[#0B2342]">
                  <input
                    type="checkbox"
                    checked={consentPhoto}
                    onChange={(e) => setConsentPhoto(e.target.checked)}
                    className="mt-0.5 accent-[#00B38F]"
                  />
                  <span>
                    <strong className="block mb-0.5">Required — Portrait Photograph Consent</strong>
                    {notices?.portraitCapture?.[lang]}
                  </span>
                </label>

                <label className="flex items-start gap-3 p-4 rounded-2xl border border-[#DFE7F0] bg-white cursor-pointer text-xs text-[#334E68]">
                  <input
                    type="checkbox"
                    checked={consentComms}
                    onChange={(e) => setConsentComms(e.target.checked)}
                    className="mt-0.5 accent-[#00B38F]"
                  />
                  <span>
                    <strong className="block mb-0.5 text-[#0B2342]">Optional — Communications</strong>
                    {notices?.optionalComms?.[lang]}
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="px-4 py-2.5 rounded-xl bg-white border border-[#DFE7F0] text-xs font-bold text-[#0B2342]"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={busy || !consentIdentity || !consentPhoto}
                  onClick={handleFinalSubmit}
                  className="px-6 py-2.5 rounded-xl bg-[#00B38F] hover:bg-[#009E7E] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-2"
                >
                  <FileCheck2 className="w-4 h-4" />
                  <span>{busy ? 'Submitting...' : 'Submit for Human Review'}</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 6: STATUS TIMELINE & PRIVACY RIGHTS */}
          {step === 6 && draft && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-[#0B2342]">Step 6: Verification Status Timeline</h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Current Stage:{' '}
                    <span className="font-mono font-bold text-[#0B2342]">{draft.stage}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadDraft}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5F8FC] border border-[#DFE7F0] text-xs font-bold text-[#0B2342]"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh Status
                </button>
              </div>

              {draft.stage === 'GUARDIAN_REQUIRED' && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  <strong>18+ Pilot Gate:</strong> Applicants under 18 require a verifiable guardian consent workflow and cannot be auto-approved.
                </div>
              )}
              {draft.stage === 'RESUBMISSION_REQUIRED' && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
                  <div>
                    <strong>Resubmission Requested:</strong> {draft.resubmissionNote}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="px-4 py-1.5 rounded-lg bg-[#0B2342] text-white font-bold"
                  >
                    Update Document / Portrait
                  </button>
                </div>
              )}
              {draft.stage === 'REJECTED' && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-900">
                  <strong>Application Rejected:</strong> {draft.rejectionReason}
                </div>
              )}
              {draft.stage === 'APPROVED' && (
                <div className="p-5 rounded-2xl bg-[#E6F7F2] border border-[#BEE9DC] space-y-3 text-xs text-[#0B2342]">
                  <div className="font-extrabold text-sm flex items-center gap-2 text-[#00876C]">
                    <UserCheck className="w-5 h-5" /> Approved by Authorized Reviewer
                  </div>
                  <div>
                    Permanent Client ID:{' '}
                    <span className="font-mono font-bold">{draft.clientId}</span> · Card Status:{' '}
                    <span className="font-mono font-bold">{draft.cardStatus}</span>
                  </div>
                  <Link
                    href="/dashboard/card"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B2342] text-white font-bold"
                  >
                    <CreditCard className="w-4 h-4 text-[#00D2A8]" /> Open My Smart Health Card
                  </Link>
                </div>
              )}

              {/* Privacy Controls */}
              <div className="pt-4 border-t border-[#DFE7F0] space-y-3">
                <h3 className="text-sm font-extrabold text-[#0B2342] flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4 text-[#00B38F]" /> Privacy & Data Rights Request
                </h3>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={privacyType}
                    onChange={(e) => setPrivacyType(e.target.value as any)}
                    className="rounded-xl border border-[#DFE7F0] px-3 py-2 text-xs font-semibold text-[#0B2342]"
                  >
                    <option value="WITHDRAW_CONSENT">Withdraw Consent</option>
                    <option value="CORRECT_DATA">Request Data Correction</option>
                    <option value="DELETE_DATA">Request Data Deletion</option>
                  </select>
                  <input
                    value={privacyReason}
                    onChange={(e) => setPrivacyReason(e.target.value)}
                    placeholder="Optional note / reason"
                    className="flex-1 rounded-xl border border-[#DFE7F0] px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePrivacyRequest}
                    className="px-4 py-2 rounded-xl bg-[#0B2342] text-white text-xs font-bold"
                  >
                    Submit Request
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
