import crypto from 'crypto';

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
 * Ephemeral staging-only HMAC secret derived purely from staging env
 * (never reuses production SESSION_SECRET or live credentials).
 */
export function getStagingSigningSecret(): string {
  return process.env.STAGING_EPHEMERAL_SECRET || 'ahcs-isolated-staging-preview-only-do-not-use-in-prod';
}

/**
 * Deterministic time-windowed test OTP (changes every 10 minutes) used ONLY
 * when `isStagingMode()` is true, allowing reliable testing across stateless
 * serverless preview functions without real SMS/email secrets.
 */
export function deriveStagingTestOtp(identifier: string): string {
  if (!isStagingMode()) {
    throw new Error('Staging test OTP is strictly forbidden outside isolated staging.');
  }
  const normalized = identifier.trim().toLowerCase();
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
