import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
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
  createSignedEvidenceToken,
  deleteEncryptedObject,
  getDecryptedObject,
  ObjectPurpose,
  putEncryptedObject,
} from './object-storage';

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
  const dir =
    process.env.AHCS_KYC_FIXTURE_DIR?.trim() ||
    path.join(os.tmpdir(), 'ahcs-kyc-encrypted-fixture');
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
    livenessVerified: false, // NEVER faked!
    consentIdentityVerif: false,
    consentPhoto: false,
    consentOptionalComms: false,
    consentNoticeVersion: CONSENT_NOTICE_VERSION,
    retentionPolicyVersion: RETENTION_POLICY_VERSION,
    consentedAt: null,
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
        clientIdRecord: { include: { cards: { where: { status: { not: 'REPLACED' } }, orderBy: { version: 'desc' }, take: 1 } } },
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
        update: {
          fullName,
          dateOfBirth: new Date(input.dateOfBirth),
          city,
          state,
          pincode: pinCode,
        },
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
        throw new PersistentDatabaseError(
          'Complete the 18+ applicant profile step before selecting an identity document.',
          400,
          'PROFILE_STEP_REQUIRED'
        );
      }
      if (existing.stage === 'SUBMITTED' || existing.stage === 'UNDER_REVIEW' || existing.stage === 'APPROVED' || existing.stage === 'REJECTED') {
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
    throw new PersistentDatabaseError(
      'Complete the 18+ applicant profile step before selecting an identity document.',
      400,
      'PROFILE_STEP_REQUIRED'
    );
  }
  if (current.stage === 'SUBMITTED' || current.stage === 'UNDER_REVIEW' || current.stage === 'APPROVED' || current.stage === 'REJECTED') {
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
  purpose: ObjectPurpose;
  buffer: Buffer;
  declaredMime?: string;
  captureSource?: 'CAMERA' | 'UPLOAD';
}): Promise<KycDraftView> {
  // Encrypt and validate magic bytes BEFORE touching DB/metadata
  const stored = putEncryptedObject({
    buffer: params.buffer,
    declaredMime: params.declaredMime,
    purpose: params.purpose,
  });

  if (isPersistentDbMode()) {
    try {
      await prisma.$transaction(async (tx) => {
        const draft = await tx.kycEnrollmentDraft.findUnique({ where: { userId: params.userId } });
        if (!draft || draft.guardianRequired) {
          throw new PersistentDatabaseError('Complete adult profile step first.', 400, 'PROFILE_STEP_REQUIRED');
        }
        if (draft.stage === 'SUBMITTED' || draft.stage === 'UNDER_REVIEW' || draft.stage === 'APPROVED' || draft.stage === 'REJECTED') {
          throw new PersistentDatabaseError('Application is locked in its current stage.', 409, 'KYC_LOCKED');
        }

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
                  lastStepCompleted: Math.max(draft.lastStepCompleted, 3),
                }
              : {
                  photoObjectKey: stored.objectKey,
                  photoCaptureSource: params.captureSource || 'UPLOAD',
                  livenessVerified: false,
                  lastStepCompleted: Math.max(draft.lastStepCompleted, 4),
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
  if (current.guardianRequired || current.lastStepCompleted < 2) {
    deleteEncryptedObject(stored.objectKey);
    throw new PersistentDatabaseError('Complete adult profile step first.', 400, 'PROFILE_STEP_REQUIRED');
  }
  if (current.stage === 'SUBMITTED' || current.stage === 'UNDER_REVIEW' || current.stage === 'APPROVED' || current.stage === 'REJECTED') {
    deleteEncryptedObject(stored.objectKey);
    throw new PersistentDatabaseError('Application is locked in its current stage.', 409, 'KYC_LOCKED');
  }

  fixture.objects[stored.objectKey] = {
    ownerUserId: params.userId,
    objectKey: stored.objectKey,
    purpose: params.purpose,
    mimeType: stored.mimeType,
    sizeBytes: stored.sizeBytes,
    sha256Hex: stored.sha256Hex,
    ivB64: stored.ivB64,
    authTagB64: stored.authTagB64,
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
      if (!draft) {
        throw new PersistentDatabaseError('No enrollment draft found.', 400, 'DRAFT_NOT_FOUND');
      }
      if (draft.guardianRequired) {
        throw new PersistentDatabaseError(
          'Minors (<18) are routed to manual guardian consent review and cannot self-submit.',
          400,
          'GUARDIAN_WORKFLOW_REQUIRED'
        );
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
          {
            userId: params.userId,
            consentType: 'IDENTITY_VERIFICATION',
            granted: true,
            noticeVersion: CONSENT_NOTICE_VERSION,
            language: lang,
            ipAddress: params.ipAddress || null,
            userAgent: params.userAgent || null,
          },
          {
            userId: params.userId,
            consentType: 'PORTRAIT_CAPTURE',
            granted: true,
            noticeVersion: CONSENT_NOTICE_VERSION,
            language: lang,
            ipAddress: params.ipAddress || null,
            userAgent: params.userAgent || null,
          },
          {
            userId: params.userId,
            consentType: 'OPTIONAL_COMMS',
            granted: Boolean(params.consentOptionalComms),
            noticeVersion: CONSENT_NOTICE_VERSION,
            language: lang,
            ipAddress: params.ipAddress || null,
            userAgent: params.userAgent || null,
          },
        ],
      });

      await tx.kycEnrollmentDraft.update({
        where: { userId: params.userId },
        data: {
          stage: 'SUBMITTED',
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
          metadata: {
            noticeVersion: CONSENT_NOTICE_VERSION,
            optionalComms: Boolean(params.consentOptionalComms),
            duplicateEscalated: draft.duplicateEscalated,
          },
        },
      });
    });

    return getKycDraftForUser(params.userId);
  }

  const fixture = readLocalFixture();
  const draft = fixture.drafts[params.userId];
  if (!draft) {
    throw new PersistentDatabaseError('No enrollment draft found.', 400, 'DRAFT_NOT_FOUND');
  }
  if (draft.guardianRequired) {
    throw new PersistentDatabaseError(
      'Minors (<18) are routed to manual guardian consent review and cannot self-submit.',
      400,
      'GUARDIAN_WORKFLOW_REQUIRED'
    );
  }
  if (!draft.selectedDocCategory || !draft.documentObjectKey) {
    throw new PersistentDatabaseError('Upload one valid identity proof document before submitting.', 400, 'DOCUMENT_REQUIRED');
  }
  if (!draft.photoObjectKey) {
    throw new PersistentDatabaseError('Upload or capture a portrait photograph before submitting.', 400, 'PHOTO_REQUIRED');
  }
  assertValidKycTransition(draft.stage, 'SUBMITTED');

  const nowIso = new Date().toISOString();
  fixture.consents.push(
    { id: crypto.randomUUID(), userId: params.userId, consentType: 'IDENTITY_VERIFICATION', granted: true, noticeVersion: CONSENT_NOTICE_VERSION, language: lang, withdrawnAt: null, createdAt: nowIso },
    { id: crypto.randomUUID(), userId: params.userId, consentType: 'PORTRAIT_CAPTURE', granted: true, noticeVersion: CONSENT_NOTICE_VERSION, language: lang, withdrawnAt: null, createdAt: nowIso },
    { id: crypto.randomUUID(), userId: params.userId, consentType: 'OPTIONAL_COMMS', granted: Boolean(params.consentOptionalComms), noticeVersion: CONSENT_NOTICE_VERSION, language: lang, withdrawnAt: null, createdAt: nowIso }
  );

  fixture.drafts[params.userId] = {
    ...draft,
    stage: 'SUBMITTED',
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
        data: {
          userId: params.userId,
          requestType: params.requestType,
          reason: params.reason?.trim() || null,
        },
      });
      if (params.requestType === 'WITHDRAW_CONSENT') {
        await tx.kycConsentRecord.updateMany({
          where: { userId: params.userId, withdrawnAt: null },
          data: { withdrawnAt: new Date() },
        });
      }
      await tx.auditLog.create({
        data: {
          actorId: params.userId,
          action: `PRIVACY_${params.requestType}`,
          entityType: 'PrivacyRequest',
          entityId: req.id,
          metadata: { requestType: params.requestType },
        },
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
      if (c.userId === params.userId && !c.withdrawnAt) {
        c.withdrawnAt = new Date().toISOString();
      }
    }
  }
  writeLocalFixture(fixture);
  return row;
}

