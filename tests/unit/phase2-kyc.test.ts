import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  assertValidKycTransition,
  computeAgeYears,
  getKycCapabilityFlags,
  normalizeMobileE164,
  validateIdentityDocumentInput,
} from '@/lib/kyc/policy';
import {
  createSignedEvidenceToken,
  deleteEncryptedObject,
  getDecryptedObject,
  putEncryptedObject,
  validateUploadBuffer,
  verifySignedEvidenceToken,
} from '@/lib/kyc/object-storage';
import {
  createKycPrivacyRequest,
  getKycDraftForUser,
  retrieveAuthorizedEvidence,
  reviewKycApplication,
  saveKycConsentAndSubmit,
  saveKycDocumentMetaStep,
  saveKycProfileStep,
  uploadKycEncryptedFile,
} from '@/lib/kyc/service';

const ORIGINAL_ENV = { ...process.env };
const CREATED_DIRS: string[] = [];

function makeTempFixtureDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ahcs-kyc-test-'));
  CREATED_DIRS.push(dir);
  process.env.AHCS_KYC_FIXTURE_DIR = dir;
  return dir;
}

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL_ENV);
  while (CREATED_DIRS.length > 0) {
    const d = CREATED_DIRS.pop()!;
    fs.rmSync(d, { recursive: true, force: true });
  }
});

// Minimal valid synthetic file signatures
const VALID_JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 0x11)]);
const VALID_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 0x22),
]);
const VALID_PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 0x33)]);

describe('Phase 2 KYC Compliance Policy & State Machine', () => {
  it('blocks full Aadhaar collection and 12-digit Aadhaar-shaped numbers while supporting alternatives', () => {
    expect(() =>
      validateIdentityDocumentInput({ category: 'AADHAAR', docNumber: '543210987654' })
    ).toThrow(/disabled/i);

    expect(() =>
      validateIdentityDocumentInput({ category: 'OTHER_GOVT_ID', docNumber: '543210987654' })
    ).toThrow(/12-digit/i);

    expect(() =>
      validateIdentityDocumentInput({ category: 'PAN_OPTIONAL', docNumber: 'ABCDE1234F' })
    ).toThrow(/purpose/i);

    const passport = validateIdentityDocumentInput({ category: 'PASSPORT', docNumber: 'z1234567' });
    expect(passport).toMatchObject({ category: 'PASSPORT', masked: 'XXXX-XXXX-4567' });

    const flags = getKycCapabilityFlags();
    expect(flags.aadhaarOfflineQrAvailable).toBe(false);
    expect(flags.certifiedLivenessAvailable).toBe(false);
  });

  it('normalizes Indian mobile numbers and enforces 18+ age calculation', () => {
    expect(normalizeMobileE164('9876543210')).toBe('+919876543210');
    expect(normalizeMobileE164('9000000101')).toBe('+919000000101');
    expect(normalizeMobileE164('123')).toBeNull();

    const ref = new Date('2026-12-26T00:00:00Z');
    expect(computeAgeYears('2000-01-01', ref)).toBe(26);
    expect(computeAgeYears('2012-01-01', ref)).toBe(14);
    expect(computeAgeYears('2030-01-01', ref)).toBeNull();
  });

  it('blocks tampered state transitions', () => {
    expect(() => assertValidKycTransition('DRAFT', 'APPROVED')).toThrow(/Invalid KYC state transition/i);
    expect(() => assertValidKycTransition('REJECTED', 'APPROVED')).toThrow(/Invalid KYC state transition/i);
    expect(() => assertValidKycTransition('GUARDIAN_REQUIRED', 'APPROVED')).toThrow(/Invalid KYC state transition/i);
    expect(() => assertValidKycTransition('SUBMITTED', 'APPROVED')).not.toThrow();
  });
});

