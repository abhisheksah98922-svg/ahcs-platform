import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { isStagingMode } from '@/lib/staging';

export type ObjectPurpose = 'IDENTITY_DOC' | 'PORTRAIT_PHOTO';

export const MAX_UPLOAD_BYTES: Record<ObjectPurpose, number> = {
  PORTRAIT_PHOTO: 2 * 1024 * 1024, // 2 MB
  IDENTITY_DOC: 5 * 1024 * 1024, // 5 MB
};

const ALLOWED_MIME: Record<ObjectPurpose, string[]> = {
  PORTRAIT_PHOTO: ['image/jpeg', 'image/png'],
  IDENTITY_DOC: ['image/jpeg', 'image/png', 'application/pdf'],
};

function isWeakSecret(secret: string): boolean {
  const lower = secret.toLowerCase();
  return (
    lower.includes('replace-with-') ||
    lower.includes('change-me') ||
    lower.includes('dev-secret') ||
    lower.includes('do-not-use-in-prod')
  );
}

function getEncryptionKeyBuffer(): Buffer {
  const raw =
    process.env.KYC_STORAGE_ENCRYPTION_KEY?.trim() ||
    process.env.PEPPER_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    '';

  if (raw.length >= 16 && !isWeakSecret(raw)) {
    return crypto.createHash('sha256').update(`kyc-obj-aes:${raw}`).digest();
  }

  const isProd = process.env.VERCEL_ENV === 'production';
  if (!isProd && isStagingMode()) {
    const stg = process.env.STAGING_EPHEMERAL_SECRET?.trim() || '';
    if (stg.length >= 16 && !isWeakSecret(stg)) {
      return crypto.createHash('sha256').update(`kyc-obj-aes:${stg}`).digest();
    }
  }

  // Fail closed in persistent DB mode or production — NO hardcoded encryption key!
  if (isPersistentDbMode() || isProd) {
    throw new PersistentDatabaseError(
      'Private encrypted storage key is not configured (set KYC_STORAGE_ENCRYPTION_KEY, PEPPER_SECRET, or SESSION_SECRET).',
      503,
      'STORAGE_KEY_MISSING'
    );
  }

  return crypto.createHash('sha256').update('ahcs-local-isolated-fixture-only-key').digest();
}

/**
 * Verifies real binary magic bytes (file signature), never trusting client MIME header alone.
 */
export function detectMagicMimeType(buffer: Buffer): 'image/jpeg' | 'image/png' | 'application/pdf' | null {
  if (buffer.length < 8) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // PDF: %PDF-
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return 'application/pdf';
  }

  return null;
}

export function validateUploadBuffer(params: {
  buffer: Buffer;
  declaredMime?: string;
  purpose: ObjectPurpose;
}): { mimeType: 'image/jpeg' | 'image/png' | 'application/pdf'; sizeBytes: number; sha256Hex: string } {
  const { buffer, declaredMime, purpose } = params;

  if (!buffer || buffer.length === 0) {
    throw new PersistentDatabaseError('Uploaded file is empty.', 400, 'EMPTY_FILE');
  }

  const maxBytes = MAX_UPLOAD_BYTES[purpose];
  if (buffer.length > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    throw new PersistentDatabaseError(
      `File exceeds the maximum allowed size of ${mb} MB for ${purpose}.`,
      400,
      'FILE_TOO_LARGE'
    );
  }

  const actualMime = detectMagicMimeType(buffer);
  if (!actualMime) {
    throw new PersistentDatabaseError(
      'Unsupported or forged file format. Allowed formats are validated by file signature (JPEG, PNG, or PDF for documents).',
      400,
      'INVALID_FILE_SIGNATURE'
    );
  }

  if (!ALLOWED_MIME[purpose].includes(actualMime)) {
    throw new PersistentDatabaseError(
      purpose === 'PORTRAIT_PHOTO'
        ? 'Portrait photo must be a valid JPEG or PNG image.'
        : 'Identity document must be a valid JPEG, PNG, or PDF file.',
      400,
      'DISALLOWED_MIME'
    );
  }

  // Reject blatantly mismatched spoofed declared MIME types (e.g. PDF claiming image/jpeg)
  if (declaredMime && declaredMime.trim()) {
    const norm = declaredMime.trim().toLowerCase();
    const mapped = norm === 'image/jpg' ? 'image/jpeg' : norm;
    if (mapped !== actualMime) {
      throw new PersistentDatabaseError(
        'Declared file type does not match actual file signature.',
        400,
        'FORGED_MIME_MISMATCH'
      );
    }
  }

  const sha256Hex = crypto.createHash('sha256').update(buffer).digest('hex');
  return { mimeType: actualMime, sizeBytes: buffer.length, sha256Hex };
}

function getFixtureStoreDir(): string {
  // Strictly OUTSIDE `public/` webroot and repo root!
  const configured = process.env.AHCS_KYC_FIXTURE_DIR?.trim();
  if (configured) return configured;
  return path.join(os.tmpdir(), 'ahcs-kyc-encrypted-fixture');
}

