/**
 * AHCS Phase 3 — Secure Capability & Feature Flag Gates (DEFAULT OFF)
 *
 * Production KYC uploads, private S3 evidence retrieval, ClamAV-gated approval,
 * and live DLT SMS OTP remain strictly OFF unless ALL required server-side
 * configuration prerequisites AND explicit opt-in flags are enabled.
 *
 * Status functions return ONLY booleans and safe enums — never secrets,
 * hosts, bucket names, credentials, or internal URLs.
 */

export function isHostedDeployment(): boolean {
  return (
    process.env.VERCEL_ENV === 'production' ||
    process.env.VERCEL_ENV === 'preview' ||
    Boolean(process.env.VERCEL)
  );
}

export function isProductionDeployment(): boolean {
  return process.env.VERCEL_ENV === 'production';
}

function isWeakSecret(val: string): boolean {
  const lower = val.toLowerCase();
  return (
    lower.includes('replace-with-') ||
    lower.includes('change-me') ||
    lower.includes('dev-secret') ||
    lower.includes('do-not-use-in-prod') ||
    lower.includes('development')
  );
}

export interface DatabaseConfigStatus {
  pooledUrlConfigured: boolean;
  directUrlConfigured: boolean;
  persistenceMode: 'postgres' | 'local_demo_or_unset';
  separatePooledAndDirect: boolean;
}

export function getDatabaseConfigStatus(): DatabaseConfigStatus {
  const pooled = process.env.DATABASE_URL?.trim() || '';
  const direct = process.env.DIRECT_URL?.trim() || '';
  const mode =
    Boolean(pooled) || process.env.AHCS_PERSISTENCE_MODE?.trim().toLowerCase() === 'postgres'
      ? 'postgres'
      : 'local_demo_or_unset';
  return {
    pooledUrlConfigured: Boolean(pooled),
    directUrlConfigured: Boolean(direct),
    persistenceMode: mode,
    separatePooledAndDirect: Boolean(pooled && direct && pooled !== direct),
  };
}

export interface S3ConfigResolved {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  sseAes256: boolean;
}

function isLoopbackHost(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return (
      u.hostname === '127.0.0.1' ||
      u.hostname === 'localhost' ||
      u.hostname === '::1' ||
      u.hostname === 'minio'
    );
  } catch {
    return false;
  }
}

export function resolveS3Config(): S3ConfigResolved | null {
  const bucket = (process.env.KYC_S3_BUCKET || process.env.S3_BUCKET || '').trim();
  const region = (process.env.KYC_S3_REGION || process.env.S3_REGION || '').trim();
  const accessKeyId = (process.env.KYC_S3_ACCESS_KEY_ID || process.env.S3_ACCESS_KEY || '').trim();
  const secretAccessKey = (process.env.KYC_S3_SECRET_ACCESS_KEY || process.env.S3_SECRET_KEY || '').trim();
  const endpointRaw = (process.env.KYC_S3_ENDPOINT || process.env.S3_ENDPOINT || '').trim();
  const forcePathStyle = (process.env.KYC_S3_FORCE_PATH_STYLE || 'false').trim().toLowerCase() === 'true';
  const sseAes256 = (process.env.KYC_S3_SSE || 'AES256').trim().toUpperCase() === 'AES256';

  if (!bucket || !region || !accessKeyId || !secretAccessKey) {
    return null;
  }

  if (endpointRaw) {
    let parsed: URL;
    try {
      parsed = new URL(endpointRaw);
    } catch {
      return null;
    }
    const allowInsecureLocal =
      !isHostedDeployment() &&
      process.env.AHCS_ALLOW_INSECURE_LOCAL_S3 === 'true' &&
      isLoopbackHost(endpointRaw);
    if (parsed.protocol !== 'https:' && !allowInsecureLocal) {
      return null;
    }
  }

  return {
    endpoint: endpointRaw || undefined,
    region,
    bucket,
    accessKeyId,
    secretAccessKey,
    forcePathStyle,
    sseAes256,
  };
}

export function isS3StorageConfigured(): boolean {
  return resolveS3Config() !== null;
}

export function isDedicatedStorageKeyConfigured(): boolean {
  const raw = process.env.KYC_STORAGE_ENCRYPTION_KEY?.trim() || '';
  return raw.length >= 32 && !isWeakSecret(raw);
}

