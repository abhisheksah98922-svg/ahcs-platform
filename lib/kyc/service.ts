import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { EnrollmentDocCategory, KycStage, MalwareScanStatus } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { db as localDemoStore } from '@/lib/db/store';
import { generateAhcsClientId } from '@/lib/client-id';
import { generateCardActivationCode, generateSecureAccessToken } from '@/lib/tokens';
import { encryptQrToken, hashDocumentWithPepper, hashQrToken, signQrPayload } from '@/lib/security/qr-crypto';
import { CARD_VALIDITY_MS } from '@/lib/db/pg-workflow';
import {
  assertValidKycTransition,
  computeAgeYears,
  CONSENT_NOTICE_VERSION,
  EnrollmentDocCategoryValue,
  KycStageValue,
  RETENTION_POLICY_VERSION,
  validateIdentityDocumentInput,
} from './policy';
import {
  assertUploadAllowedInEnvironment,
  createSignedEvidenceToken,
  deleteEncryptedObject,
  generateOpaqueObjectKey,
  getDecryptedObject,
  getEncryptionKeyBuffer,
  getSafeFixtureStoreDir,
  isUnscannedFixtureApprovalAllowed,
  ObjectPurpose,
  putEncryptedObject,
  validateUploadBuffer,
  verifySignedEvidenceToken,
} from './object-storage';
import {
  getEvidenceRetentionDays,
  isLiveKycEnabled,
} from '@/lib/config/capabilities';
import {
  isEvidenceScanVerifiedClean,
  scanBufferWithClamav,
} from './clamav-scanner';
import {
  deleteS3Object,
  getS3DecryptedObject,
  putS3EncryptedObject,
} from './s3-storage';

export interface KycDraftView {
  userId: string;
  stage: KycStageValue;
  fullName: string | null;
  displayCardName: string | null;
  dateOfBirth: string | null;
  city: string | null;
  state: string | null;
  pinCode: string | null;
  isAdultConfirmed: boolean;
  guardianRequired: boolean;
  optionalEmail: string | null;
  optionalEmailVerifiedAt: string | null;
  selectedDocCategory: EnrollmentDocCategoryValue | null;
  docPurposeNote: string | null;
  docNumberMasked: string | null;
  hasDocumentUpload: boolean;
  documentObjectKey: string | null;
  documentScanStatus: string | null;
  hasPhotoUpload: boolean;
  photoObjectKey: string | null;
  photoCaptureSource: string | null;
  livenessVerified: boolean;
  consentIdentityVerif: boolean;
  consentPhoto: boolean;
  consentOptionalComms: boolean;
  consentNoticeVersion: string;
  retentionPolicyVersion: string;
  consentedAt: string | null;
  assignedReviewerId: string | null;
  resubmissionNote: string | null;
  rejectionReason: string | null;
  duplicateEscalated: boolean;
  lastStepCompleted: number;
  submittedAt: string | null;
  reviewedAt: string | null;
  clientId: string | null;
  cardStatus: string | null;
  updatedAt: string;
}

interface LocalObjectMeta {
  ownerUserId: string;
  objectKey: string;
  purpose: ObjectPurpose;
  mimeType: string;
  sizeBytes: number;
  sha256Hex: string;
  ivB64: string;
  authTagB64: string;
  evidenceVersion?: number;
  encryptionAadHash?: string | null;
  scanStatus: 'PENDING_SCANNER_UNCONFIGURED' | 'CLEAN';
  createdAt: string;
}

interface LocalConsentRow {
  id: string;
  userId: string;
  consentType: string;
  granted: boolean;
  noticeVersion: string;
  language: string;
  withdrawnAt: string | null;
  createdAt: string;
}

interface LocalPrivacyReq {
  id: string;
  userId: string;
  requestType: 'WITHDRAW_CONSENT' | 'CORRECT_DATA' | 'DELETE_DATA';
  reason: string | null;
  status: string;
  createdAt: string;
}

interface LocalKycFixtureData {
  drafts: Record<string, KycDraftView & { docNumberHash?: string | null }>;
  objects: Record<string, LocalObjectMeta>;
  consents: LocalConsentRow[];
  privacyRequests: LocalPrivacyReq[];
}

function getLocalFixturePath(): string {
  const dir = getSafeFixtureStoreDir();
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'kyc_metadata_fixture.json');
}

function readLocalFixture(): LocalKycFixtureData {
  if (isPersistentDbMode()) {
    throw new PersistentDatabaseError(
      'Local KYC fixture store is forbidden in persistent PostgreSQL mode.',
      503,
      'FIXTURE_FALLBACK_FORBIDDEN'
    );
  }
  const filePath = getLocalFixturePath();
  if (!fs.existsSync(filePath)) {
    return { drafts: {}, objects: {}, consents: [], privacyRequests: [] };
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return { drafts: {}, objects: {}, consents: [], privacyRequests: [] };
  }
}

function writeLocalFixture(data: LocalKycFixtureData): void {
  if (isPersistentDbMode()) {
    throw new PersistentDatabaseError(
      'Local KYC fixture store is forbidden in persistent PostgreSQL mode.',
      503,
      'FIXTURE_FALLBACK_FORBIDDEN'
    );
  }
  fs.writeFileSync(getLocalFixturePath(), JSON.stringify(data, null, 2));
}

function emptyDraft(userId: string): KycDraftView {
  return {
    userId,
    stage: 'OTP_VERIFIED',
    fullName: null,
    displayCardName: null,
    dateOfBirth: null,
    city: null,
    state: null,
    pinCode: null,
    isAdultConfirmed: false,
    guardianRequired: false,
    optionalEmail: null,
    optionalEmailVerifiedAt: null,
    selectedDocCategory: null,
    docPurposeNote: null,
    docNumberMasked: null,
    hasDocumentUpload: false,
    documentObjectKey: null,
    documentScanStatus: null,
    hasPhotoUpload: false,
    photoObjectKey: null,
    photoCaptureSource: null,
    livenessVerified: false,
    consentIdentityVerif: false,
    consentPhoto: false,
    consentOptionalComms: false,
    consentNoticeVersion: CONSENT_NOTICE_VERSION,
    retentionPolicyVersion: RETENTION_POLICY_VERSION,
    consentedAt: null,
    assignedReviewerId: null,
    resubmissionNote: null,
    rejectionReason: null,
    duplicateEscalated: false,
    lastStepCompleted: 1,
    submittedAt: null,
    reviewedAt: null,
    clientId: null,
    cardStatus: null,
    updatedAt: new Date().toISOString(),
  };
}

export async function getKycDraftForUser(userId: string): Promise<KycDraftView> {
  if (isPersistentDbMode()) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        kycDraft: true,
        clientIdRecord: {
          include: {
            cards: { where: { status: { not: 'REPLACED' } }, orderBy: { version: 'desc' }, take: 1 },
          },
        },
        encryptedObjects: true,
      },
    });
    if (!user) throw new PersistentDatabaseError('User not found.', 404, 'USER_NOT_FOUND');

    const d = user.kycDraft;
    const docMeta = d?.documentObjectKey
      ? user.encryptedObjects.find((o) => o.objectKey === d.documentObjectKey)
      : null;

    return {
      userId,
      stage: (d?.stage as KycStageValue) || 'OTP_VERIFIED',
      fullName: user.profile?.fullName || null,
      displayCardName: d?.displayCardName || user.profile?.fullName || null,
      dateOfBirth: user.profile?.dateOfBirth ? user.profile.dateOfBirth.toISOString().split('T')[0] : null,
      city: user.profile?.city || null,
      state: user.profile?.state || null,
      pinCode: user.profile?.pincode || null,
      isAdultConfirmed: Boolean(d?.isAdultConfirmed),
      guardianRequired: Boolean(d?.guardianRequired),
      optionalEmail: d?.optionalEmail || user.email || null,
      optionalEmailVerifiedAt: d?.optionalEmailVerifiedAt?.toISOString() || user.emailVerifiedAt?.toISOString() || null,
      selectedDocCategory: (d?.selectedDocCategory as EnrollmentDocCategoryValue) || null,
      docPurposeNote: d?.docPurposeNote || null,
      docNumberMasked: d?.docNumberMasked || null,
      hasDocumentUpload: Boolean(d?.documentObjectKey),
      documentObjectKey: d?.documentObjectKey || null,
      documentScanStatus: docMeta?.scanStatus || null,
      hasPhotoUpload: Boolean(d?.photoObjectKey),
      photoObjectKey: d?.photoObjectKey || null,
      photoCaptureSource: d?.photoCaptureSource || null,
      livenessVerified: false,
      consentIdentityVerif: Boolean(d?.consentIdentityVerif),
      consentPhoto: Boolean(d?.consentPhoto),
      consentOptionalComms: Boolean(d?.consentOptionalComms),
      consentNoticeVersion: d?.consentNoticeVersion || CONSENT_NOTICE_VERSION,
      retentionPolicyVersion: d?.retentionPolicyVersion || RETENTION_POLICY_VERSION,
      consentedAt: d?.consentedAt?.toISOString() || null,
      assignedReviewerId: d?.assignedReviewerId || null,
      resubmissionNote: d?.resubmissionNote || null,
      rejectionReason: d?.rejectionReason || null,
      duplicateEscalated: Boolean(d?.duplicateEscalated),
      lastStepCompleted: d?.lastStepCompleted || 1,
      submittedAt: d?.submittedAt?.toISOString() || null,
      reviewedAt: d?.reviewedAt?.toISOString() || null,
      clientId: user.clientIdRecord?.clientId || null,
      cardStatus: user.clientIdRecord?.cards?.[0]?.status || null,
      updatedAt: (d?.updatedAt || user.updatedAt).toISOString(),
    };
  }

  const fixture = readLocalFixture();
  const draft = fixture.drafts[userId] || emptyDraft(userId);
  const account = localDemoStore.findAccountByUserId(userId);
  const cid = account ? localDemoStore.findClientIdByAccountId(account.id) : undefined;
  const card = account ? localDemoStore.findCardByAccountId(account.id) : undefined;
  const docMeta = draft.documentObjectKey ? fixture.objects[draft.documentObjectKey] : undefined;

  return {
    ...draft,
    livenessVerified: false,
    documentScanStatus: docMeta?.scanStatus || draft.documentScanStatus || null,
    clientId: cid?.clientId || draft.clientId || null,
    cardStatus: card?.status || draft.cardStatus || null,
  };
}

