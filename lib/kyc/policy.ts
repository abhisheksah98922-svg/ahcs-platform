import { PersistentDatabaseError } from '@/lib/db/mode';
import {
  getDltSmsProviderStatus,
  isClamavConfigured,
  isLiveKycEnabled,
  isLiveSmsOtpEnabled,
  isS3StorageConfigured,
} from '@/lib/config/capabilities';

export type KycStageValue =
  | 'DRAFT'
  | 'OTP_VERIFIED'
  | 'PROFILE_COMPLETE'
  | 'DOCUMENT_PENDING'
  | 'PHOTO_PENDING'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'RESUBMISSION_REQUIRED'
  | 'GUARDIAN_REQUIRED'
  | 'APPROVED'
  | 'REJECTED';

export type EnrollmentDocCategoryValue =
  | 'PASSPORT'
  | 'DRIVING_LICENCE'
  | 'VOTER_ID'
  | 'OTHER_GOVT_ID'
  | 'PAN_OPTIONAL';

export const CONSENT_NOTICE_VERSION = '2026-12-v1';
export const RETENTION_POLICY_VERSION = '2026-12-draft-v1';

/**
 * Explicit allowed KYC stage transitions. Prevents tampered jumps such as
 * DRAFT -> APPROVED or REJECTED -> APPROVED directly.
 */
export const ALLOWED_KYC_TRANSITIONS: Record<KycStageValue, KycStageValue[]> = {
  DRAFT: ['OTP_VERIFIED'],
  OTP_VERIFIED: ['PROFILE_COMPLETE', 'GUARDIAN_REQUIRED'],
  PROFILE_COMPLETE: ['DOCUMENT_PENDING', 'GUARDIAN_REQUIRED', 'PROFILE_COMPLETE'],
  DOCUMENT_PENDING: ['PHOTO_PENDING', 'PROFILE_COMPLETE', 'DOCUMENT_PENDING'],
  PHOTO_PENDING: ['SUBMITTED', 'DOCUMENT_PENDING', 'PHOTO_PENDING'],
  GUARDIAN_REQUIRED: ['RESUBMISSION_REQUIRED', 'REJECTED'],
  SUBMITTED: ['UNDER_REVIEW', 'RESUBMISSION_REQUIRED', 'APPROVED', 'REJECTED'],
  UNDER_REVIEW: ['RESUBMISSION_REQUIRED', 'APPROVED', 'REJECTED'],
  RESUBMISSION_REQUIRED: ['PROFILE_COMPLETE', 'DOCUMENT_PENDING', 'PHOTO_PENDING', 'SUBMITTED'],
  APPROVED: [],
  REJECTED: [],
};

export function assertValidKycTransition(from: KycStageValue, to: KycStageValue): void {
  const allowed = ALLOWED_KYC_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    throw new PersistentDatabaseError(
      `Invalid KYC state transition from ${from} to ${to}.`,
      409,
      'INVALID_KYC_TRANSITION'
    );
  }
}

export function normalizeMobileE164(raw: string, countryCode = '+91'): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digitsOnly = trimmed.replace(/[^0-9]/g, '');
  if (trimmed.startsWith('+')) {
    if (digitsOnly.length < 10 || digitsOnly.length > 15) return null;
    return `+${digitsOnly}`;
  }
  const cc = countryCode.replace(/[^0-9]/g, '') || '91';
  if (cc === '91' && digitsOnly.length === 10 && /^[6-9]/.test(digitsOnly)) {
    return `+91${digitsOnly}`;
  }
  if (cc === '91' && digitsOnly.length === 10 && digitsOnly.startsWith('90000')) {
    return `+91${digitsOnly}`; // Allow synthetic staging test range
  }
  if (digitsOnly.length === 10) {
    return `+${cc}${digitsOnly}`;
  }
  return null;
}

export function computeAgeYears(dobIso: string, now = new Date()): number | null {
  const dob = new Date(dobIso);
  if (Number.isNaN(dob.getTime())) return null;
  if (dob.getTime() > now.getTime()) return null;
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  return age;
}

export interface AllowedDocOption {
  id: EnrollmentDocCategoryValue;
  label: string;
  labelHi: string;
  optional: boolean;
  helper: string;
}