export interface ClamavConfigResolved {
  host: string;
  port: number;
  timeoutMs: number;
  useTls: boolean;
}

export function resolveClamavConfig(): ClamavConfigResolved | null {
  const host = (process.env.CLAMAV_HOST || '').trim();
  if (!host) return null;
  // Block accidental reference to public third-party scanning services
  const lowerHost = host.toLowerCase();
  if (lowerHost.includes('virustotal') || lowerHost.includes('metadefender') || lowerHost.includes('hybrid-analysis')) {
    return null;
  }
  const port = Number(process.env.CLAMAV_PORT || '3310');
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const timeoutRaw = Number(process.env.CLAMAV_TIMEOUT_MS || '15000');
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw >= 1000 && timeoutRaw <= 60000 ? Math.floor(timeoutRaw) : 15000;
  const useTls = (process.env.CLAMAV_TLS || 'false').trim().toLowerCase() === 'true';
  return { host, port, timeoutMs, useTls };
}

export function isClamavConfigured(): boolean {
  return resolveClamavConfig() !== null;
}

export function getDltSmsProviderStatus(): {
  configured: boolean;
  provider: 'FAST2SMS_DLT' | 'TWILIO' | 'NONE';
  dltTemplateBound: boolean;
} {
  const fast2Key = (process.env.FAST2SMS_API_KEY || '').trim();
  const senderId = (process.env.FAST2SMS_SENDER_ID || '').trim();
  const templateId = (process.env.FAST2SMS_DLT_TEMPLATE_ID || '').trim();
  const entityId = (process.env.FAST2SMS_ENTITY_ID || '').trim();

  if (fast2Key && senderId && templateId && entityId) {
    return { configured: true, provider: 'FAST2SMS_DLT', dltTemplateBound: true };
  }

  const twilioSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const twilioToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const twilioFrom = (process.env.TWILIO_FROM_NUMBER || '').trim();
  if (twilioSid && twilioToken && twilioFrom) {
    return { configured: true, provider: 'TWILIO', dltTemplateBound: false };
  }

  return { configured: false, provider: 'NONE', dltTemplateBound: false };
}

export function isLegalRetentionApproved(): boolean {
  return process.env.AHCS_LEGAL_RETENTION_APPROVED === 'true';
}

export function getEvidenceRetentionDays(): number {
  const raw = Number(process.env.KYC_EVIDENCE_RETENTION_DAYS || '90');
  if (!Number.isFinite(raw) || raw < 1 || raw > 3650) return 90;
  return Math.floor(raw);
}

/**
 * DEFAULT OFF gate for real live KYC uploads/review/approval.
 * Every single prerequisite must be true simultaneously.
 */
export function isLiveKycEnabled(): boolean {
  if (process.env.AHCS_LIVE_KYC_ENABLED !== 'true') return false;
  if (!isLegalRetentionApproved()) return false;
  const db = getDatabaseConfigStatus();
  if (!db.pooledUrlConfigured) return false;
  if (!isDedicatedStorageKeyConfigured()) return false;
  if (!isS3StorageConfigured()) return false;
  if (!isClamavConfigured()) return false;
  return true;
}

/**
 * DEFAULT OFF gate for real live transactional SMS OTP sending.
 */
export function isLiveSmsOtpEnabled(): boolean {
  if (process.env.AHCS_LIVE_SMS_OTP_ENABLED !== 'true') return false;
  const sms = getDltSmsProviderStatus();
  if (!sms.configured) return false;
  // Production India SMS OTP requires DLT-bound template compliance unless explicitly Twilio non-DLT approved
  if (isProductionDeployment() && sms.provider === 'FAST2SMS_DLT' && !sms.dltTemplateBound) {
    return false;
  }
  return true;
}