export async function retrieveAuthorizedEvidence(params: {
  objectKey: string;
  actorUserId: string;
  isReviewer: boolean;
}): Promise<{ buffer: Buffer; mimeType: string }> {
  if (isPersistentDbMode()) {
    const meta = await prisma.encryptedObjectMeta.findUnique({ where: { objectKey: params.objectKey } });
    if (!meta || meta.deletedAt) {
      throw new PersistentDatabaseError('Evidence object not found.', 404, 'OBJECT_NOT_FOUND');
    }
    if (meta.ownerUserId !== params.actorUserId && !params.isReviewer) {
      throw new PersistentDatabaseError('FORBIDDEN: Not authorized to view this evidence.', 403, 'FORBIDDEN');
    }
    const buffer = getDecryptedObject({
      objectKey: meta.objectKey,
      ivB64: meta.ivB64,
      authTagB64: meta.authTagB64,
    });
    await prisma.auditLog.create({
      data: {
        actorId: params.actorUserId,
        action: 'KYC_EVIDENCE_VIEWED',
        entityType: 'EncryptedObjectMeta',
        entityId: meta.objectKey,
        metadata: { purpose: meta.purpose, viewerIsOwner: meta.ownerUserId === params.actorUserId },
      },
    });
    return { buffer, mimeType: meta.mimeType };
  }

  const fixture = readLocalFixture();
  const meta = fixture.objects[params.objectKey];
  if (!meta) {
    throw new PersistentDatabaseError('Evidence object not found.', 404, 'OBJECT_NOT_FOUND');
  }
  if (meta.ownerUserId !== params.actorUserId && !params.isReviewer) {
    throw new PersistentDatabaseError('FORBIDDEN: Not authorized to view this evidence.', 403, 'FORBIDDEN');
  }
  const buffer = getDecryptedObject({
    objectKey: meta.objectKey,
    ivB64: meta.ivB64,
    authTagB64: meta.authTagB64,
  });
  return { buffer, mimeType: meta.mimeType };
}