/**
 * Consent-First Gate: saves explicit affirmative consent BEFORE any identity document
 * upload or portrait camera capture/upload is allowed by the server.
 */
export async function recordKycConsentStep(
  userId: string,
  params: {
    consentIdentityVerif: boolean;
    consentPhoto: boolean;
    consentOptionalComms: boolean;
    language?: string;
    ipAddress?: string | null;
    userAgent?: string | null;
  }
): Promise<KycDraftView> {
  const lang = params.language === 'hi' ? 'hi' : 'en';

  if (isPersistentDbMode()) {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.kycEnrollmentDraft.findUnique({ where: { userId } });
      if (existing && (existing.stage === 'APPROVED' || existing.stage === 'REJECTED')) {
        throw new PersistentDatabaseError('Finalized KYC applications cannot be modified.', 409, 'KYC_FINALIZED');
      }

      const now = new Date();
      await tx.kycEnrollmentDraft.upsert({
        where: { userId },
        update: {
          consentIdentityVerif: Boolean(params.consentIdentityVerif),
          consentPhoto: Boolean(params.consentPhoto),
          consentOptionalComms: Boolean(params.consentOptionalComms),
          consentNoticeVersion: CONSENT_NOTICE_VERSION,
          retentionPolicyVersion: RETENTION_POLICY_VERSION,
          consentedAt: params.consentIdentityVerif || params.consentPhoto ? now : existing?.consentedAt || null,
        },
        create: {
          userId,
          stage: 'OTP_VERIFIED',
          consentIdentityVerif: Boolean(params.consentIdentityVerif),
          consentPhoto: Boolean(params.consentPhoto),
          consentOptionalComms: Boolean(params.consentOptionalComms),
          consentNoticeVersion: CONSENT_NOTICE_VERSION,
          retentionPolicyVersion: RETENTION_POLICY_VERSION,
          consentedAt: params.consentIdentityVerif || params.consentPhoto ? now : null,
        },
      });

      const entries = [
        { type: 'IDENTITY_VERIFICATION', granted: Boolean(params.consentIdentityVerif) },
        { type: 'PORTRAIT_CAPTURE', granted: Boolean(params.consentPhoto) },
        { type: 'OPTIONAL_COMMS', granted: Boolean(params.consentOptionalComms) },
      ];
      await tx.kycConsentRecord.createMany({
        data: entries.map((e) => ({
          userId,
          consentType: e.type,
          granted: e.granted,
          noticeVersion: CONSENT_NOTICE_VERSION,
          language: lang,
          ipAddress: params.ipAddress || null,
          userAgent: params.userAgent || null,
        })),
      });

      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'KYC_CONSENT_UPDATED',
          entityType: 'KycEnrollmentDraft',
          entityId: userId,
          ipAddress: params.ipAddress || null,
          userAgent: params.userAgent || null,
          metadata: {
            identityConsent: Boolean(params.consentIdentityVerif),
            photoConsent: Boolean(params.consentPhoto),
            optionalComms: Boolean(params.consentOptionalComms),
            noticeVersion: CONSENT_NOTICE_VERSION,
          },
        },
      });
    });

    return getKycDraftForUser(userId);
  }

  const fixture = readLocalFixture();
  const current = fixture.drafts[userId] || emptyDraft(userId);
  if (current.stage === 'APPROVED' || current.stage === 'REJECTED') {
    throw new PersistentDatabaseError('Finalized KYC applications cannot be modified.', 409, 'KYC_FINALIZED');
  }
  const nowIso = new Date().toISOString();
  fixture.drafts[userId] = {
    ...current,
    consentIdentityVerif: Boolean(params.consentIdentityVerif),
    consentPhoto: Boolean(params.consentPhoto),
    consentOptionalComms: Boolean(params.consentOptionalComms),
    consentNoticeVersion: CONSENT_NOTICE_VERSION,
    retentionPolicyVersion: RETENTION_POLICY_VERSION,
    consentedAt: params.consentIdentityVerif || params.consentPhoto ? nowIso : current.consentedAt,
    updatedAt: nowIso,
  };
  fixture.consents.push(
    { id: crypto.randomUUID(), userId, consentType: 'IDENTITY_VERIFICATION', granted: Boolean(params.consentIdentityVerif), noticeVersion: CONSENT_NOTICE_VERSION, language: lang, withdrawnAt: null, createdAt: nowIso },
    { id: crypto.randomUUID(), userId, consentType: 'PORTRAIT_CAPTURE', granted: Boolean(params.consentPhoto), noticeVersion: CONSENT_NOTICE_VERSION, language: lang, withdrawnAt: null, createdAt: nowIso },
    { id: crypto.randomUUID(), userId, consentType: 'OPTIONAL_COMMS', granted: Boolean(params.consentOptionalComms), noticeVersion: CONSENT_NOTICE_VERSION, language: lang, withdrawnAt: null, createdAt: nowIso }
  );
  writeLocalFixture(fixture);
  return getKycDraftForUser(userId);
}

