import crypto from 'crypto';
import { getStagingSigningSecret, isStagingMode } from '../staging';

function getCryptoSecret(purpose: string): string {
  const configured =
    process.env.PEPPER_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    '';

  if (configured.length >= 16) {
    return `${configured}:${purpose}`;
  }

  if (process.env.VERCEL_ENV === 'production') {
    throw new Error(`Missing required server cryptographic secret for ${purpose}`);
  }

  if (isStagingMode()) {
    return `${getStagingSigningSecret()}:${purpose}`;
  }

  return `ahcs-local-dev-only-secret-change-me:${purpose}`;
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