export async function listOfficerKycQueue(reviewerUserId: string) {
  const buildSignedUrl = (objectKey: string | null) =>
    objectKey
      ? `/api/v1/kyc/evidence/${objectKey}?sig=${encodeURIComponent(
          createSignedEvidenceToken(objectKey, reviewerUserId, 120)
        )}`
      : null;

  if (isPersistentDbMode()) {
    const drafts = await prisma.kycEnrollmentDraft.findMany({
      where: { stage: { in: ['SUBMITTED', 'UNDER_REVIEW', 'GUARDIAN_REQUIRED'] } },
      include: { user: { include: { profile: true } } },
      orderBy: { submittedAt: 'asc' },
    });

    return drafts.map((d) => ({
      userId: d.userId,
      stage: d.stage,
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
      documentPreviewUrl: buildSignedUrl(d.documentObjectKey),
      photoPreviewUrl: buildSignedUrl(d.photoObjectKey),
    }));
  }

  const fixture = readLocalFixture();
  return Object.values(fixture.drafts)
    .filter((d) => ['SUBMITTED', 'UNDER_REVIEW', 'GUARDIAN_REQUIRED'].includes(d.stage))
    .map((d) => ({
      userId: d.userId,
      stage: d.stage,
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
      documentPreviewUrl: buildSignedUrl(d.documentObjectKey),
      photoPreviewUrl: buildSignedUrl(d.photoObjectKey),
    }));
}

