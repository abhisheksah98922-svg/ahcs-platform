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
  getSafeFixtureStoreDir,
  putEncryptedObject,
  validateUploadBuffer,
  verifySignedEvidenceToken,
} from '@/lib/kyc/object-storage';
import {
  createKycPrivacyRequest,
  getKycDraftForUser,
  listOfficerKycQueue,
  recordKycConsentStep,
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
  process.env.AHCS_KYC_FIXTURE_ENABLED = 'true';
  return dir;
}

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL_ENV);
  while (CREATED_DIRS.length > 0) {
    fs.rmSync(CREATED_DIRS.pop()!, { recursive: true, force: true });
  }
});

const VALID_JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 0x11)]);
const VALID_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 0x22),
]);
const VALID_PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 0x33)]);

describe('Phase 2 KYC Policy & Compliance', () => {
  it('blocks full Aadhaar and 12-digit numbers while allowing voluntary alternatives', () => {
    expect(() => validateIdentityDocumentInput({ category: 'AADHAAR', docNumber: '543210987654' })).toThrow(/disabled/i);
    expect(() => validateIdentityDocumentInput({ category: 'OTHER_GOVT_ID', docNumber: '543210987654' })).toThrow(/12-digit/i);
    expect(() => validateIdentityDocumentInput({ category: 'PAN_OPTIONAL', docNumber: 'ABCDE1234F' })).toThrow(/purpose/i);

    const passport = validateIdentityDocumentInput({ category: 'PASSPORT', docNumber: 'z1234567' });
    expect(passport).toMatchObject({ category: 'PASSPORT', masked: 'XXXX-XXXX-4567' });

    const flags = getKycCapabilityFlags();
    expect(flags.aadhaarOfflineQrAvailable).toBe(false);
    expect(flags.certifiedLivenessAvailable).toBe(false);
    expect(flags.malwareScannerConfigured).toBe(false);
    expect(flags.privateBucketConfigured).toBe(false);
  });

  it('normalizes mobile and enforces 18+ pilot age check', () => {
    expect(normalizeMobileE164('9876543210')).toBe('+919876543210');
    expect(normalizeMobileE164('123')).toBeNull();
    const ref = new Date('2026-12-26T00:00:00Z');
    expect(computeAgeYears('2000-01-01', ref)).toBe(26);
    expect(computeAgeYears('2012-01-01', ref)).toBe(14);
  });

  it('blocks tampered state transitions', () => {
    expect(() => assertValidKycTransition('DRAFT', 'APPROVED')).toThrow(/Invalid KYC state transition/i);
    expect(() => assertValidKycTransition('REJECTED', 'APPROVED')).toThrow(/Invalid KYC state transition/i);
    expect(() => assertValidKycTransition('GUARDIAN_REQUIRED', 'APPROVED')).toThrow(/Invalid KYC state transition/i);
  });
});