export interface SystemReadinessReport {
  checkedAt: string;
  environment: 'production' | 'preview' | 'local';
  overallStatus: 'READY' | 'NOT_READY_FAIL_CLOSED';
  capabilities: {
    database: {
      status: 'CONFIGURED' | 'MISSING';
      persistenceMode: 'postgres' | 'local_demo_or_unset';
      directUrlConfigured: boolean;
      separatePooledAndDirect: boolean;
    };
    privateObjectStorage: {
      status: 'CONFIGURED' | 'MISSING';
      dedicatedEncryptionKeyConfigured: boolean;
    };
    malwareScanner: {
      status: 'CONFIGURED_PRIVATE_CLAMAV' | 'MISSING';
    };
    smsOtp: {
      status: 'READY' | 'DISABLED_BY_FLAG' | 'MISSING';
      provider: 'FAST2SMS_DLT' | 'TWILIO' | 'NONE';
      dltTemplateBound: boolean;
      featureFlagEnabled: boolean;
    };
    emailOtp: {
      status: 'CONFIGURED' | 'MISSING';
    };
    liveKycEnrollment: {
      status: 'READY' | 'DISABLED_BY_FLAG' | 'BLOCKED_MISSING_PREREQUISITES';
      featureFlagEnabled: boolean;
      legalRetentionApproved: boolean;
    };
  };
  blockers: string[];
}

export function getSystemReadinessReport(): SystemReadinessReport {
  const environment = isProductionDeployment()
    ? 'production'
    : isHostedDeployment()
      ? 'preview'
      : 'local';

  const db = getDatabaseConfigStatus();
  const s3Ok = isS3StorageConfigured();
  const keyOk = isDedicatedStorageKeyConfigured();
  const clamOk = isClamavConfigured();
  const sms = getDltSmsProviderStatus();
  const smsFlag = process.env.AHCS_LIVE_SMS_OTP_ENABLED === 'true';
  const kycFlag = process.env.AHCS_LIVE_KYC_ENABLED === 'true';
  const legalOk = isLegalRetentionApproved();
  const emailOk = Boolean(process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());

  const blockers: string[] = [];
  if (!db.pooledUrlConfigured) blockers.push('DATABASE_URL_MISSING');
  if (!db.directUrlConfigured) blockers.push('DIRECT_URL_MISSING');
  if (!s3Ok) blockers.push('PRIVATE_S3_NOT_CONFIGURED');
  if (!keyOk) blockers.push('DEDICATED_KYC_ENCRYPTION_KEY_MISSING');
  if (!clamOk) blockers.push('PRIVATE_CLAMAV_NOT_CONFIGURED');
  if (!sms.configured) blockers.push('DLT_SMS_PROVIDER_NOT_CONFIGURED');
  if (!smsFlag) blockers.push('LIVE_SMS_OTP_FLAG_OFF');
  if (!legalOk) blockers.push('LEGAL_RETENTION_APPROVAL_PENDING');
  if (!kycFlag) blockers.push('LIVE_KYC_FLAG_OFF');

  const liveKycReady = isLiveKycEnabled();
  const liveSmsReady = isLiveSmsOtpEnabled();

  return {
    checkedAt: new Date().toISOString(),
    environment,
    overallStatus: liveKycReady && liveSmsReady ? 'READY' : 'NOT_READY_FAIL_CLOSED',
    capabilities: {
      database: {
        status: db.pooledUrlConfigured ? 'CONFIGURED' : 'MISSING',
        persistenceMode: db.persistenceMode,
        directUrlConfigured: db.directUrlConfigured,
        separatePooledAndDirect: db.separatePooledAndDirect,
      },
      privateObjectStorage: {
        status: s3Ok ? 'CONFIGURED' : 'MISSING',
        dedicatedEncryptionKeyConfigured: keyOk,
      },
      malwareScanner: {
        status: clamOk ? 'CONFIGURED_PRIVATE_CLAMAV' : 'MISSING',
      },
      smsOtp: {
        status: !sms.configured ? 'MISSING' : smsFlag && liveSmsReady ? 'READY' : 'DISABLED_BY_FLAG',
        provider: sms.provider,
        dltTemplateBound: sms.dltTemplateBound,
        featureFlagEnabled: smsFlag,
      },
      emailOtp: {
        status: emailOk ? 'CONFIGURED' : 'MISSING',
      },
      liveKycEnrollment: {
        status: liveKycReady
          ? 'READY'
          : !kycFlag
            ? 'DISABLED_BY_FLAG'
            : 'BLOCKED_MISSING_PREREQUISITES',
        featureFlagEnabled: kycFlag,
        legalRetentionApproved: legalOk,
      },
    },
    blockers,
  };
}