describe('Phase 2 Private Encrypted Object Storage & Forged MIME Defense', () => {
  it('validates real binary magic bytes and rejects forged/oversize/empty uploads', () => {
    expect(validateUploadBuffer({ buffer: VALID_JPEG, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO' }).mimeType).toBe('image/jpeg');
    expect(validateUploadBuffer({ buffer: VALID_PDF, declaredMime: 'application/pdf', purpose: 'IDENTITY_DOC' }).mimeType).toBe('application/pdf');

    // Forged MIME mismatch (PDF bytes claiming JPEG)
    expect(() =>
      validateUploadBuffer({ buffer: VALID_PDF, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO' })
    ).toThrow(/signature|JPEG/i);

    // Random bytes claiming PNG
    expect(() =>
      validateUploadBuffer({ buffer: Buffer.from('not-an-image-payload-1234'), declaredMime: 'image/png', purpose: 'PORTRAIT_PHOTO' })
    ).toThrow(/signature/i);

    // PDF disallowed for portrait photo
    expect(() =>
      validateUploadBuffer({ buffer: VALID_PDF, declaredMime: 'application/pdf', purpose: 'PORTRAIT_PHOTO' })
    ).toThrow(/JPEG or PNG/i);

    // Oversize portrait (>2 MB)
    const big = Buffer.concat([VALID_JPEG, Buffer.alloc(2 * 1024 * 1024)]);
    expect(() => validateUploadBuffer({ buffer: big, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO' })).toThrow(/2 MB/i);

    // Empty file
    expect(() => validateUploadBuffer({ buffer: Buffer.alloc(0), purpose: 'IDENTITY_DOC' })).toThrow(/empty/i);
  });

  it('encrypts with AES-256-GCM outside webroot, verifies signed tokens, and blocks path traversal', () => {
    const dir = makeTempFixtureDir();
    const secretPayload = Buffer.concat([VALID_PNG, Buffer.from('SYNTHETIC-SECRET-MARKER')]);

    const stored = putEncryptedObject({ buffer: secretPayload, declaredMime: 'image/png', purpose: 'PORTRAIT_PHOTO' });
    expect(stored.objectKey).toMatch(/^kyc_pht_[a-f0-9]{32}$/);
    expect(stored.scanStatus).toBe('PENDING_SCANNER_UNCONFIGURED');

    // Disk file must NOT contain plaintext marker
    const rawDisk = fs.readFileSync(path.join(dir, `${stored.objectKey}.enc`));
    expect(rawDisk.includes(Buffer.from('SYNTHETIC-SECRET-MARKER'))).toBe(false);

    // Decrypt matches original
    const dec = getDecryptedObject({ objectKey: stored.objectKey, ivB64: stored.ivB64, authTagB64: stored.authTagB64 });
    expect(dec.equals(secretPayload)).toBe(true);

    // Short-lived signed retrieval token checks
    const token = createSignedEvidenceToken(stored.objectKey, 'usr_rev_1', 60);
    expect(verifySignedEvidenceToken(token, stored.objectKey)).toEqual({ actorUserId: 'usr_rev_1' });
    expect(verifySignedEvidenceToken(token, 'kyc_pht_00000000000000000000000000000000')).toBeNull();
    expect(verifySignedEvidenceToken(token + 'x', stored.objectKey)).toBeNull();

    // Path traversal blocked
    expect(() =>
      getDecryptedObject({ objectKey: '../../etc/passwd', ivB64: stored.ivB64, authTagB64: stored.authTagB64 })
    ).toThrow(/Invalid object key/i);

    deleteEncryptedObject(stored.objectKey);
  });

  it('fails closed in production when private S3 storage or malware scanner is unconfigured', () => {
    makeTempFixtureDir();
    process.env.VERCEL_ENV = 'production';
    delete process.env.S3_BUCKET;
    delete process.env.MALWARE_SCANNER_URL;
    expect(() =>
      putEncryptedObject({ buffer: VALID_JPEG, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO' })
    ).toThrow(/unavailable/i);
  });
});

describe('Phase 2 End-to-End Synthetic KYC Draft, Consent, Review & Card Issuance', () => {
  it('enforces 18+ minor routing, missing consent block, cross-account denial, self-approval block, duplicate escalation, and card issuance', async () => {
    makeTempFixtureDir();
    delete process.env.DATABASE_URL;
    delete process.env.AHCS_PERSISTENCE_MODE;
    process.env.AHCS_STAGING_MODE = 'true';

    const adultId = `usr_kyc_adult_${Date.now()}`;
    const otherId = `usr_kyc_other_${Date.now()}`;
    const minorId = `usr_kyc_minor_${Date.now()}`;
    const revId = `usr_kyc_rev_${Date.now()}`;

    // Minor routed to GUARDIAN_REQUIRED
    const minorDraft = await saveKycProfileStep(minorId, {
      fullName: 'Synthetic Minor Test',
      dateOfBirth: '2014-05-01',
    });
    expect(minorDraft.stage).toBe('GUARDIAN_REQUIRED');
    expect(minorDraft.guardianRequired).toBe(true);

    // Adult draft + resume
    await saveKycProfileStep(adultId, {
      fullName: 'Aarav Synthetic Adult',
      dateOfBirth: '1993-08-10',
      city: 'Bengaluru',
      state: 'Karnataka',
    });
    const resumed = await getKycDraftForUser(adultId);
    expect(resumed.stage).toBe('PROFILE_COMPLETE');

    // Select ONE voluntary doc + upload encrypted doc & photo
    await saveKycDocumentMetaStep(adultId, { category: 'PASSPORT', docNumber: 'Z9876543' });
    await uploadKycEncryptedFile({ userId: adultId, purpose: 'IDENTITY_DOC', buffer: VALID_PDF, declaredMime: 'application/pdf' });
    const afterPhoto = await uploadKycEncryptedFile({ userId: adultId, purpose: 'PORTRAIT_PHOTO', buffer: VALID_JPEG, declaredMime: 'image/jpeg', captureSource: 'CAMERA' });
    expect(afterPhoto.livenessVerified).toBe(false); // Never faked!

    // Cross-account evidence access denied
    await expect(
      retrieveAuthorizedEvidence({ objectKey: afterPhoto.photoObjectKey!, actorUserId: otherId, isReviewer: false })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Missing required consent blocks submission
    await expect(
      saveKycConsentAndSubmit({ userId: adultId, consentIdentityVerif: true, consentPhoto: false, consentOptionalComms: false })
    ).rejects.toMatchObject({ statusCode: 400 });

    // Valid consent submits
    const submitted = await saveKycConsentAndSubmit({
      userId: adultId,
      consentIdentityVerif: true,
      consentPhoto: true,
      consentOptionalComms: false,
      language: 'hi',
    });
    expect(submitted.stage).toBe('SUBMITTED');

    // Self-approval blocked
    await expect(
      reviewKycApplication({ reviewerUserId: adultId, applicantUserId: adultId, decision: 'APPROVE' })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Duplicate doc flag check for second account
    await saveKycProfileStep(otherId, { fullName: 'Second Synthetic', dateOfBirth: '1990-01-01' });
    const dupMeta = await saveKycDocumentMetaStep(otherId, { category: 'PASSPORT', docNumber: 'Z9876543' });
    expect(dupMeta.duplicateEscalated).toBe(true);

    // Human reviewer approves adult -> mints Client ID + card
    const approved = await reviewKycApplication({
      reviewerUserId: revId,
      applicantUserId: adultId,
      decision: 'APPROVE',
      reason: 'Synthetic manual review passed.',
    });
    expect(approved.stage).toBe('APPROVED');
    expect(approved.clientId).toMatch(/^AHCS-IN-/);
    expect(approved.cardNumber).toMatch(/^CRD-/);

    // Privacy withdrawal request recorded
    const prv = await createKycPrivacyRequest({
      userId: adultId,
      requestType: 'WITHDRAW_CONSENT',
      reason: 'Test withdrawal',
    });
    expect(prv.requestType).toBe('WITHDRAW_CONSENT');
  });
});

describe('Phase 2 Additive Migration Ordering', () => {
  it('orders migrations cleanly and contains zero destructive SQL', () => {
    const dir = path.join(process.cwd(), 'prisma', 'migrations');
    const names = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(names).toEqual([
      '20261225000000_baseline_schema',
      '20261226000000_phase1_card_workflow',
      '20261227000000_phase2_kyc_enrollment',
    ]);
    const raw = fs.readFileSync(path.join(dir, '20261227000000_phase2_kyc_enrollment', 'migration.sql'), 'utf-8');
    const sqlOnly = raw.split(/\r?\n/).filter((l) => !l.trim().startsWith('--')).join('\n').toUpperCase();
    expect(sqlOnly).not.toContain('DROP TABLE');
    expect(sqlOnly).not.toContain('TRUNCATE');
    expect(sqlOnly).not.toContain('DELETE FROM');
  });
});