export const ALLOWED_DOC_OPTIONS: readonly AllowedDocOption[] = [
  {
    id: 'PASSPORT',
    label: 'Indian Passport',
    labelHi: 'भारतीय पासपोर्ट',
    optional: false,
    helper: 'Masked reference stored; original encrypted for authorized reviewer check only.',
  },
  {
    id: 'DRIVING_LICENCE',
    label: 'Driving Licence',
    labelHi: 'ड्राइविंग लाइसेंस',
    optional: false,
    helper: 'State/MoRTH licence number (masked after submission).',
  },
  {
    id: 'VOTER_ID',
    label: 'Voter ID (EPIC)',
    labelHi: 'मतदाता पहचान पत्र (EPIC)',
    optional: false,
    helper: 'Alternative government photo identity proof.',
  },
  {
    id: 'OTHER_GOVT_ID',
    label: 'Other Permitted Government Proof',
    labelHi: 'अन्य अनुमत सरकारी पहचान प्रमाण',
    optional: false,
    helper: 'Any non-Aadhaar permitted government photo ID.',
  },
  {
    id: 'PAN_OPTIONAL',
    label: 'PAN Card (Optional — not mandated)',
    labelHi: 'पैन कार्ड (वैकल्पिक — अनिवार्य नहीं)',
    optional: true,
    helper: 'Optional only where a documented purpose applies; never required for enrollment.',
  },
];

const VALID_DOC_CATEGORIES = new Set<string>(ALLOWED_DOC_OPTIONS.map((o) => o.id));

/**
 * Validates identity document selection & number strictly enforcing:
 * - NO full Aadhaar number collection (12-digit numeric Aadhaar-like patterns rejected!)
 * - NO unmasked Aadhaar copy, fingerprint/iris, or Aadhaar OTP claims
 * - PAN optional with documented purpose
 */
export function validateIdentityDocumentInput(input: {
  category: string;
  docNumber: string;
  purposeNote?: string;
}): {
  category: EnrollmentDocCategoryValue;
  masked: string;
  normalized: string;
  purposeNote: string | null;
} {
  const cat = (input.category || '').trim().toUpperCase();
  const rawNum = (input.docNumber || '').trim();

  if (cat.includes('AADHAAR') || cat.includes('UIDAI')) {
    throw new PersistentDatabaseError(
      'Full Aadhaar number collection is disabled. Aadhaar Paperless Offline e-KYC / Secure QR is currently unavailable pending authorized compliant integration. Please select Passport, Driving Licence, Voter ID, or another permitted proof.',
      400,
      'AADHAAR_FULL_NUMBER_FORBIDDEN'
    );
  }

  if (!VALID_DOC_CATEGORIES.has(cat)) {
    throw new PersistentDatabaseError(
      'Please select ONE valid permitted identity document (Passport, Driving Licence, Voter ID, Other Govt ID, or optional PAN).',
      400,
      'INVALID_DOC_CATEGORY'
    );
  }

  const normalized = rawNum.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normalized.length < 5 || normalized.length > 20) {
    throw new PersistentDatabaseError(
      'Document reference number must be between 5 and 20 alphanumeric characters.',
      400,
      'INVALID_DOC_NUMBER'
    );
  }

  // Block raw 12-digit numeric Aadhaar-shaped numbers submitted under OTHER_GOVT_ID
  if (/^\d{12}$/.test(normalized) && cat !== 'DRIVING_LICENCE') {
    throw new PersistentDatabaseError(
      '12-digit Aadhaar numbers cannot be accepted. Please use a non-Aadhaar permitted proof or wait for authorized Offline e-KYC.',
      400,
      'AADHAAR_SHAPED_NUMBER_BLOCKED'
    );
  }

  const purposeNote = input.purposeNote?.trim() || null;
  if (cat === 'PAN_OPTIONAL' && !purposeNote) {
    throw new PersistentDatabaseError(
      'PAN is optional and requires a brief documented purpose note when selected.',
      400,
      'PAN_PURPOSE_REQUIRED'
    );
  }

  const last4 = normalized.slice(-4);
  const masked = `XXXX-XXXX-${last4}`;

  return {
    category: cat as EnrollmentDocCategoryValue,
    masked,
    normalized,
    purposeNote,
  };
}