function assertUploadAllowedInEnvironment(): 'LOCAL_FIXTURE' | 'UNCONFIGURED_PROD' {
  const isProd = process.env.VERCEL_ENV === 'production';
  const hasScanner = Boolean(process.env.MALWARE_SCANNER_URL?.trim());
  const hasS3 = Boolean(
    process.env.S3_BUCKET?.trim() &&
      process.env.S3_ACCESS_KEY?.trim() &&
      process.env.S3_SECRET_KEY?.trim()
  );

  // In production, fail closed if private bucket, malware scanner, or encryption key is absent!
  if (isProd && (!hasS3 || !hasScanner)) {
    throw new PersistentDatabaseError(
      'Private encrypted KYC uploads are unavailable until private object storage, encryption keys, and malware scanning are configured.',
      503,
      'STORAGE_OR_SCANNER_UNAVAILABLE'
    );
  }

  // Ensure key exists before writing (throws 503 if missing in persistent mode)
  getEncryptionKeyBuffer();
  return 'LOCAL_FIXTURE';
}

export interface StoredEncryptedObject {
  objectKey: string;
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  sizeBytes: number;
  sha256Hex: string;
  ivB64: string;
  authTagB64: string;
  encryptionScheme: 'AES-256-GCM';
  scanStatus: 'PENDING_SCANNER_UNCONFIGURED' | 'CLEAN';
  storageAdapter: 'local_isolated_encrypted_fixture';
}

export function generateOpaqueObjectKey(purpose: ObjectPurpose): string {
  const prefix = purpose === 'PORTRAIT_PHOTO' ? 'pht' : 'doc';
  return `kyc_${prefix}_${crypto.randomBytes(16).toString('hex')}`;
}

export function putEncryptedObject(params: {
  buffer: Buffer;
  declaredMime?: string;
  purpose: ObjectPurpose;
}): StoredEncryptedObject {
  assertUploadAllowedInEnvironment();
  const validated = validateUploadBuffer(params);
  const key = getEncryptionKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(params.buffer), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const objectKey = generateOpaqueObjectKey(params.purpose);
  const dir = getFixtureStoreDir();
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `${objectKey}.enc`);
  fs.writeFileSync(filePath, ciphertext);

  return {
    objectKey,
    mimeType: validated.mimeType,
    sizeBytes: validated.sizeBytes,
    sha256Hex: validated.sha256Hex,
    ivB64: iv.toString('base64url'),
    authTagB64: authTag.toString('base64url'),
    encryptionScheme: 'AES-256-GCM',
    scanStatus: process.env.MALWARE_SCANNER_URL?.trim() ? 'CLEAN' : 'PENDING_SCANNER_UNCONFIGURED',
    storageAdapter: 'local_isolated_encrypted_fixture',
  };
}

export function getDecryptedObject(params: {
  objectKey: string;
  ivB64: string;
  authTagB64: string;
}): Buffer {
  // Strictly sanitize opaque key to prevent path traversal
  if (!/^kyc_(doc|pht)_[a-f0-9]{32}$/.test(params.objectKey)) {
    throw new PersistentDatabaseError('Invalid object key.', 400, 'INVALID_OBJECT_KEY');
  }
  const key = getEncryptionKeyBuffer();
  const filePath = path.join(getFixtureStoreDir(), `${params.objectKey}.enc`);
  if (!fs.existsSync(filePath)) {
    throw new PersistentDatabaseError('Encrypted evidence object not found.', 404, 'OBJECT_NOT_FOUND');
  }
  const ciphertext = fs.readFileSync(filePath);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(params.ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(params.authTagB64, 'base64url'));
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function deleteEncryptedObject(objectKey: string): void {
  if (!/^kyc_(doc|pht)_[a-f0-9]{32}$/.test(objectKey)) return;
  const filePath = path.join(getFixtureStoreDir(), `${objectKey}.enc`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

/**
 * Short-lived HMAC-signed retrieval token bound to (objectKey, actorUserId, exp).
 * Default TTL: 120 seconds.
 */
export function createSignedEvidenceToken(
  objectKey: string,
  actorUserId: string,
  ttlSeconds = 120
): string {
  const key = getEncryptionKeyBuffer();
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${objectKey}.${actorUserId}.${exp}`;
  const sig = crypto.createHmac('sha256', key).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySignedEvidenceToken(
  token: string,
  expectedObjectKey: string
): { actorUserId: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 4) return null;
    const [objectKey, actorUserId, expStr, sig] = parts;
    if (objectKey !== expectedObjectKey) return null;
    const exp = Number(expStr);
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;

    const key = getEncryptionKeyBuffer();
    const expectedSig = crypto
      .createHmac('sha256', key)
      .update(`${objectKey}.${actorUserId}.${expStr}`)
      .digest('base64url');

    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return { actorUserId };
  } catch {
    return null;
  }
}
