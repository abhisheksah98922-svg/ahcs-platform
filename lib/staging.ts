import crypto from 'crypto';

/**
 * Default synthetic test accounts permitted to use staging test OTP.
 * Non-allowlisted real numbers/emails NEVER receive a test OTP even in Preview.
 */
export const DEFAULT_STAGING_TEST_ALLOWLIST: readonly string[] = [
  '+919000000101',
  'applicant.staging@ahcs.invalid',
  '+919000000901',
  'officer.staging@ahcs.invalid',
  '+919000000902',
  'officer2.staging@ahcs.invalid',
];

function normalizeIdentifier(identifier: string): string {
  const trimmed = identifier.trim().toLowerCase();
  if (trimmed.includes('@')) return trimmed;
  return trimmed.replace(/[^0-9+]/g, '');
}

/**
 * Returns true ONLY in isolated staging / Vercel Preview environments.
 * Strictly returns false on production (`VERCEL_ENV === 'production'`).
 */
export function isStagingMode(): boolean {
  if (process.env.VERCEL_ENV === 'production') {
    return false;
  }
  return (
    process.env.VERCEL_ENV === 'preview' ||
    process.env.AHCS_STAGING_MODE === 'true'
  );
}

/**
 * Returns the active staging test OTP allowlist (defaults + optional env CSV).
 */
export function getStagingTestAllowlist(): Set<string> {
  const list = new Set<string>(
    DEFAULT_STAGING_TEST_ALLOWLIST.map((item) => normalizeIdentifier(item))
  );
  const extra = process.env.STAGING_TEST_OTP_ALLOWLIST;
  if (extra) {
    for (const entry of extra.split(',')) {
      const normalized = normalizeIdentifier(entry);
      if (normalized) list.add(normalized);
    }
  }
  return list;
}

/**
 * Strictly returns true ONLY when:
 *  1. `VERCEL_ENV !== 'production'`
 *  2. Isolated staging mode is active (`preview` or `AHCS_STAGING_MODE=true`)
 *  3. The identifier is explicitly on the synthetic test allowlist
 */
export function isStagingTestOtpAllowed(identifier: string): boolean {
  if (!isStagingMode() || !identifier) return false;
  return getStagingTestAllowlist().has(normalizeIdentifier(identifier));
}

/**
 * Ephemeral staging-only HMAC secret derived purely from staging env
 * (never reuses production SESSION_SECRET or live credentials).
 * Fails closed when persistent PostgreSQL mode or production is active
 * without a strong configured secret.
 */
export function getStagingSigningSecret(): string {
  const configured = process.env.STAGING_EPHEMERAL_SECRET?.trim() || '';
  const lower = configured.toLowerCase();
  const isWeak =
    lower.includes('replace-with-') ||
    lower.includes('change-me') ||
    lower.includes('do-not-use-in-prod');

  if (configured.length >= 16 && !isWeak) {
    return configured;
  }

  const persistent =
    Boolean(process.env.DATABASE_URL?.trim()) ||
    process.env.AHCS_PERSISTENCE_MODE?.trim().toLowerCase() === 'postgres';

  if (process.env.VERCEL_ENV === 'production' || persistent) {
    const err = new Error(
      'STAGING_EPHEMERAL_SECRET (min 16 chars) must be explicitly configured when persistent mode or production is active.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  return 'ahcs-isolated-staging-preview-only-do-not-use-in-prod';
}

/**
 * Deterministic time-windowed test OTP (changes every 10 minutes) used ONLY
 * when `isStagingTestOtpAllowed(identifier)` is true, allowing reliable testing
 * for allowlisted synthetic accounts across stateless serverless previews.
 */
export function deriveStagingTestOtp(identifier: string): string {
  if (!isStagingTestOtpAllowed(identifier)) {
    throw new Error('Staging test OTP is strictly forbidden outside allowlisted synthetic staging accounts.');
  }
  const normalized = normalizeIdentifier(identifier);
  const bucket = Math.floor(Date.now() / (10 * 60 * 1000));
  const digest = crypto
    .createHmac('sha256', getStagingSigningSecret())
    .update(`staging-otp:${normalized}:${bucket}`)
    .digest();
  const num = (digest.readUInt32BE(0) % 900000) + 100000;
  return String(num);
}

/**
 * Create a signed staging session token (`stg.<userId>.<exp>.<sig>`)
 * ONLY in isolated staging mode when DATABASE_URL is absent.
 */
export function createStagingSignedToken(userId: string, ttlMs: number): string {
  if (!isStagingMode()) {
    throw new Error('Staging signed tokens are strictly forbidden outside isolated staging.');
  }
  const exp = Date.now() + ttlMs;
  const payload = `${userId}.${exp}`;
  const sig = crypto
    .createHmac('sha256', getStagingSigningSecret())
    .update(`staging-sess:${payload}`)
    .digest('hex')
    .slice(0, 32);
  return `stg.${payload}.${sig}`;
}

export function verifyStagingSignedToken(rawToken: string): string | null {
  if (!isStagingMode() || !rawToken.startsWith('stg.')) return null;
  const parts = rawToken.split('.');
  if (parts.length !== 4) return null;
  const [, userId, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!userId || !Number.isFinite(exp) || exp < Date.now()) return null;

  const expected = crypto
    .createHmac('sha256', getStagingSigningSecret())
    .update(`staging-sess:${userId}.${expStr}`)
    .digest('hex')
    .slice(0, 32);

  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return userId;
  } catch {
    return null;
  }
}
