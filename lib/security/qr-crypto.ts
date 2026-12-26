import crypto from 'crypto';
import { getStagingSigningSecret, isStagingMode } from '../staging';
import { isPersistentDbMode, PersistentDatabaseError } from '../db/mode';

function isWeakPlaceholder(secret: string): boolean {
  const lower = secret.toLowerCase();
  return (
    lower.includes('replace-with-') ||
    lower.includes('change-me') ||
    lower.includes('dev-secret') ||
    lower.includes('do-not-use-in-prod')
  );
}

function getCryptoSecret(purpose: string): string {
  const persistent = isPersistentDbMode();
  const isProd = process.env.VERCEL_ENV === 'production';

  const primary =
    process.env.PEPPER_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    '';

  if (primary.length >= 16 && !isWeakPlaceholder(primary)) {
    return `${primary}:${purpose}`;
  }

  // Allow explicitly configured STAGING_EPHEMERAL_SECRET ONLY in non-production staging
  if (isStagingMode() && !isProd) {
    const stg = process.env.STAGING_EPHEMERAL_SECRET?.trim() || '';
    if (stg.length >= 16 && !isWeakPlaceholder(stg)) {
      return `${stg}:${purpose}`;
    }
  }

  // Fail closed in persistent PostgreSQL mode or production — NO hardcoded fallback key!
  if (persistent || isProd) {
    throw new PersistentDatabaseError(
      'Cryptographic secret is not configured. Set a strong PEPPER_SECRET or SESSION_SECRET (min 16 chars) — or STAGING_EPHEMERAL_SECRET in isolated staging.',
      503,
      'CRYPTO_SECRET_MISSING'
    );
  }

  // Explicit non-persistent local dev/demo/unit-test only
  if (isStagingMode()) {
    return `${getStagingSigningSecret()}:${purpose}`;
  }

  return `ahcs-local-dev-only-ephemeral:${purpose}`;
}

export function hashQrToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function hashOtpWithPepper(identifier: string, code: string): string {
  const key = getCryptoSecret('otp-hmac');
  return crypto
    .createHmac('sha256', key)
    .update(`${identifier.trim().toLowerCase()}:${code.trim()}`)
    .digest('hex');
}

export function hashDocumentWithPepper(docType: string, docNumber: string): string {
  const key = getCryptoSecret('doc-hmac');
  const normalized = docNumber.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return crypto
    .createHmac('sha256', key)
    .update(`${docType.toUpperCase()}:${normalized}`)
    .digest('hex');
}

/**
 * Encrypts the opaque QR verification reference with AES-256-GCM before storing
 * in PostgreSQL so plaintext active tokens are never stored directly in the DB,
 * while still allowing the authenticated card owner to download their PDF.
 */
export function encryptQrToken(rawToken: string): string {
  const key = crypto.createHash('sha256').update(getCryptoSecret('qr-enc')).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(rawToken, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function decryptQrToken(payload: string | null | undefined): string | null {
  if (!payload) return null;
  try {
    const parts = payload.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const key = crypto.createHash('sha256').update(getCryptoSecret('qr-enc')).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return plain.toString('utf8');
  } catch {
    return null;
  }
}

export function signQrPayload(tokenHash: string): string {
  const key = getCryptoSecret('qr-sig');
  return crypto.createHmac('sha256', key).update(tokenHash).digest('hex');
}

export function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  try {
    const a = Buffer.from(aHex, 'hex');
    const b = Buffer.from(bHex, 'hex');
    if (a.length !== b.length || a.length === 0) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