export async function saveKycProfileStep(
  userId: string,
  input: {
    fullName: string;
    dateOfBirth: string;
    displayCardName?: string;
    city?: string;
    state?: string;
    pinCode?: string;
    optionalEmail?: string;
  }
): Promise<KycDraftView> {
  const fullName = (input.fullName || '').trim();
  if (fullName.length < 2 || fullName.length > 80) {
    throw new PersistentDatabaseError('Please enter your full legal name (2–80 characters).', 400, 'INVALID_NAME');
  }
  const age = computeAgeYears(input.dateOfBirth);
  if (age === null || age > 125) {
    throw new PersistentDatabaseError('Please enter a valid date of birth.', 400, 'INVALID_DOB');
  }

  const isMinor = age < 18;
  const displayCardName = (input.displayCardName || fullName).trim().slice(0, 32);
  const city = (input.city || '').trim();
  const state = (input.state || '').trim();
  const pinCode = (input.pinCode || '').trim().replace(/[^0-9]/g, '').slice(0, 6);
  const optionalEmail = (input.optionalEmail || '').trim().toLowerCase() || null;

  if (isPersistentDbMode()) {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.kycEnrollmentDraft.findUnique({ where: { userId } });
      if (existing && (existing.stage === 'APPROVED' || existing.stage === 'REJECTED')) {
        throw new PersistentDatabaseError('Finalized KYC applications cannot be edited.', 409, 'KYC_FINALIZED');
      }
      if (existing && (existing.stage === 'SUBMITTED' || existing.stage === 'UNDER_REVIEW')) {
        throw new PersistentDatabaseError('Application is currently under review and locked.', 409, 'KYC_LOCKED');
      }

      const nextStage: KycStage = isMinor ? 'GUARDIAN_REQUIRED' : 'PROFILE_COMPLETE';

      await tx.profile.upsert({
        where: { userId },
        update: { fullName, dateOfBirth: new Date(input.dateOfBirth), city, state, pincode: pinCode },
        create: {
          userId,
          fullName,
          dateOfBirth: new Date(input.dateOfBirth),
          gender: 'PREFER_NOT_TO_SAY',
          addressLine1: '',
          city,
          state,
          pincode: pinCode,
          emergencyContactName: '',
          emergencyContactPhone: '',
        },
      });

      await tx.kycEnrollmentDraft.upsert({
        where: { userId },
        update: {
          stage: nextStage,
          displayCardName,
          isAdultConfirmed: !isMinor,
          guardianRequired: isMinor,
          optionalEmail,
          lastStepCompleted: Math.max(existing?.lastStepCompleted || 1, 2),
        },
        create: {
          userId,
          stage: nextStage,
          displayCardName,
          isAdultConfirmed: !isMinor,
          guardianRequired: isMinor,
          optionalEmail,
          lastStepCompleted: 2,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: isMinor ? 'KYC_MINOR_ROUTED_GUARDIAN' : 'KYC_PROFILE_SAVED',
          entityType: 'KycEnrollmentDraft',
          entityId: userId,
          metadata: { isMinor, lastStepCompleted: 2 },
        },
      });
    });

    return getKycDraftForUser(userId);
  }

  const fixture = readLocalFixture();
  const current = fixture.drafts[userId] || emptyDraft(userId);
  if (current.stage === 'APPROVED' || current.stage === 'REJECTED') {
    throw new PersistentDatabaseError('Finalized KYC applications cannot be edited.', 409, 'KYC_FINALIZED');
  }
  if (current.stage === 'SUBMITTED' || current.stage === 'UNDER_REVIEW') {
    throw new PersistentDatabaseError('Application is currently under review and locked.', 409, 'KYC_LOCKED');
  }

  fixture.drafts[userId] = {
    ...current,
    stage: isMinor ? 'GUARDIAN_REQUIRED' : 'PROFILE_COMPLETE',
    fullName,
    displayCardName,
    dateOfBirth: input.dateOfBirth,
    city: city || null,
    state: state || null,
    pinCode: pinCode || null,
    isAdultConfirmed: !isMinor,
    guardianRequired: isMinor,
    optionalEmail,
    lastStepCompleted: Math.max(current.lastStepCompleted || 1, 2),
    updatedAt: new Date().toISOString(),
  };
  writeLocalFixture(fixture);

  const account = localDemoStore.findAccountByUserId(userId);
  if (account) {
    localDemoStore.upsertProfile({
      accountId: account.id,
      fullName,
      dateOfBirth: input.dateOfBirth,
      gender: 'PREFER_NOT_TO_SAY',
      bloodGroup: 'UNKNOWN',
      bloodGroupSource: 'UNKNOWN',
      addressLine1: '',
      district: city || 'Pending',
      stateProvince: state || 'Pending',
      pinCode: pinCode || '',
      countryCode: 'IN',
      emergencyContactName: '',
      emergencyContactPhone: '',
      emergencyContactRelation: '',
    });
  }

  return getKycDraftForUser(userId);
}

export async function saveKycDocumentMetaStep(
  userId: string,
  input: { category: string; docNumber: string; purposeNote?: string }
): Promise<KycDraftView> {
  const validated = validateIdentityDocumentInput(input);
  const docHash = hashDocumentWithPepper(validated.category, validated.normalized);

  if (isPersistentDbMode()) {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.kycEnrollmentDraft.findUnique({ where: { userId } });
      if (!existing || existing.guardianRequired) {
        throw new PersistentDatabaseError('Complete the 18+ applicant profile step first.', 400, 'PROFILE_STEP_REQUIRED');
      }
      if (!existing.consentIdentityVerif) {
        throw new PersistentDatabaseError(
          'Identity verification consent must be affirmatively granted before providing document details.',
          400,
          'CONSENT_REQUIRED_BEFORE_UPLOAD'
        );
      }
      if (['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'].includes(existing.stage)) {
        throw new PersistentDatabaseError('Application cannot be modified in its current stage.', 409, 'KYC_LOCKED');
      }

      const dup = await tx.kycEnrollmentDraft.findFirst({
        where: { docNumberHash: docHash, userId: { not: userId } },
        select: { id: true },
      });

      await tx.kycEnrollmentDraft.update({
        where: { userId },
        data: {
          stage: existing.documentObjectKey ? 'PHOTO_PENDING' : 'DOCUMENT_PENDING',
          selectedDocCategory: validated.category as EnrollmentDocCategory,
          docPurposeNote: validated.purposeNote,
          docNumberMasked: validated.masked,
          docNumberHash: docHash,
          duplicateEscalated: Boolean(dup),
          lastStepCompleted: Math.max(existing.lastStepCompleted, 3),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'KYC_DOCUMENT_META_SAVED',
          entityType: 'KycEnrollmentDraft',
          entityId: userId,
          metadata: { category: validated.category, duplicateFlag: Boolean(dup) },
        },
      });
    });

    return getKycDraftForUser(userId);
  }

  const fixture = readLocalFixture();
  const current = fixture.drafts[userId] || emptyDraft(userId);
  if (current.guardianRequired || current.lastStepCompleted < 2) {
    throw new PersistentDatabaseError('Complete the 18+ applicant profile step first.', 400, 'PROFILE_STEP_REQUIRED');
  }
  if (!current.consentIdentityVerif) {
    throw new PersistentDatabaseError(
      'Identity verification consent must be affirmatively granted before providing document details.',
      400,
      'CONSENT_REQUIRED_BEFORE_UPLOAD'
    );
  }
  if (['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'].includes(current.stage)) {
    throw new PersistentDatabaseError('Application cannot be modified in its current stage.', 409, 'KYC_LOCKED');
  }

  const duplicateFound = Object.values(fixture.drafts).some(
    (d) => d.userId !== userId && d.docNumberHash === docHash
  );

  fixture.drafts[userId] = {
    ...current,
    stage: current.documentObjectKey ? 'PHOTO_PENDING' : 'DOCUMENT_PENDING',
    selectedDocCategory: validated.category,
    docPurposeNote: validated.purposeNote,
    docNumberMasked: validated.masked,
    docNumberHash: docHash,
    duplicateEscalated: duplicateFound,
    lastStepCompleted: Math.max(current.lastStepCompleted, 3),
    updatedAt: new Date().toISOString(),
  };
  writeLocalFixture(fixture);
  return getKycDraftForUser(userId);
}