export async function reviewKycApplication(params: {
  reviewerUserId: string;
  applicantUserId: string;
  decision: 'START_REVIEW' | 'RESUBMISSION_REQUIRED' | 'REJECT' | 'APPROVE';
  reason?: string;
}) {
  if (params.reviewerUserId === params.applicantUserId) {
    throw new PersistentDatabaseError(
      'CONFLICT OF INTEREST: Reviewers cannot review or approve their own KYC application.',
      403,
      'SELF_APPROVAL_FORBIDDEN'
    );
  }

  const reason = (params.reason || '').trim();

  const targetStage: KycStageValue =
    params.decision === 'START_REVIEW'
      ? 'UNDER_REVIEW'
      : params.decision === 'RESUBMISSION_REQUIRED'
        ? 'RESUBMISSION_REQUIRED'
        : params.decision === 'REJECT'
          ? 'REJECTED'
          : 'APPROVED';

  if ((targetStage === 'REJECTED' || targetStage === 'RESUBMISSION_REQUIRED') && !reason) {
    throw new PersistentDatabaseError('A documented reason is required for rejection or resubmission.', 400, 'REASON_REQUIRED');
  }

  if (isPersistentDbMode()) {
    return prisma.$transaction(async (tx) => {
      const draft = await tx.kycEnrollmentDraft.findUnique({ where: { userId: params.applicantUserId } });
      if (!draft) throw new PersistentDatabaseError('KYC application not found.', 404, 'KYC_NOT_FOUND');

      assertValidKycTransition(draft.stage as KycStageValue, targetStage);

      if (targetStage === 'APPROVED') {
        if (draft.guardianRequired) {
          throw new PersistentDatabaseError('Cannot approve minor application without verifiable guardian consent.', 409, 'GUARDIAN_REQUIRED');
        }
        if (draft.duplicateEscalated && reason.length < 5) {
          throw new PersistentDatabaseError(
            'Duplicate suspicion flagged: enter a deliberate human override note before approving.',
            409,
            'DUPLICATE_NOTE_REQUIRED'
          );
        }
        if (!draft.consentIdentityVerif || !draft.consentPhoto) {
          throw new PersistentDatabaseError('Required consents missing.', 400, 'MISSING_REQUIRED_CONSENT');
        }
      }

      const claimed = await tx.kycEnrollmentDraft.updateMany({
        where: { userId: params.applicantUserId, stage: draft.stage },
        data: {
          stage: targetStage as KycStage,
          assignedReviewerId: params.reviewerUserId,
          reviewedById: params.reviewerUserId,
          reviewedAt: new Date(),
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
          metadata: {
            reason: reason || undefined,
            clientId: issuedClientId,
            duplicateEscalated: draft.duplicateEscalated,
          },
        },
      });

      return { stage: targetStage, clientId: issuedClientId, cardNumber: issuedCardNumber, activationCode };
    });
  }

  // Local synthetic fixture mode
  const fixture = readLocalFixture();
  const draft = fixture.drafts[params.applicantUserId];
  if (!draft) throw new PersistentDatabaseError('KYC application not found.', 404, 'KYC_NOT_FOUND');

  assertValidKycTransition(draft.stage, targetStage);
  if (targetStage === 'APPROVED') {
    if (draft.guardianRequired) {
      throw new PersistentDatabaseError('Cannot approve minor application without verifiable guardian consent.', 409, 'GUARDIAN_REQUIRED');
    }
    if (draft.duplicateEscalated && reason.length < 5) {
      throw new PersistentDatabaseError(
        'Duplicate suspicion flagged: enter a deliberate human override note before approving.',
        409,
        'DUPLICATE_NOTE_REQUIRED'
      );
    }
  }

  draft.stage = targetStage;
  draft.reviewedAt = new Date().toISOString();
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