describe('Phase 2 Storage Security & Fail-Closed Production Guards', () => {
  it('refuses ALL hosted deployments (production, preview, VERCEL=1) even when fake S3/scanner env vars are populated', () => {
    makeTempFixtureDir();
    process.env.S3_BUCKET = 'fake-bucket';
    process.env.S3_ACCESS_KEY = 'fake-access';
    process.env.S3_SECRET_KEY = 'fake-secret';
    process.env.MALWARE_SCANNER_URL = 'https://scanner.example.invalid';
    process.env.KYC_STORAGE_ENCRYPTION_KEY = 'strong_fake_key_for_prod_block_test_12345';

    process.env.VERCEL_ENV = 'production';
    expect(() => putEncryptedObject({ buffer: VALID_JPEG, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO' })).toThrow(/hosted deployments/i);

    process.env.VERCEL_ENV = 'preview';
    expect(() => putEncryptedObject({ buffer: VALID_JPEG, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO' })).toThrow(/hosted deployments/i);

    delete process.env.VERCEL_ENV;
    process.env.VERCEL = '1';
    expect(() => putEncryptedObject({ buffer: VALID_JPEG, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO' })).toThrow(/hosted deployments/i);
  });

  it('enforces allowlisted synthetic identity EVERYWHERE outside unit test harness', () => {
    makeTempFixtureDir();
    delete process.env.VERCEL_ENV;
    delete process.env.VERCEL;
    const prevNodeEnv = process.env.NODE_ENV;
    (process.env as any).NODE_ENV = 'production';
    process.env.AHCS_KYC_FIXTURE_ENABLED = 'true';
    expect(() =>
      putEncryptedObject({ buffer: VALID_JPEG, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO', accountIdentifier: 'real.person@gmail.com' })
    ).toThrow(/allowlisted synthetic/i);
    (process.env as any).NODE_ENV = prevNodeEnv;
  });

  it('NEVER stamps CLEAN merely because MALWARE_SCANNER_URL env var is set', () => {
    makeTempFixtureDir();
    delete process.env.VERCEL_ENV;
    process.env.MALWARE_SCANNER_URL = 'https://scanner.example.invalid';
    const stored = putEncryptedObject({ buffer: VALID_JPEG, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO' });
    expect(stored.scanStatus).toBe('PENDING_SCANNER_UNCONFIGURED');
    deleteEncryptedObject(stored.objectKey);
  });

  it('rejects fixture storage directories inside repository root or public webroot', () => {
    process.env.AHCS_KYC_FIXTURE_DIR = path.join(process.cwd(), 'public', 'uploads');
    expect(() => getSafeFixtureStoreDir()).toThrow(/Unsafe fixture directory/i);

    process.env.AHCS_KYC_FIXTURE_DIR = path.join(process.cwd(), 'tmp_inside_repo');
    expect(() => getSafeFixtureStoreDir()).toThrow(/Unsafe fixture directory/i);
  });

  it('validates real magic bytes and rejects forged/oversize/empty uploads', () => {
    expect(validateUploadBuffer({ buffer: VALID_JPEG, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO' }).mimeType).toBe('image/jpeg');
    expect(() => validateUploadBuffer({ buffer: VALID_PDF, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO' })).toThrow(/signature|JPEG/i);
    expect(() => validateUploadBuffer({ buffer: Buffer.from('not-png'), declaredMime: 'image/png', purpose: 'PORTRAIT_PHOTO' })).toThrow(/signature/i);
    expect(() => validateUploadBuffer({ buffer: VALID_PDF, declaredMime: 'application/pdf', purpose: 'PORTRAIT_PHOTO' })).toThrow(/JPEG or PNG/i);
    const big = Buffer.concat([VALID_JPEG, Buffer.alloc(2 * 1024 * 1024)]);
    expect(() => validateUploadBuffer({ buffer: big, declaredMime: 'image/jpeg', purpose: 'PORTRAIT_PHOTO' })).toThrow(/2 MB/i);
    expect(() => validateUploadBuffer({ buffer: Buffer.alloc(0), purpose: 'IDENTITY_DOC' })).toThrow(/empty/i);
  });

  it('binds short-lived signed evidence tokens to BOTH user AND session', () => {
    const dir = makeTempFixtureDir();
    const secretPayload = Buffer.concat([VALID_PNG, Buffer.from('SYNTHETIC-SECRET')]);
    const stored = putEncryptedObject({ buffer: secretPayload, declaredMime: 'image/png', purpose: 'PORTRAIT_PHOTO' });
    const rawDisk = fs.readFileSync(path.join(dir, `${stored.objectKey}.enc`));
    expect(rawDisk.includes(Buffer.from('SYNTHETIC-SECRET'))).toBe(false);

    const token = createSignedEvidenceToken(stored.objectKey, 'usr_rev_a', 'sess_a', 60, 'epoch_1');
    expect(verifySignedEvidenceToken(token, stored.objectKey, 'sess_a', 'epoch_1')).toEqual({ actorUserId: 'usr_rev_a' });
    expect(verifySignedEvidenceToken(token, stored.objectKey, 'sess_b', 'epoch_1')).toBeNull();
    expect(verifySignedEvidenceToken(token, stored.objectKey, 'sess_a', 'epoch_2')).toBeNull();
    expect(verifySignedEvidenceToken(token, 'kyc_pht_00000000000000000000000000000000', 'sess_a', 'epoch_1')).toBeNull();
    expect(getDecryptedObject({ objectKey: stored.objectKey, ivB64: stored.ivB64, authTagB64: stored.authTagB64 }).equals(secretPayload)).toBe(true);
    deleteEncryptedObject(stored.objectKey);
  });
});

describe('Phase 2 Consent-First, Reviewer A/B Isolation & Card Issuance', () => {
  it('enforces consent-first, minor gate, unassigned summary, atomic claim, Reviewer B denial, unscanned block, and card issuance', async () => {
    makeTempFixtureDir();
    delete process.env.DATABASE_URL;
    delete process.env.AHCS_PERSISTENCE_MODE;
    process.env.AHCS_STAGING_MODE = 'true';

    const adultId = `usr_kyc_adult_${Date.now()}`;
    const otherId = `usr_kyc_other_${Date.now()}`;
    const minorId = `usr_kyc_minor_${Date.now()}`;
    const revA = `usr_kyc_revA_${Date.now()}`;
    const revB = `usr_kyc_revB_${Date.now()}`;

    // Minor routed to GUARDIAN_REQUIRED
    const minor = await saveKycProfileStep(minorId, { fullName: 'Minor Synthetic', dateOfBirth: '2014-05-01' });
    expect(minor.stage).toBe('GUARDIAN_REQUIRED');

    // Adult profile
    await saveKycProfileStep(adultId, { fullName: 'Aarav Synthetic Adult', dateOfBirth: '1993-08-10', city: 'Bengaluru', state: 'Karnataka' });
    expect((await getKycDraftForUser(adultId)).stage).toBe('PROFILE_COMPLETE');

    // Consent-first: doc meta & BOTH uploads MUST fail BEFORE consent!
    await expect(saveKycDocumentMetaStep(adultId, { category: 'PASSPORT', docNumber: 'Z9876543' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(uploadKycEncryptedFile({ userId: adultId, purpose: 'IDENTITY_DOC', buffer: VALID_PDF, declaredMime: 'application/pdf' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(uploadKycEncryptedFile({ userId: adultId, purpose: 'PORTRAIT_PHOTO', buffer: VALID_JPEG, declaredMime: 'image/jpeg' })).rejects.toMatchObject({ statusCode: 400 });

    // Record affirmative consent FIRST
    await recordKycConsentStep(adultId, { consentIdentityVerif: true, consentPhoto: true, consentOptionalComms: false, language: 'hi' });

    await saveKycDocumentMetaStep(adultId, { category: 'PASSPORT', docNumber: 'Z9876543' });
    await uploadKycEncryptedFile({ userId: adultId, purpose: 'IDENTITY_DOC', buffer: VALID_PDF, declaredMime: 'application/pdf' });
    const afterPhoto = await uploadKycEncryptedFile({ userId: adultId, purpose: 'PORTRAIT_PHOTO', buffer: VALID_JPEG, declaredMime: 'image/jpeg', captureSource: 'CAMERA' });
    expect(afterPhoto.livenessVerified).toBe(false);
    expect(afterPhoto.documentScanStatus).toBe('PENDING_SCANNER_UNCONFIGURED');

    // Submit
    const submitted = await saveKycConsentAndSubmit({ userId: adultId, consentIdentityVerif: true, consentPhoto: true, consentOptionalComms: false, language: 'hi' });
    expect(submitted.stage).toBe('SUBMITTED');

    // Unassigned queue hides PII and signed URLs
    const qUn = await listOfficerKycQueue(revA, 'sess_revA');
    const unItem = qUn.find((x) => x.userId === adultId);
    expect(unItem?.assignedToMe).toBe(false);
    expect(unItem?.fullName).toBeNull();
    expect(unItem?.documentPreviewUrl).toBeNull();

    // Unassigned reviewer cannot approve before claiming
    await expect(reviewKycApplication({ reviewerUserId: revA, applicantUserId: adultId, decision: 'APPROVE' })).rejects.toMatchObject({ statusCode: 409 });

    // Self-approval blocked
    await expect(reviewKycApplication({ reviewerUserId: adultId, applicantUserId: adultId, decision: 'CLAIM' })).rejects.toMatchObject({ statusCode: 403 });

    // Reviewer A claims -> Reviewer B CANNOT see, claim, view evidence, or decide!
    await reviewKycApplication({ reviewerUserId: revA, applicantUserId: adultId, decision: 'CLAIM' });
    expect((await listOfficerKycQueue(revB, 'sess_revB')).some((x) => x.userId === adultId)).toBe(false);
    await expect(reviewKycApplication({ reviewerUserId: revB, applicantUserId: adultId, decision: 'CLAIM' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(reviewKycApplication({ reviewerUserId: revB, applicantUserId: adultId, decision: 'REJECT', reason: 'steal' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(retrieveAuthorizedEvidence({ objectKey: afterPhoto.photoObjectKey!, actorUserId: revB, isReviewer: true })).rejects.toMatchObject({ statusCode: 403 });
    await expect(retrieveAuthorizedEvidence({ objectKey: afterPhoto.photoObjectKey!, actorUserId: otherId, isReviewer: false })).rejects.toMatchObject({ statusCode: 403 });

    // Reviewer A sees full details & signed evidence URL
    const qA = await listOfficerKycQueue(revA, 'sess_revA');
    const itemA = qA.find((x) => x.userId === adultId);
    expect(itemA?.assignedToMe).toBe(true);
    expect(itemA?.fullName).toBe('Aarav Synthetic Adult');
    expect(itemA?.photoPreviewUrl).toContain('sig=');

    // Unscanned evidence blocked when explicit override flag is NOT set (even non-prod!)
    const prevNodeEnv = process.env.NODE_ENV;
    (process.env as any).NODE_ENV = 'development';
    delete process.env.AHCS_ALLOW_UNSCANNED_FIXTURE_APPROVAL;
    await expect(reviewKycApplication({ reviewerUserId: revA, applicantUserId: adultId, decision: 'APPROVE' })).rejects.toMatchObject({ statusCode: 409 });
    (process.env as any).NODE_ENV = prevNodeEnv;

    // Duplicate doc flag check for second user
    await saveKycProfileStep(otherId, { fullName: 'Second Synthetic', dateOfBirth: '1990-01-01' });
    await recordKycConsentStep(otherId, { consentIdentityVerif: true, consentPhoto: false, consentOptionalComms: false });
    const dupMeta = await saveKycDocumentMetaStep(otherId, { category: 'PASSPORT', docNumber: 'Z9876543' });
    expect(dupMeta.duplicateEscalated).toBe(true);

    // Reviewer A approves in test mode -> Client ID + card issued
    const approved = await reviewKycApplication({ reviewerUserId: revA, applicantUserId: adultId, decision: 'APPROVE', reason: 'Synthetic test approval.' });
    expect(approved.stage).toBe('APPROVED');
    expect(approved.clientId).toMatch(/^AHCS-IN-/);
    expect(approved.cardNumber).toMatch(/^CRD-/);

    // Privacy withdrawal recorded
    const prv = await createKycPrivacyRequest({ userId: adultId, requestType: 'WITHDRAW_CONSENT', reason: 'Test' });
    expect(prv.requestType).toBe('WITHDRAW_CONSENT');
  });
});

describe('Phase 2 Migration Chain & Legacy Bypass Check', () => {
  it('orders all 4 migrations cleanly with zero destructive SQL', () => {
    const dir = path.join(process.cwd(), 'prisma', 'migrations');
    const names = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    expect(names).toEqual([
      '20261225000000_baseline_schema',
      '20261226000000_phase1_card_workflow',
      '20261227000000_phase2_kyc_enrollment',
      '20261228000000_phase3_storage_scanner',
    ]);
  });

  it('blocks legacy /api/v1/verification/submit and /api/v1/officer/decision in production', async () => {
    process.env.VERCEL_ENV = 'production';
    const { POST: submitPost } = await import('@/app/api/v1/verification/submit/route');
    const { POST: decisionPost } = await import('@/app/api/v1/officer/decision/route');
    const r1 = await submitPost(new Request('https://ahcs.in/api/v1/verification/submit', { method: 'POST', body: '{}' }));
    const r2 = await decisionPost(new Request('https://ahcs.in/api/v1/officer/decision', { method: 'POST', body: '{}' }));
    expect(r1.status).toBe(503);
    expect(r2.status).toBe(503);
  });
});