export async function uploadKycEncryptedFile(params: {
  userId: string;
  accountIdentifier?: string | null;
  purpose: ObjectPurpose;
  buffer: Buffer;
  declaredMime?: string;
  captureSource?: 'CAMERA' | 'UPLOAD';
}): Promise<KycDraftView> {
  // 1. Check consent BEFORE storing anything!
  const currentDraft = await getKycDraftForUser(params.userId);
  if (currentDraft.guardianRequired || currentDraft.lastStepCompleted < 2) {
    throw new PersistentDatabaseError('Complete adult profile step first.', 400, 'PROFILE_STEP_REQUIRED');
  }
  if (['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'].includes(currentDraft.stage)) {
    throw new PersistentDatabaseError('Application is locked in its current stage.', 409, 'KYC_LOCKED');
  }
  if (params.purpose === 'IDENTITY_DOC' && !currentDraft.consentIdentityVerif) {
    throw new PersistentDatabaseError(
      'Identity verification consent is required BEFORE uploading an identity document.',
      400,
      'CONSENT_REQUIRED_BEFORE_UPLOAD'
    );
  }
  if (params.purpose === 'PORTRAIT_PHOTO' && !currentDraft.consentPhoto) {
    throw new PersistentDatabaseError(
      'Portrait photograph consent is required BEFORE capturing or uploading a portrait.',
      400,
      'CONSENT_REQUIRED_BEFORE_UPLOAD'
    );
  }

  // 2. Determine storage backend (strictly S3_PRIVATE when live KYC gate is ON;
  //    LOCAL_FIXTURE only in isolated non-hosted local/CI; otherwise HTTP 503 fail-closed)
  const backendMode = assertUploadAllowedInEnvironment(params.accountIdentifier);
  const nextEvidenceVersion =
    (params.purpose === 'IDENTITY_DOC' ? currentDraft.documentObjectKey : currentDraft.photoObjectKey)
      ? 2
      : 1;

  if (backendMode === 'S3_PRIVATE') {
    const validated = validateUploadBuffer({
      buffer: params.buffer,
      declaredMime: params.declaredMime,
      purpose: params.purpose,
    });
    const objectKey = generateOpaqueObjectKey(params.purpose);
    const key = getEncryptionKeyBuffer(true);

    // 2a. Mandatory private ClamAV scan bound to SHA-256 + evidenceVersion
    const scanResult = await scanBufferWithClamav({
      buffer: params.buffer,
      expectedSha256Hex: validated.sha256Hex,
      evidenceVersion: nextEvidenceVersion,
    });

    if (scanResult.status === 'REJECTED') {
      if (isPersistentDbMode()) {
        await prisma.auditLog.create({
          data: {
            actorId: params.userId,
            action: 'KYC_UPLOAD_MALWARE_REJECTED',
            entityType: 'EncryptedObjectMeta',
            entityId: objectKey,
            metadata: {
              purpose: params.purpose,
              engine: scanResult.engine,
              verdictDetail: scanResult.verdictDetail,
              evidenceVersion: nextEvidenceVersion,
            },
          },
        });
      }
      throw new PersistentDatabaseError(
        'Uploaded file failed security screening and was rejected.',
        422,
        'MALWARE_DETECTED'
      );
    }

    // 2b. Encrypt with dedicated key + metadata-bound AAD and write to private S3 bucket
    const s3Stored = await putS3EncryptedObject({
      objectKey,
      plaintext: params.buffer,
      key,
      aadContext: {
        objectKey,
        ownerUserId: params.userId,
        purpose: params.purpose,
        sha256Hex: validated.sha256Hex,
        evidenceVersion: nextEvidenceVersion,
        mimeType: validated.mimeType,
      },
    });

    const retentionUntil = new Date(Date.now() + getEvidenceRetentionDays() * 24 * 60 * 60 * 1000);

    try {
      await prisma.$transaction(async (tx) => {
        await tx.encryptedObjectMeta.create({
          data: {
            ownerUserId: params.userId,
            objectKey,
            purpose: params.purpose,
            mimeType: validated.mimeType,
            sizeBytes: validated.sizeBytes,
            sha256Hex: validated.sha256Hex,
            ivB64: s3Stored.ivB64,
            authTagB64: s3Stored.authTagB64,
            encryptionScheme: 'AES-256-GCM',
            evidenceVersion: nextEvidenceVersion,
            storageBackend: 'S3_PRIVATE',
            encryptionAadHash: s3Stored.aadHash,
            scanStatus: scanResult.status as MalwareScanStatus,
            scanEngine: scanResult.engine,
            scanSignatureVersion: scanResult.signatureVersion,
            scanSha256Bound: scanResult.sha256Bound,
            scanEvidenceVersion: scanResult.evidenceVersion,
            scanVerdictDetail: scanResult.verdictDetail,
            scannedAt: new Date(scanResult.scannedAt),
            quarantinedAt: scanResult.status === 'QUARANTINED' ? new Date() : null,
            retentionUntil,
          },
        });

        // Do NOT attach quarantined objects to draft for reviewer access
        if (scanResult.status === 'CLEAN') {
          await tx.kycEnrollmentDraft.update({
            where: { userId: params.userId },
            data:
              params.purpose === 'IDENTITY_DOC'
                ? {
                    documentObjectKey: objectKey,
                    stage: 'PHOTO_PENDING',
                    lastStepCompleted: Math.max(currentDraft.lastStepCompleted, 3),
                  }
                : {
                    photoObjectKey: objectKey,
                    photoCaptureSource: params.captureSource || 'UPLOAD',
                    livenessVerified: false,
                    lastStepCompleted: Math.max(currentDraft.lastStepCompleted, 4),
                  },
          });
        }

        await tx.auditLog.create({
          data: {
            actorId: params.userId,
            action: params.purpose === 'IDENTITY_DOC' ? 'KYC_DOC_UPLOADED_S3' : 'KYC_PHOTO_UPLOADED_S3',
            entityType: 'EncryptedObjectMeta',
            entityId: objectKey,
            metadata: {
              purpose: params.purpose,
              mimeType: validated.mimeType,
              sizeBytes: validated.sizeBytes,
              storageBackend: 'S3_PRIVATE',
              scanStatus: scanResult.status,
              scanEngine: scanResult.engine,
              evidenceVersion: nextEvidenceVersion,
            },
          },
        });
      });
    } catch (err) {
      await deleteS3Object(objectKey);
      throw err;
    }

    if (scanResult.status !== 'CLEAN') {
      throw new PersistentDatabaseError(
        'Uploaded evidence has been quarantined because security scanning could not verify it as clean.',
        503,
        'EVIDENCE_QUARANTINED_SCANNER_UNAVAILABLE'
      );
    }

    return getKycDraftForUser(params.userId);
  }

  // 3. Isolated local/CI synthetic fixture mode (metadata-bound AAD enabled, still unscanned!)
  const stored = putEncryptedObject({
    buffer: params.buffer,
    declaredMime: params.declaredMime,
    purpose: params.purpose,
    accountIdentifier: params.accountIdentifier,
    ownerUserId: params.userId,
    evidenceVersion: nextEvidenceVersion,
  });

  if (isPersistentDbMode()) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.encryptedObjectMeta.create({
          data: {
            ownerUserId: params.userId,
            objectKey: stored.objectKey,
            purpose: params.purpose,
            mimeType: stored.mimeType,
            sizeBytes: stored.sizeBytes,
            sha256Hex: stored.sha256Hex,
            ivB64: stored.ivB64,
            authTagB64: stored.authTagB64,
            encryptionScheme: stored.encryptionScheme,
            evidenceVersion: nextEvidenceVersion,
            storageBackend: 'LOCAL_FIXTURE',
            encryptionAadHash: stored.encryptionAadHash,
            scanStatus: stored.scanStatus as MalwareScanStatus,
          },
        });

        await tx.kycEnrollmentDraft.update({
          where: { userId: params.userId },
          data:
            params.purpose === 'IDENTITY_DOC'
              ? {
                  documentObjectKey: stored.objectKey,
                  stage: 'PHOTO_PENDING',
                  lastStepCompleted: Math.max(currentDraft.lastStepCompleted, 3),
                }
              : {
                  photoObjectKey: stored.objectKey,
                  photoCaptureSource: params.captureSource || 'UPLOAD',
                  livenessVerified: false,
                  lastStepCompleted: Math.max(currentDraft.lastStepCompleted, 4),
                },
        });

        await tx.auditLog.create({
          data: {
            actorId: params.userId,
            action: params.purpose === 'IDENTITY_DOC' ? 'KYC_DOC_UPLOADED' : 'KYC_PHOTO_UPLOADED',
            entityType: 'EncryptedObjectMeta',
            entityId: stored.objectKey,
            metadata: {
              purpose: params.purpose,
              mimeType: stored.mimeType,
              sizeBytes: stored.sizeBytes,
              scanStatus: stored.scanStatus,
              captureSource: params.purpose === 'PORTRAIT_PHOTO' ? params.captureSource || 'UPLOAD' : undefined,
            },
          },
        });
      });
    } catch (err) {
      deleteEncryptedObject(stored.objectKey);
      throw err;
    }

    return getKycDraftForUser(params.userId);
  }

  const fixture = readLocalFixture();
  const current = fixture.drafts[params.userId] || emptyDraft(params.userId);
  fixture.objects[stored.objectKey] = {
    ownerUserId: params.userId,
    objectKey: stored.objectKey,
    purpose: params.purpose,
    mimeType: stored.mimeType,
    sizeBytes: stored.sizeBytes,
    sha256Hex: stored.sha256Hex,
    ivB64: stored.ivB64,
    authTagB64: stored.authTagB64,
    evidenceVersion: nextEvidenceVersion,
    encryptionAadHash: stored.encryptionAadHash,
    scanStatus: stored.scanStatus,
    createdAt: new Date().toISOString(),
  };
  fixture.drafts[params.userId] = {
    ...current,
    ...(params.purpose === 'IDENTITY_DOC'
      ? {
          documentObjectKey: stored.objectKey,
          documentScanStatus: stored.scanStatus,
          hasDocumentUpload: true,
          stage: 'PHOTO_PENDING' as KycStageValue,
          lastStepCompleted: Math.max(current.lastStepCompleted, 3),
        }
      : {
          photoObjectKey: stored.objectKey,
          photoCaptureSource: params.captureSource || 'UPLOAD',
          livenessVerified: false,
          hasPhotoUpload: true,
          lastStepCompleted: Math.max(current.lastStepCompleted, 4),
        }),
    updatedAt: new Date().toISOString(),
  };
  writeLocalFixture(fixture);
  return getKycDraftForUser(params.userId);
}

