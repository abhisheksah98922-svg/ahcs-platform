import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { isStagingMode, isStagingTestOtpAllowed } from '@/lib/staging';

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

  if (isPersistentDbMode() || isProd) {
    throw new PersistentDatabaseError(
      'Private encrypted storage key is not configured.',
      503,
      'STORAGE_KEY_MISSING'
    );
  }

  return crypto.createHash('sha256').update('ahcs-local-isolated-fixture-only-key').digest();
}

export function detectMagicMimeType(buffer: Buffer): 'image/jpeg' | 'image/png' | 'application/pdf' | null {
  if (buffer.length < 8) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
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

/**
 * Validates fixture directory is strictly OUTSIDE repo root and `public/` webroot.
 */
export function getSafeFixtureStoreDir(): string {
  const repoRoot = path.resolve(process.cwd());
  const publicDir = path.resolve(repoRoot, 'public');
  const configured = process.env.AHCS_KYC_FIXTURE_DIR?.trim();
  const target = path.resolve(configured || path.join(os.tmpdir(), 'ahcs-kyc-encrypted-fixture'));

  const isInsideRepo = target === repoRoot || target.startsWith(repoRoot + path.sep);
  const isInsidePublic = target === publicDir || target.startsWith(publicDir + path.sep);
  if (isInsideRepo || isInsidePublic) {
    throw new PersistentDatabaseError(
      'Unsafe fixture directory rejected: storage directory must be outside repository and public webroot.',
      503,
      'UNSAFE_FIXTURE_PATH'
    );
  }

  return target;
}

function isHostedDeployment(): boolean {
  return (
    process.env.VERCEL_ENV === 'production' ||
    process.env.VERCEL_ENV === 'preview' ||
    Boolean(process.env.VERCEL)
  );
}

/**
 * Strictly refuses ALL hosted deployments (production, preview, ANY Vercel deployment)
 * for local encrypted fixture storage — even if S3 or scanner env vars are populated —
 * because real S3 SDK + malware scanner integrations are NOT yet implemented.
 *
 * Local encrypted fixture mode is allowed ONLY when:
 *  - NOT a hosted deployment (`!VERCEL && VERCEL_ENV !== 'production' && VERCEL_ENV !== 'preview'`)
 *  - explicit opt-in (`AHCS_KYC_FIXTURE_ENABLED === 'true'` OR `NODE_ENV === 'test'`)
 *  - safe directory outside repo/`public/`
 *  - allowlisted synthetic account identifier when running outside unit test harness
 */
export function assertUploadAllowedInEnvironment(accountIdentifier?: string | null): 'LOCAL_FIXTURE' {
  // 1. UNCONDITIONAL HOSTED DEPLOYMENT BLOCK — zero local fixture on Vercel prod OR preview!
  if (isHostedDeployment()) {
    throw new PersistentDatabaseError(
      'Private encrypted KYC uploads are disabled on hosted deployments until real private object storage and malware scanner integrations are implemented and verified.',
      503,
      'PRIVATE_STORAGE_NOT_IMPLEMENTED'
    );
  }

  // 2. Require explicit local/CI synthetic fixture opt-in
  const fixtureOptIn =
    process.env.AHCS_KYC_FIXTURE_ENABLED === 'true' ||
    process.env.NODE_ENV === 'test';
  if (!fixtureOptIn) {
    throw new PersistentDatabaseError(
      'KYC evidence uploads require explicit synthetic fixture mode (AHCS_KYC_FIXTURE_ENABLED=true) in isolated local/CI environments.',
      503,
      'FIXTURE_MODE_DISABLED'
    );
  }

  // 3. Apply allowlisted synthetic identity restriction EVERYWHERE outside raw unit tests
  if (process.env.NODE_ENV !== 'test') {
    if (!accountIdentifier || !isStagingTestOtpAllowed(accountIdentifier)) {
      throw new PersistentDatabaseError(
        'Synthetic KYC fixture uploads are restricted to allowlisted synthetic test accounts only.',
        403,
        'NON_ALLOWLISTED_ACCOUNT'
      );
    }
  } else if (accountIdentifier && !accountIdentifier.startsWith('usr_') && !isStagingTestOtpAllowed(accountIdentifier)) {
    throw new PersistentDatabaseError(
      'Synthetic KYC fixture uploads are restricted to allowlisted synthetic test accounts only.',
      403,
      'NON_ALLOWLISTED_ACCOUNT'
    );
  }

  // 4. Validate safe directory outside repo/public and strong key when persistent
  getSafeFixtureStoreDir();
  getEncryptionKeyBuffer();
  return 'LOCAL_FIXTURE';
}

export function isUnscannedFixtureApprovalAllowed(applicantIdentifier?: string | null): boolean {
  if (isHostedDeployment()) return false;
  const optedIn =
    process.env.AHCS_ALLOW_UNSCANNED_FIXTURE_APPROVAL === 'true' ||
    process.env.NODE_ENV === 'test';
  if (!optedIn) return false;
  if (process.env.NODE_ENV !== 'test') {
    if (!applicantIdentifier || !isStagingTestOtpAllowed(applicantIdentifier)) return false;
  }
  return true;
}

export interface StoredEncryptedObject {
  objectKey: string;
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  sizeBytes: number;
  sha256Hex: string;
  ivB64: string;
  authTagB64: string;
  encryptionScheme: 'AES-256-GCM';
  /** ALWAYS unscanned/quarantined until a real scanner verdict integration exists! */
  scanStatus: 'PENDING_SCANNER_UNCONFIGURED';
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
  accountIdentifier?: string | null;
}): StoredEncryptedObject {
  assertUploadAllowedInEnvironment(params.accountIdentifier);
  const validated = validateUploadBuffer(params);
  const key = getEncryptionKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(params.buffer), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const objectKey = generateOpaqueObjectKey(params.purpose);
  const dir = getSafeFixtureStoreDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${objectKey}.enc`), ciphertext);

  return {
    objectKey,
    mimeType: validated.mimeType,
    sizeBytes: validated.sizeBytes,
    sha256Hex: validated.sha256Hex,
    ivB64: iv.toString('base64url'),
    authTagB64: authTag.toString('base64url'),
    encryptionScheme: 'AES-256-GCM',
    // NEVER stamp CLEAN based on env var existence alone!
    scanStatus: 'PENDING_SCANNER_UNCONFIGURED',
    storageAdapter: 'local_isolated_encrypted_fixture',
  };
}

export function getDecryptedObject(params: {
  objectKey: string;
  ivB64: string;
  authTagB64: string;
}): Buffer {
  if (isHostedDeployment()) {
    throw new PersistentDatabaseError(
      'Private KYC evidence retrieval is disabled on hosted deployments until real storage integration exists.',
      503,
      'PRIVATE_STORAGE_NOT_IMPLEMENTED'
    );
  }
  if (!/^kyc_(doc|pht)_[a-f0-9]{32}$/.test(params.objectKey)) {
    throw new PersistentDatabaseError('Invalid object key.', 400, 'INVALID_OBJECT_KEY');
  }
  const key = getEncryptionKeyBuffer();
  const filePath = path.join(getSafeFixtureStoreDir(), `${params.objectKey}.enc`);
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
  try {
    const filePath = path.join(getSafeFixtureStoreDir(), `${objectKey}.enc`);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // Non-fatal cleanup
  }
}

/**
 * Short-lived HMAC-signed retrieval token bound to:
 *   (objectKey, actorUserId, sessionId, bindingTag [assignment/submission epoch], exp).
 * Default TTL: 120 seconds. Resubmission changes `bindingTag` and clears assignment,
 * immediately invalidating all prior signed tokens!
 */
export function createSignedEvidenceToken(
  objectKey: string,
  actorUserId: string,
  sessionId: string,
  ttlSeconds = 120,
  bindingTag = 'v1'
): string {
  const key = getEncryptionKeyBuffer();
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sessHash = crypto.createHash('sha256').update(`${sessionId}:${bindingTag}`).digest('base64url').slice(0, 16);
  const payload = `${objectKey}.${actorUserId}.${sessHash}.${exp}`;
  const sig = crypto.createHmac('sha256', key).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySignedEvidenceToken(
  token: string,
  expectedObjectKey: string,
  expectedSessionId: string,
  expectedBindingTag = 'v1'
): { actorUserId: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 5) return null;
    const [objectKey, actorUserId, sessHash, expStr, sig] = parts;
    if (objectKey !== expectedObjectKey) return null;

    const expectedSessHash = crypto
      .createHash('sha256')
      .update(`${expectedSessionId}:${expectedBindingTag}`)
      .digest('base64url')
      .slice(0, 16);
    if (sessHash !== expectedSessHash) return null;

    const exp = Number(expStr);
    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;

    const key = getEncryptionKeyBuffer();
    const expectedSig = crypto
      .createHmac('sha256', key)
      .update(`${objectKey}.${actorUserId}.${sessHash}.${expStr}`)
      .digest('base64url');

    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return { actorUserId };
  } catch {
    return null;
  }
}