export function getKycCapabilityFlags() {
  const isProd = process.env.VERCEL_ENV === 'production';
  const liveKyc = isLiveKycEnabled();
  const s3Configured = isS3StorageConfigured();
  const clamavConfigured = isClamavConfigured();
  const smsStatus = getDltSmsProviderStatus();
  const fixtureEnabled =
    !isProd &&
    !process.env.VERCEL &&
    (process.env.AHCS_KYC_FIXTURE_ENABLED === 'true' || process.env.NODE_ENV === 'test');
  return {
    aadhaarOfflineQrAvailable: false,
    aadhaarOfflineQrNotice:
      'Unavailable pending compliant authorized verification and explicit consent (UIDAI Aadhaar Act / offline e-KYC framework). Use Passport, Driving Licence, Voter ID, or another permitted proof.',
    certifiedLivenessAvailable: false,
    certifiedLivenessNotice:
      'Live camera capture is for manual human reviewer comparison only. Certified biometric liveness and automated face-matching are disabled pending an authorized provider and explicit consent.',
    smsGatewayConfigured: smsStatus.configured && isLiveSmsOtpEnabled(),
    smsProvider: smsStatus.provider,
    smsDltBound: smsStatus.dltTemplateBound,
    emailGatewayConfigured: Boolean(process.env.SMTP_USER && process.env.SMTP_PASS),
    malwareScannerConfigured: clamavConfigured,
    privateBucketConfigured: s3Configured,
    liveKycEnabled: liveKyc,
    storageMode: liveKyc
      ? 's3_private_clamav_gated'
      : isProd
        ? 'unavailable_fail_closed'
        : fixtureEnabled
          ? 'local_isolated_encrypted_fixture'
          : 'fixture_disabled_fail_closed',
    pilotAgeMinimum: 18,
  };
}

export const BILINGUAL_CONSENT_NOTICES = {
  identityVerification: {
    en: 'I explicitly consent to AHCS collecting and masking my selected identity document reference solely for private AHCS identity verification by an authorized human reviewer. I understand AHCS is not a government portal, ABHA/Aadhaar replacement, or insurance plan.',
    hi: 'मैं स्पष्ट सहमति देता/देती हूँ कि AHCS मेरे चुने हुए पहचान दस्तावेज़ के संदर्भ को केवल अधिकृत मानव समीक्षक द्वारा निजी AHCS पहचान सत्यापन के लिए एकत्र और मास्क करेगा। मैं समझता/समझती हूँ कि AHCS कोई सरकारी पोर्टल, ABHA/आधार विकल्प या बीमा योजना नहीं है।',
  },
  portraitCapture: {
    en: 'I explicitly consent to AHCS encrypting and storing my portrait photograph for my Smart Health Card and manual reviewer photo-to-document comparison. This is NOT certified biometric liveness or automated face matching, and no biometric template is created.',
    hi: 'मैं अपने स्मार्ट हेल्थ कार्ड और मानव समीक्षक द्वारा दस्तावेज़ मिलान के लिए अपनी फ़ोटो को एन्क्रिप्ट कर सुरक्षित रखने की स्पष्ट सहमति देता/देती हूँ। यह प्रमाणित बायोमेट्रिक लाइवनेस या स्वचालित फेस-मैचिंग नहीं है, और कोई बायोमेट्रिक टेम्प्लेट नहीं बनाया जाता है।',
  },
  optionalComms: {
    en: 'Optional: Send me non-essential AHCS service updates and reminders via SMS or email.',
    hi: 'वैकल्पिक: मुझे SMS या ईमेल के माध्यम से गैर-अनिवार्य AHCS सेवा अपडेट और रिमाइंडर भेजें।',
  },
  retention: {
    en: 'Retention (draft policy pending legal review): Raw uploaded evidence is retained encrypted only for active verification review and documented audit retention, and can be subject to withdrawal, correction, or deletion requests from your account at any time.',
    hi: 'डेटा संग्रहण (विधिक समीक्षा लंबित ड्राफ़्ट नीति): अपलोड किए गए साक्ष्य केवल सत्यापन समीक्षा और ऑडिट आवश्यकता तक एन्क्रिप्टेड रूप में रखे जाते हैं। आप किसी भी समय सहमति वापस लेने, सुधार या डेटा हटाने का अनुरोध कर सकते हैं।',
  },
};