export async function saveKycConsentAndSubmit(params: {
  userId: string;
  consentIdentityVerif: boolean;
  consentPhoto: boolean;
  consentOptionalComms: boolean;
  language?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<KycDraftView> {
  if (process.env.VERCEL_ENV === 'production' && !isLiveKycEnabled()) {
    throw new PersistentDatabaseError(
      'KYC submission is disabled in production until private S3 storage, private ClamAV scanning, legal retention approval, and live SMS OTP are enabled.',
      503,
      'KYC_SUBMISSION_DISABLED_PROD'
    );
  }
  if (!params.consentIdentityVerif || !params.consentPhoto) {
    throw new PersistentDatabaseError(
      'Both identity verification consent and portrait photograph consent must be affirmatively checked before submission.',
      400,
      'MISSING_REQUIRED_CONSENT'
    );
  }

  const lang = params.language === 'hi' ? 'hi' : 'en';

  if (isPersistentDbMode()) {
    await prisma.$transaction(async (tx) => {
      const draft = await tx.kycEnrollmentDraft.findUnique({ where: { userId: params.userId } });
      if (!draft) throw new PersistentDatabaseError('No enrollment draft found.', 400, 'DRAFT_NOT_FOUND');
      if (draft.guardianRequired) {
        throw new PersistentDatabaseError('Minors (<18) are routed to manual guardian consent review.', 400, 'GUARDIAN_WORKFLOW_REQUIRED');
      }
      if (!draft.selectedDocCategory || !draft.documentObjectKey) {
        throw new PersistentDatabaseError('Upload one valid identity proof document before submitting.', 400, 'DOCUMENT_REQUIRED');
      }
      if (!draft.photoObjectKey) {
        throw new PersistentDatabaseError('Upload or capture a portrait photograph before submitting.', 400, 'PHOTO_REQUIRED');
      }
      assertValidKycTransition(draft.stage as KycStageValue, 'SUBMITTED');

      const now = new Date();
      await tx.kycConsentRecord.createMany({
        data: [
          { userId: params.userId, consentType: 'IDENTITY_VERIFICATION', granted: true, noticeVersion: CONSENT_NOTICE_VERSION, language: lang, ipAddress: params.ipAddress || null, userAgent: params.userAgent || null },
          { userId: params.userId, consentType: 'PORTRAIT_CAPTURE', granted: true, noticeVersion: CONSENT_NOTICE_VERSION, language: lang, ipAddress: params.ipAddress || null, userAgent: params.userAgent || null },
          { userId: params.userId, consentType: 'OPTIONAL_COMMS', granted: Boolean(params.consentOptionalComms), noticeVersion: CONSENT_NOTICE_VERSION, language: lang, ipAddress: params.ipAddress || null, userAgent: params.userAgent || null },
        ],
      });

      await tx.kycEnrollmentDraft.update({
        where: { userId: params.userId },
        data: {
          stage: 'SUBMITTED',
          assignedReviewerId: null, // Reset assignment on resubmission for fresh atomic claim
          consentIdentityVerif: true,
          consentPhoto: true,
          consentOptionalComms: Boolean(params.consentOptionalComms),
          consentNoticeVersion: CONSENT_NOTICE_VERSION,
          retentionPolicyVersion: RETENTION_POLICY_VERSION,
          consentedAt: now,
          submittedAt: now,
          resubmissionNote: null,
          lastStepCompleted: 5,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: params.userId,
          action: 'KYC_SUBMITTED',
          entityType: 'KycEnrollmentDraft',
          entityId: params.userId,
          ipAddress: params.ipAddress || null,
          userAgent: params.userAgent || null,
          metadata: { noticeVersion: CONSENT_NOTICE_VERSION, optionalComms: Boolean(params.consentOptionalComms), duplicateEscalated: draft.duplicateEscalated },
        },
      });
    });

    return getKycDraftForUser(params.userId);
  }

  const fixture = readLocalFixture();
  const draft = fixture.drafts[params.userId];
  if (!draft) throw new PersistentDatabaseError('No enrollment draft found.', 400, 'DRAFT_NOT_FOUND');
  if (draft.guardianRequired) throw new PersistentDatabaseError('Minors (<18) are routed to manual guardian consent review.', 400, 'GUARDIAN_WORKFLOW_REQUIRED');
  if (!draft.selectedDocCategory || !draft.documentObjectKey) throw new PersistentDatabaseError('Upload one valid identity proof document before submitting.', 400, 'DOCUMENT_REQUIRED');
  if (!draft.photoObjectKey) throw new PersistentDatabaseError('Upload or capture a portrait photograph before submitting.', 400, 'PHOTO_REQUIRED');
  assertValidKycTransition(draft.stage, 'SUBMITTED');

  const nowIso = new Date().toISOString();
  fixture.drafts[params.userId] = {
    ...draft,
    stage: 'SUBMITTED',
    assignedReviewerId: null,
    consentIdentityVerif: true,
    consentPhoto: true,
    consentOptionalComms: Boolean(params.consentOptionalComms),
    consentNoticeVersion: CONSENT_NOTICE_VERSION,
    retentionPolicyVersion: RETENTION_POLICY_VERSION,
    consentedAt: nowIso,
    submittedAt: nowIso,
    resubmissionNote: null,
    lastStepCompleted: 5,
    updatedAt: nowIso,
  };
  writeLocalFixture(fixture);
  return getKycDraftForUser(params.userId);
}

export async function createKycPrivacyRequest(params: {
  userId: string;
  requestType: 'WITHDRAW_CONSENT' | 'CORRECT_DATA' | 'DELETE_DATA';
  reason?: string;
}) {
  if (!['WITHDRAW_CONSENT', 'CORRECT_DATA', 'DELETE_DATA'].includes(params.requestType)) {
    throw new PersistentDatabaseError('Invalid privacy request type.', 400, 'INVALID_REQUEST_TYPE');
  }

  if (isPersistentDbMode()) {
    return prisma.$transaction(async (tx) => {
      const req = await tx.privacyRequest.create({
        data: { userId: params.userId, requestType: params.requestType, reason: params.reason?.trim() || null },
      });
      if (params.requestType === 'WITHDRAW_CONSENT') {
        await tx.kycConsentRecord.updateMany({ where: { userId: params.userId, withdrawnAt: null }, data: { withdrawnAt: new Date() } });
      }
      await tx.auditLog.create({
        data: { actorId: params.userId, action: `PRIVACY_${params.requestType}`, entityType: 'PrivacyRequest', entityId: req.id, metadata: { requestType: params.requestType } },
      });
      return req;
    });
  }

  const fixture = readLocalFixture();
  const row: LocalPrivacyReq = {
    id: `prv_${crypto.randomBytes(8).toString('hex')}`,
    userId: params.userId,
    requestType: params.requestType,
    reason: params.reason?.trim() || null,
    status: 'OPEN',
    createdAt: new Date().toISOString(),
  };
  fixture.privacyRequests.push(row);
  if (params.requestType === 'WITHDRAW_CONSENT') {
    for (const c of fixture.consents) {
      if (c.userId === params.userId && !c.withdrawnAt) c.withdrawnAt = new Date().toISOString();
    }
  }
  writeLocalFixture(fixture);
  return row;
}

/**
 * Enforces STRICT owner OR currently-assigned reviewer check on EVERY evidence fetch.
 * Reviewers MUST present a valid short-lived signed token bound to (objectKey, userId,
 * sessionId, assignmentEpoch); resubmission invalidates all prior tokens immediately.
 */
export async function retrieveAuthorizedEvidence(params: {
  objectKey: string;
  actorUserId: string;
  isReviewer: boolean;
  sessionId?: string;
  signedToken?: string | null;
}): Promise<{ buffer: Buffer; mimeType: string }> {
  const hosted =
    process.env.VERCEL_ENV === 'production' ||
    process.env.VERCEL_ENV === 'preview' ||
    Boolean(process.env.VERCEL);

  if (hosted && !isLiveKycEnabled()) {
    throw new PersistentDatabaseError(
      'Private KYC evidence retrieval is disabled on hosted deployments until live KYC prerequisites and feature flag are enabled.',
      503,
      'PRIVATE_STORAGE_NOT_IMPLEMENTED'
    );
  }

  if (isPersistentDbMode()) {
    const meta = await prisma.encryptedObjectMeta.findUnique({ where: { objectKey: params.objectKey } });
    if (!meta || meta.deletedAt) throw new PersistentDatabaseError('Evidence object not found.', 404, 'OBJECT_NOT_FOUND');

    const isOwner = meta.ownerUserId === params.actorUserId;
    if (!isOwner) {
      if (!params.isReviewer) {
        throw new PersistentDatabaseError('FORBIDDEN: Not authorized to view this evidence.', 403, 'FORBIDDEN');
      }
      // Production/S3 evidence MUST have a verified CLEAN ClamAV verdict bound to SHA-256 & version
      if (meta.storageBackend === 'S3_PRIVATE' || isLiveKycEnabled()) {
        if (!isEvidenceScanVerifiedClean(meta)) {
          throw new PersistentDatabaseError(
            'FORBIDDEN: Evidence has not passed bound ClamAV malware verification and cannot be opened by reviewers.',
            409,
            'EVIDENCE_NOT_SCANNED'
          );
        }
      }
      const ownerDraft = await prisma.kycEnrollmentDraft.findUnique({
        where: { userId: meta.ownerUserId },
        select: { assignedReviewerId: true, submittedAt: true },
      });
      if (!ownerDraft || ownerDraft.assignedReviewerId !== params.actorUserId) {
        throw new PersistentDatabaseError(
          'FORBIDDEN: Evidence is accessible only to the reviewer currently assigned to this case.',
          403,
          'NOT_ASSIGNED_REVIEWER'
        );
      }
      if (!params.signedToken || !params.sessionId) {
        throw new PersistentDatabaseError(
          'FORBIDDEN: Reviewers must supply a valid short-lived signed evidence token.',
          403,
          'SIGNED_TOKEN_REQUIRED'
        );
      }
      const bindingTag = ownerDraft.submittedAt?.toISOString() || '0';
      const verified = verifySignedEvidenceToken(params.signedToken, params.objectKey, params.sessionId, bindingTag);
      if (!verified || verified.actorUserId !== params.actorUserId) {
        throw new PersistentDatabaseError(
          'FORBIDDEN: Signed evidence token is invalid, expired, or invalidated by resubmission.',
          403,
          'INVALID_SIGNED_TOKEN'
        );
      }
    }

    const aadContext = meta.encryptionAadHash
      ? {
          objectKey: meta.objectKey,
          ownerUserId: meta.ownerUserId,
          purpose: meta.purpose as ObjectPurpose,
          sha256Hex: meta.sha256Hex,
          evidenceVersion: meta.evidenceVersion,
          mimeType: meta.mimeType,
        }
      : undefined;

    const buffer =
      meta.storageBackend === 'S3_PRIVATE'
        ? await getS3DecryptedObject({
            objectKey: meta.objectKey,
            ivB64: meta.ivB64,
            authTagB64: meta.authTagB64,
            key: getEncryptionKeyBuffer(true),
            aadContext: aadContext!,
          })
        : getDecryptedObject({
            objectKey: meta.objectKey,
            ivB64: meta.ivB64,
            authTagB64: meta.authTagB64,
            aadContext,
          });

    await prisma.auditLog.create({
      data: {
        actorId: params.actorUserId,
        action: 'KYC_EVIDENCE_VIEWED',
        entityType: 'EncryptedObjectMeta',
        entityId: meta.objectKey,
        metadata: { purpose: meta.purpose, viewerIsOwner: isOwner, storageBackend: meta.storageBackend },
      },
    });
    return { buffer, mimeType: meta.mimeType };
  }

  const fixture = readLocalFixture();
  const meta = fixture.objects[params.objectKey];
  if (!meta) throw new PersistentDatabaseError('Evidence object not found.', 404, 'OBJECT_NOT_FOUND');

  const isOwner = meta.ownerUserId === params.actorUserId;
  if (!isOwner) {
    if (!params.isReviewer) {
      throw new PersistentDatabaseError('FORBIDDEN: Not authorized to view this evidence.', 403, 'FORBIDDEN');
    }
    const ownerDraft = fixture.drafts[meta.ownerUserId];
    if (!ownerDraft || ownerDraft.assignedReviewerId !== params.actorUserId) {
      throw new PersistentDatabaseError(
        'FORBIDDEN: Evidence is accessible only to the reviewer currently assigned to this case.',
        403,
        'NOT_ASSIGNED_REVIEWER'
      );
    }
    if (params.signedToken && params.sessionId) {
      const bindingTag = ownerDraft.submittedAt || '0';
      const verified = verifySignedEvidenceToken(params.signedToken, params.objectKey, params.sessionId, bindingTag);
      if (!verified || verified.actorUserId !== params.actorUserId) {
        throw new PersistentDatabaseError(
          'FORBIDDEN: Signed evidence token is invalid, expired, or invalidated by resubmission.',
          403,
          'INVALID_SIGNED_TOKEN'
        );
      }
    } else if (process.env.NODE_ENV !== 'test') {
      throw new PersistentDatabaseError(
        'FORBIDDEN: Reviewers must supply a valid short-lived signed evidence token.',
        403,
        'SIGNED_TOKEN_REQUIRED'
      );
    }
  }

  const localAadContext = meta.encryptionAadHash
    ? {
        objectKey: meta.objectKey,
        ownerUserId: meta.ownerUserId,
        purpose: meta.purpose,
        sha256Hex: meta.sha256Hex,
        evidenceVersion: meta.evidenceVersion ?? 1,
        mimeType: meta.mimeType,
      }
    : undefined;
  const buffer = getDecryptedObject({
    objectKey: meta.objectKey,
    ivB64: meta.ivB64,
    authTagB64: meta.authTagB64,
    aadContext: localAadContext,
  });
  return { buffer, mimeType: meta.mimeType };
}

/**
 * Reviewer queue isolation:
 * - Unassigned cases expose MINIMUM summary only (no name/DOB/city, no evidence URLs).
 * - Cases assigned to THIS reviewer include full masked review details + 120s session-bound signed evidence URLs.
 * - Cases assigned to OTHER reviewers are COMPLETELY hidden.
 */
export async function listOfficerKycQueue(reviewerUserId: string, sessionId: string) {
  const buildSignedUrl = (objectKey: string | null, bindingTag: string) =>
    objectKey
      ? `/api/v1/kyc/evidence/${objectKey}?sig=${encodeURIComponent(
          createSignedEvidenceToken(objectKey, reviewerUserId, sessionId, 120, bindingTag)
        )}`
      : null;

  if (isPersistentDbMode()) {
    const drafts = await prisma.kycEnrollmentDraft.findMany({
      where: {
        stage: { in: ['SUBMITTED', 'UNDER_REVIEW', 'GUARDIAN_REQUIRED'] },
        OR: [{ assignedReviewerId: null }, { assignedReviewerId: reviewerUserId }],
      },
      include: { user: { include: { profile: true } } },
      orderBy: { submittedAt: 'asc' },
    });

    return drafts.map((d) => {
      const assignedToMe = d.assignedReviewerId === reviewerUserId;
      if (!assignedToMe) {
        return {
          userId: d.userId,
          stage: d.stage,
          assignedToMe: false,
          selectedDocCategory: d.selectedDocCategory,
          docNumberMasked: d.docNumberMasked ? `****${d.docNumberMasked.slice(-4)}` : null,
          duplicateEscalated: d.duplicateEscalated,
          guardianRequired: d.guardianRequired,
          submittedAt: d.submittedAt?.toISOString() || null,
          fullName: null,
          displayCardName: null,
          dateOfBirth: null,
          city: null,
          state: null,
          docPurposeNote: null,
          photoCaptureSource: null,
          livenessVerified: false,
          consentIdentityVerif: d.consentIdentityVerif,
          consentPhoto: d.consentPhoto,
          documentPreviewUrl: null,
          photoPreviewUrl: null,
        };
      }

      return {
        userId: d.userId,
        stage: d.stage,
        assignedToMe: true,
        fullName: d.user.profile?.fullName || 'Applicant',
        displayCardName: d.displayCardName,
        dateOfBirth: d.user.profile?.dateOfBirth?.toISOString().split('T')[0] || null,
        city: d.user.profile?.city || null,
        state: d.user.profile?.state || null,
        guardianRequired: d.guardianRequired,
        selectedDocCategory: d.selectedDocCategory,
        docPurposeNote: d.docPurposeNote,
        docNumberMasked: d.docNumberMasked,
        duplicateEscalated: d.duplicateEscalated,
        photoCaptureSource: d.photoCaptureSource,
        livenessVerified: false,
        consentIdentityVerif: d.consentIdentityVerif,
        consentPhoto: d.consentPhoto,
        submittedAt: d.submittedAt?.toISOString() || null,
        documentPreviewUrl: buildSignedUrl(d.documentObjectKey, d.submittedAt?.toISOString() || '0'),
        photoPreviewUrl: buildSignedUrl(d.photoObjectKey, d.submittedAt?.toISOString() || '0'),
      };
    });
  }

  const fixture = readLocalFixture();
  return Object.values(fixture.drafts)
    .filter(
      (d) =>
        ['SUBMITTED', 'UNDER_REVIEW', 'GUARDIAN_REQUIRED'].includes(d.stage) &&
        (!d.assignedReviewerId || d.assignedReviewerId === reviewerUserId)
    )
    .map((d) => {
      const assignedToMe = d.assignedReviewerId === reviewerUserId;
      if (!assignedToMe) {
        return {
          userId: d.userId,
          stage: d.stage,
          assignedToMe: false,
          selectedDocCategory: d.selectedDocCategory,
          docNumberMasked: d.docNumberMasked ? `****${d.docNumberMasked.slice(-4)}` : null,
          duplicateEscalated: d.duplicateEscalated,
          guardianRequired: d.guardianRequired,
          submittedAt: d.submittedAt,
          fullName: null,
          displayCardName: null,
          dateOfBirth: null,
          city: null,
          state: null,
          docPurposeNote: null,
          photoCaptureSource: null,
          livenessVerified: false,
          consentIdentityVerif: d.consentIdentityVerif,
          consentPhoto: d.consentPhoto,
          documentPreviewUrl: null,
          photoPreviewUrl: null,
        };
      }
      return {
        userId: d.userId,
        stage: d.stage,
        assignedToMe: true,
        fullName: d.fullName || 'Applicant',
        displayCardName: d.displayCardName,
        dateOfBirth: d.dateOfBirth,
        city: d.city,
        state: d.state,
        guardianRequired: d.guardianRequired,
        selectedDocCategory: d.selectedDocCategory,
        docPurposeNote: d.docPurposeNote,
        docNumberMasked: d.docNumberMasked,
        duplicateEscalated: d.duplicateEscalated,
        photoCaptureSource: d.photoCaptureSource,
        livenessVerified: false,
        consentIdentityVerif: d.consentIdentityVerif,
        consentPhoto: d.consentPhoto,
        submittedAt: d.submittedAt,
        documentPreviewUrl: buildSignedUrl(d.documentObjectKey, d.submittedAt || '0'),
        photoPreviewUrl: buildSignedUrl(d.photoObjectKey, d.submittedAt || '0'),
      };
    });
}

export async function reviewKycApplication(params: {
  reviewerUserId: string;
  applicantUserId: string;
  decision: 'CLAIM' | 'START_REVIEW' | 'RESUBMISSION_REQUIRED' | 'REJECT' | 'APPROVE';
  reason?: string;
}): Promise<{
  stage: string;
  assignedReviewerId?: string;
  clientId?: string;
  cardNumber?: string;
  activationCode?: string;
}> {
  if (params.reviewerUserId === params.applicantUserId) {
    throw new PersistentDatabaseError(
      'CONFLICT OF INTEREST: Reviewers cannot claim, review, or approve their own KYC application.',
      403,
      'SELF_APPROVAL_FORBIDDEN'
    );
  }

  const normalizedDecision = params.decision === 'START_REVIEW' ? 'CLAIM' : params.decision;
  const reason = (params.reason || '').trim();

  if (normalizedDecision === 'CLAIM') {
    if (isPersistentDbMode()) {
      return prisma.$transaction(async (tx) => {
        const draft = await tx.kycEnrollmentDraft.findUnique({ where: { userId: params.applicantUserId } });
        if (!draft) throw new PersistentDatabaseError('KYC application not found.', 404, 'KYC_NOT_FOUND');
        if (draft.assignedReviewerId && draft.assignedReviewerId !== params.reviewerUserId) {
          throw new PersistentDatabaseError(
            'FORBIDDEN: Case is already assigned to another reviewer.',
            403,
            'CASE_ASSIGNED_TO_ANOTHER_REVIEWER'
          );
        }
        const claimed = await tx.kycEnrollmentDraft.updateMany({
          where: {
            userId: params.applicantUserId,
            assignedReviewerId: null,
            stage: { in: ['SUBMITTED', 'GUARDIAN_REQUIRED'] },
          },
          data: {
            assignedReviewerId: params.reviewerUserId,
            stage: draft.stage === 'GUARDIAN_REQUIRED' ? 'GUARDIAN_REQUIRED' : 'UNDER_REVIEW',
          },
        });
        if (claimed.count !== 1) {
          throw new PersistentDatabaseError('Case was already claimed concurrently.', 409, 'CASE_ALREADY_CLAIMED');
        }
        await tx.auditLog.create({
          data: {
            actorId: params.reviewerUserId,
            action: 'KYC_CASE_CLAIMED',
            entityType: 'KycEnrollmentDraft',
            entityId: params.applicantUserId,
            metadata: {},
          },
        });
        return { stage: draft.stage === 'GUARDIAN_REQUIRED' ? 'GUARDIAN_REQUIRED' : 'UNDER_REVIEW', assignedReviewerId: params.reviewerUserId };
      });
    }

    const fixture = readLocalFixture();
    const draft = fixture.drafts[params.applicantUserId];
    if (!draft) throw new PersistentDatabaseError('KYC application not found.', 404, 'KYC_NOT_FOUND');
    if (draft.assignedReviewerId && draft.assignedReviewerId !== params.reviewerUserId) {
      throw new PersistentDatabaseError(
        'FORBIDDEN: Case is already assigned to another reviewer.',
        403,
        'CASE_ASSIGNED_TO_ANOTHER_REVIEWER'
      );
    }
    if (!['SUBMITTED', 'GUARDIAN_REQUIRED'].includes(draft.stage)) {
      throw new PersistentDatabaseError('Case cannot be claimed in its current stage.', 409, 'CASE_ALREADY_CLAIMED');
    }
    draft.assignedReviewerId = params.reviewerUserId;
    if (draft.stage === 'SUBMITTED') draft.stage = 'UNDER_REVIEW';
    draft.updatedAt = new Date().toISOString();
    writeLocalFixture(fixture);
    return { stage: draft.stage, assignedReviewerId: params.reviewerUserId };
  }

  const targetStage: KycStageValue =
    normalizedDecision === 'RESUBMISSION_REQUIRED'
      ? 'RESUBMISSION_REQUIRED'
      : normalizedDecision === 'REJECT'
        ? 'REJECTED'
        : 'APPROVED';

  if ((targetStage === 'REJECTED' || targetStage === 'RESUBMISSION_REQUIRED') && !reason) {
    throw new PersistentDatabaseError('A documented reason is required for rejection or resubmission.', 400, 'REASON_REQUIRED');
  }

  if (targetStage === 'APPROVED' && process.env.VERCEL_ENV === 'production' && !isLiveKycEnabled()) {
    throw new PersistentDatabaseError(
      'KYC approvals are disabled in production until private S3 storage, private ClamAV scanning, legal retention approval, and AHCS_LIVE_KYC_ENABLED=true are configured.',
      503,
      'PROD_APPROVAL_BLOCKED_NO_SCANNER'
    );
  }

  if (isPersistentDbMode()) {
    return prisma.$transaction(async (tx) => {
      const draft = await tx.kycEnrollmentDraft.findUnique({
        where: { userId: params.applicantUserId },
        include: { user: true },
      });
      if (!draft) throw new PersistentDatabaseError('KYC application not found.', 404, 'KYC_NOT_FOUND');

      if (!draft.assignedReviewerId) {
        throw new PersistentDatabaseError('Case must be claimed before making a review decision.', 409, 'CASE_UNASSIGNED');
      }
      if (draft.assignedReviewerId !== params.reviewerUserId) {
        throw new PersistentDatabaseError(
          'FORBIDDEN: Only the assigned reviewer can decide this case.',
          403,
          'CASE_ASSIGNED_TO_ANOTHER_REVIEWER'
        );
      }

      assertValidKycTransition(draft.stage as KycStageValue, targetStage);

      if (targetStage === 'APPROVED') {
        if (!draft.user.phoneVerifiedAt) {
          throw new PersistentDatabaseError('Applicant mobile number is not verified.', 409, 'MOBILE_NOT_VERIFIED');
        }
        if (draft.guardianRequired) {
          throw new PersistentDatabaseError('Cannot approve minor application without verifiable guardian consent.', 409, 'GUARDIAN_REQUIRED');
        }
        if (!draft.consentIdentityVerif || !draft.consentPhoto) {
          throw new PersistentDatabaseError('Required consents missing.', 400, 'MISSING_REQUIRED_CONSENT');
        }
        if (!draft.documentObjectKey || !draft.photoObjectKey) {
          throw new PersistentDatabaseError('Required document and portrait evidence missing.', 400, 'EVIDENCE_MISSING');
        }

        const [docMeta, photoMeta] = await Promise.all([
          tx.encryptedObjectMeta.findUnique({ where: { objectKey: draft.documentObjectKey } }),
          tx.encryptedObjectMeta.findUnique({ where: { objectKey: draft.photoObjectKey } }),
        ]);
        const unscannedOk = isUnscannedFixtureApprovalAllowed(draft.user.phone || draft.user.email);
        const docClean = docMeta ? isEvidenceScanVerifiedClean(docMeta) : false;
        const photoClean = photoMeta ? isEvidenceScanVerifiedClean(photoMeta) : false;
        if (!docMeta || !photoMeta || ((!docClean || !photoClean) && !unscannedOk)) {
          throw new PersistentDatabaseError(
            'Quarantined or unscanned evidence cannot be approved without verified SHA-256 and version-bound ClamAV scan clearance.',
            409,
            'EVIDENCE_NOT_SCANNED'
          );
        }

        if (draft.duplicateEscalated && reason.length < 5) {
          throw new PersistentDatabaseError(
            'Duplicate suspicion flagged: enter a deliberate human override note before approving.',
            409,
            'DUPLICATE_NOTE_REQUIRED'
          );
        }
      }

      const claimed = await tx.kycEnrollmentDraft.updateMany({
        where: {
          userId: params.applicantUserId,
          stage: draft.stage,
          assignedReviewerId: params.reviewerUserId,
        },
        data: {
          stage: targetStage as KycStage,
          reviewedById: params.reviewerUserId,
          reviewedAt: new Date(),
          assignedReviewerId: targetStage === 'RESUBMISSION_REQUIRED' ? null : params.reviewerUserId,
          resubmissionNote: targetStage === 'RESUBMISSION_REQUIRED' ? reason : null,
          rejectionReason: targetStage === 'REJECTED' ? reason : null,
        },
      });
      if (claimed.count !== 1) {
        throw new PersistentDatabaseError('KYC application state changed concurrently.', 409, 'CONCURRENT_UPDATE');
      }

      let issuedClientId: string | undefined;
      let issuedCardNumber: string | undefined;
      let activationCode: string | undefined;

      if (targetStage === 'APPROVED') {
        let cid = await tx.clientId.findUnique({ where: { userId: params.applicantUserId } });
        if (!cid) {
          const { clientId } = generateAhcsClientId('IN');
          cid = await tx.clientId.create({
            data: { userId: params.applicantUserId, clientId, status: 'VERIFIED', issuedAt: new Date() },
          });
        }
        issuedClientId = cid.clientId;
        const { code, codeHash } = generateCardActivationCode();
        activationCode = code;
        const cardNumber = `CRD-${crypto.randomInt(1000, 9999)}-${crypto.randomInt(1000, 9999)}`;
        issuedCardNumber = cardNumber;
        const expiresAt = new Date(Date.now() + CARD_VALIDITY_MS);

        const card = await tx.card.create({
          data: {
            clientIdId: cid.id,
            userId: params.applicantUserId,
            cardNumber,
            version: 1,
            status: 'PENDING_ACTIVATION',
            activationCodeHash: codeHash,
            expiresAt,
          },
        });
        const rawQr = generateSecureAccessToken();
        const tokenHash = hashQrToken(rawQr);
        await tx.cardToken.create({
          data: {
            clientIdId: cid.id,
            cardId: card.id,
            tokenHash,
            publicTokenEncrypted: encryptQrToken(rawQr),
            signature: signQrPayload(tokenHash),
            nonce: crypto.randomBytes(16).toString('hex'),
            expiresAt,
            isRevoked: false,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: params.reviewerUserId,
          action: `KYC_${targetStage}`,
          entityType: 'KycEnrollmentDraft',
          entityId: params.applicantUserId,
          metadata: { reason: reason || undefined, clientId: issuedClientId, duplicateEscalated: draft.duplicateEscalated },
        },
      });

      return { stage: targetStage, clientId: issuedClientId, cardNumber: issuedCardNumber, activationCode };
    });
  }

  // Local synthetic fixture mode
  const fixture = readLocalFixture();
  const draft = fixture.drafts[params.applicantUserId];
  if (!draft) throw new PersistentDatabaseError('KYC application not found.', 404, 'KYC_NOT_FOUND');
  if (!draft.assignedReviewerId) {
    throw new PersistentDatabaseError('Case must be claimed before making a review decision.', 409, 'CASE_UNASSIGNED');
  }
  if (draft.assignedReviewerId !== params.reviewerUserId) {
    throw new PersistentDatabaseError(
      'FORBIDDEN: Only the assigned reviewer can decide this case.',
      403,
      'CASE_ASSIGNED_TO_ANOTHER_REVIEWER'
    );
  }

  assertValidKycTransition(draft.stage, targetStage);
  if (targetStage === 'APPROVED') {
    if (draft.guardianRequired) throw new PersistentDatabaseError('Cannot approve minor application without verifiable guardian consent.', 409, 'GUARDIAN_REQUIRED');
    if (!draft.documentObjectKey || !draft.photoObjectKey) throw new PersistentDatabaseError('Required evidence missing.', 400, 'EVIDENCE_MISSING');
    const docMeta = fixture.objects[draft.documentObjectKey];
    const photoMeta = fixture.objects[draft.photoObjectKey];
    const unscannedOk = isUnscannedFixtureApprovalAllowed(draft.userId);
    if (!docMeta || !photoMeta || ((docMeta.scanStatus !== 'CLEAN' || photoMeta.scanStatus !== 'CLEAN') && !unscannedOk)) {
      throw new PersistentDatabaseError(
        'Quarantined or unscanned evidence cannot be approved without verified malware scan clearance.',
        409,
        'EVIDENCE_NOT_SCANNED'
      );
    }
    if (draft.duplicateEscalated && reason.length < 5) {
      throw new PersistentDatabaseError('Duplicate suspicion flagged: enter a deliberate human override note.', 409, 'DUPLICATE_NOTE_REQUIRED');
    }
  }

  draft.stage = targetStage;
  draft.reviewedAt = new Date().toISOString();
  if (targetStage === 'RESUBMISSION_REQUIRED') draft.assignedReviewerId = null;
  draft.resubmissionNote = targetStage === 'RESUBMISSION_REQUIRED' ? reason : null;
  draft.rejectionReason = targetStage === 'REJECTED' ? reason : null;
  draft.updatedAt = new Date().toISOString();

  let issuedClientId: string | undefined;
  let issuedCardNumber: string | undefined;
  let activationCode: string | undefined;

  if (targetStage === 'APPROVED') {
    const account = localDemoStore.findAccountByUserId(params.applicantUserId) || localDemoStore.createAccount(params.applicantUserId);
    let cid = localDemoStore.findClientIdByAccountId(account.id);
    if (!cid) {
      const { clientId, checksum } = generateAhcsClientId('IN');
      cid = localDemoStore.createClientId(account.id, clientId, checksum);
    }
    issuedClientId = cid.clientId;
    const { code, codeHash } = generateCardActivationCode();
    activationCode = code;
    const cardNumber = `CRD-${crypto.randomInt(1000, 9999)}-${crypto.randomInt(1000, 9999)}`;
    issuedCardNumber = cardNumber;
    const card = localDemoStore.createCard({
      clientIdFk: cid.id,
      accountId: account.id,
      cardNumber,
      version: 1,
      status: 'PENDING_ACTIVATION',
      activationCodeHash: codeHash,
      activatedAt: null,
      activatedByUserId: null,
      expiresAt: new Date(Date.now() + CARD_VALIDITY_MS).toISOString(),
    });
    const rawQr = generateSecureAccessToken();
    localDemoStore.createQrToken({
      cardId: card.id,
      tokenHash: hashQrToken(rawQr),
      tokenRaw: rawQr,
      tokenType: 'EMERGENCY_QR',
      isRevoked: false,
      scanCount: 0,
      lastScannedAt: null,
      expiresAt: new Date(Date.now() + CARD_VALIDITY_MS).toISOString(),
    });
    draft.clientId = issuedClientId;
    draft.cardStatus = 'PENDING_ACTIVATION';
  }

  writeLocalFixture(fixture);
  return { stage: targetStage, clientId: issuedClientId, cardNumber: issuedCardNumber, activationCode };
}
