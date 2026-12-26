import crypto from 'crypto';
import type { PrismaClient, DocType, CardStatus, VerificationCaseStatus } from '@prisma/client';
import { prisma as defaultPrisma } from './prisma';
import {
  assertPersistentDbConfig,
  mapRoleFromDb,
  PersistentDatabaseError,
  sanitizeAuditMetadata,
} from './mode';
import {
  decryptQrToken,
  encryptQrToken,
  hashDocumentWithPepper,
  hashOtpWithPepper,
  hashQrToken,
  signQrPayload,
  timingSafeHexEqual,
} from '../security/qr-crypto';
import { generateAhcsClientId } from '../client-id';
import { generateCardActivationCode, generateSecureAccessToken } from '../tokens';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 3;
export const CARD_VALIDITY_MS = 5 * 365 * 24 * 60 * 60 * 1000;

function getDb(client?: PrismaClient): PrismaClient {
  if (client) return client;
  assertPersistentDbConfig();
  return defaultPrisma;
}

function isUniqueViolation(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { code?: string }).code === 'P2002');
}

function normalizeDocType(raw: string): DocType {
  const upper = raw.trim().toUpperCase();
  if (upper === 'AADHAAR' || upper === 'AADHAAR_CARD') return 'AADHAAR_CARD';
  if (upper === 'PAN' || upper === 'PAN_CARD') return 'PAN_CARD';
  if (upper === 'VOTER_ID') return 'VOTER_ID';
  if (upper === 'PASSPORT') return 'PASSPORT';
  if (upper === 'DRIVING_LICENSE') return 'DRIVING_LICENSE';
  if (upper === 'BIRTH_CERTIFICATE') return 'BIRTH_CERTIFICATE';
  throw new PersistentDatabaseError(`Unsupported document type: ${raw}`, 400, 'INVALID_DOC_TYPE');
}

// ---------------------------------------------------------------------------
// AUDIT LOG (APPEND-ONLY, AWAITED, PRIVACY-SAFE)
// ---------------------------------------------------------------------------

export async function pgLogAudit(
  input: {
    actorId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    organizationId?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    metadata?: Record<string, unknown> | null;
  },
  client?: PrismaClient
) {
  const db = getDb(client);
  const safeMetadata = sanitizeAuditMetadata(input.metadata);
  return db.auditLog.create({
    data: {
      actorId: input.actorId || null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId || null,
      organizationId: input.organizationId || null,
      ipAddress: input.ipAddress || null,
      userAgent: input.userAgent || null,
      metadata: safeMetadata as any,
    },
  });
}

// ---------------------------------------------------------------------------
// OTP (DATABASE-BACKED, HASHED, RATE-LIMITED, SINGLE-USE)
// ---------------------------------------------------------------------------

export async function pgCreateOtpAttempt(
  identifier: string,
  rawCode: string,
  ipAddress?: string | null,
  client?: PrismaClient
): Promise<{
  success: boolean;
  expiresAt?: string;
  cooldownRemaining?: number;
  error?: string;
}> {
  const db = getDb(client);
  const key = identifier.trim().toLowerCase();
  const now = new Date();

  const latest = await db.otpAttempt.findFirst({
    where: { phone: key, consumedAt: null },
    orderBy: { createdAt: 'desc' },
  });

  if (latest) {
    const elapsed = now.getTime() - latest.createdAt.getTime();
    if (elapsed < OTP_RESEND_COOLDOWN_MS) {
      const remaining = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
      return {
        success: false,
        cooldownRemaining: remaining,
        error: `Please wait ${remaining}s before requesting a new OTP`,
      };
    }
  }

  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
  const otpHash = hashOtpWithPepper(key, rawCode);

  await db.otpAttempt.create({
    data: {
      phone: key,
      otpHash,
      attemptCount: 0,
      expiresAt,
      ipAddress: ipAddress || null,
    },
  });

  await pgLogAudit(
    {
      actorId: null,
      action: 'OTP_REQUESTED',
      entityType: 'OtpAttempt',
      entityId: key,
      ipAddress: ipAddress || null,
      metadata: { channel: key.includes('@') ? 'EMAIL' : 'SMS' },
    },
    db
  );

  return { success: true, expiresAt: expiresAt.toISOString() };
}

export async function pgVerifyAndConsumeOtpAttempt(
  identifier: string,
  enteredCode: string,
  client?: PrismaClient
): Promise<{ success: boolean; error?: string }> {
  const db = getDb(client);
  const key = identifier.trim().toLowerCase();
  const trimmedCode = enteredCode.trim();

  return db.$transaction(async (tx) => {
    const entry = await tx.otpAttempt.findFirst({
      where: { phone: key, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!entry) {
      return { success: false, error: 'No active OTP request found. Please request a new code.' };
    }

    if (entry.expiresAt.getTime() < Date.now()) {
      await tx.otpAttempt.update({
        where: { id: entry.id },
        data: { consumedAt: new Date() },
      });
      return { success: false, error: 'OTP has expired. Please request a new one.' };
    }

    if (entry.attemptCount >= OTP_MAX_ATTEMPTS) {
      await tx.otpAttempt.update({
        where: { id: entry.id },
        data: { consumedAt: new Date() },
      });
      return { success: false, error: 'Maximum verification attempts exceeded. Please request a new OTP.' };
    }

    const expectedHash = hashOtpWithPepper(key, trimmedCode);
    if (!timingSafeHexEqual(expectedHash, entry.otpHash)) {
      const nextCount = entry.attemptCount + 1;
      await tx.otpAttempt.update({
        where: { id: entry.id },
        data: {
          attemptCount: nextCount,
          consumedAt: nextCount >= OTP_MAX_ATTEMPTS ? new Date() : null,
        },
      });
      return {
        success: false,
        error: `Invalid OTP. ${Math.max(0, OTP_MAX_ATTEMPTS - nextCount)} attempt(s) remaining.`,
      };
    }

    // Conditional atomic consume prevents concurrent OTP replay
    const consumed = await tx.otpAttempt.updateMany({
      where: { id: entry.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });

    if (consumed.count !== 1) {
      return { success: false, error: 'This OTP has already been used. Please request a new code.' };
    }

    await tx.auditLog.create({
      data: {
        actorId: null,
        action: 'OTP_VERIFIED',
        entityType: 'OtpAttempt',
        entityId: entry.id,
        metadata: { channel: key.includes('@') ? 'EMAIL' : 'SMS' },
      },
    });

    return { success: true };
  });
}

// ---------------------------------------------------------------------------
// USERS & SESSIONS (DATABASE-BACKED)
// ---------------------------------------------------------------------------

export async function pgFindUserByIdentifier(
  mobileNumber?: string | null,
  email?: string | null,
  client?: PrismaClient
) {
  const db = getDb(client);
  const cleanMobile = mobileNumber ? mobileNumber.replace(/[^0-9+]/g, '') : '';
  const cleanEmail = email ? email.trim().toLowerCase() : '';

  if (cleanMobile) {
    const byPhone = await db.user.findUnique({
      where: { phone: cleanMobile },
      include: { userRoles: true },
    });
    if (byPhone) return byPhone;
  }

  if (cleanEmail) {
    const byEmail = await db.user.findUnique({
      where: { email: cleanEmail },
      include: { userRoles: true },
    });
    if (byEmail) return byEmail;
  }

  return null;
}

export async function pgFindOrCreateUserForOtp(
  params: {
    mobileNumber?: string | null;
    email?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
  },
  client?: PrismaClient
) {
  const db = getDb(client);
  const cleanMobile = params.mobileNumber ? params.mobileNumber.replace(/[^0-9+]/g, '') : '';
  const cleanEmail = params.email ? params.email.trim().toLowerCase() : '';

  const existing = await pgFindUserByIdentifier(cleanMobile, cleanEmail, db);
  if (existing) {
    if (cleanEmail && !existing.email) {
      await db.user.update({
        where: { id: existing.id },
        data: { email: cleanEmail, emailVerifiedAt: new Date() },
      });
    }
    if (cleanMobile && !existing.phoneVerifiedAt) {
      await db.user.update({
        where: { id: existing.id },
        data: { phoneVerifiedAt: new Date() },
      });
    }
    await pgLogAudit(
      {
        actorId: existing.id,
        action: 'LOGIN',
        entityType: 'User',
        entityId: existing.id,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        metadata: { method: cleanEmail ? 'EMAIL_OTP' : 'MOBILE_OTP' },
      },
      db
    );
    return { user: existing, isNewUser: false };
  }

  const syntheticPhone = cleanMobile || `+9100000${crypto.randomInt(10000, 99999)}`;

  const created = await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        phone: syntheticPhone,
        phoneVerifiedAt: cleanMobile ? new Date() : null,
        email: cleanEmail || null,
        emailVerifiedAt: cleanEmail ? new Date() : null,
        isActive: true,
      },
    });
    await tx.userRole.create({
      data: {
        userId: user.id,
        role: 'CITIZEN',
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: 'ACCOUNT_CREATED',
        entityType: 'User',
        entityId: user.id,
        ipAddress: params.ipAddress || null,
        userAgent: params.userAgent || null,
        metadata: { method: cleanEmail ? 'EMAIL_OTP' : 'MOBILE_OTP' },
      },
    });
    return tx.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { userRoles: true },
    });
  });

  return { user: created, isNewUser: true };
}

export async function pgCreateSession(
  params: {
    userId: string;
    sessionTokenHash: string;
    expiresAt: Date;
    ipAddress?: string | null;
    userAgent?: string | null;
  },
  client?: PrismaClient
) {
  const db = getDb(client);
  return db.session.create({
    data: {
      userId: params.userId,
      sessionTokenHash: params.sessionTokenHash,
      expiresAt: params.expiresAt,
      ipAddress: params.ipAddress || null,
      userAgent: params.userAgent || null,
    },
  });
}

export async function pgRevokeSession(sessionTokenHash: string, client?: PrismaClient) {
  const db = getDb(client);
  await db.session.updateMany({
    where: { sessionTokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function pgGetFullMemberState(userId: string, client?: PrismaClient) {
  const db = getDb(client);
  const user = await db.user.findUnique({
    where: { id: userId },
    include: {
      userRoles: true,
      profile: {
        include: {
          documents: { orderBy: { uploadedAt: 'desc' } },
          verificationCase: true,
        },
      },
      clientIdRecord: {
        include: {
          cards: {
            orderBy: { version: 'desc' },
            include: { cardTokens: { where: { isRevoked: false }, orderBy: { createdAt: 'desc' }, take: 1 } },
          },
        },
      },
    },
  });

  if (!user) return null;

  const role = mapRoleFromDb(user.userRoles);
  const profile = user.profile;
  const verifCase = profile?.verificationCase;
  const clientIdRecord = user.clientIdRecord;
  const currentCard =
    clientIdRecord?.cards?.find((c) => c.status !== 'REPLACED') ||
    clientIdRecord?.cards?.[0] ||
    null;
  const activeTokenRow = currentCard?.cardTokens?.[0] || null;
  const rawQrToken = activeTokenRow ? decryptQrToken(activeTokenRow.publicTokenEncrypted) : null;

  const accountState =
    clientIdRecord && currentCard?.status === 'ACTIVE'
      ? 'CLIENT_ID_ACTIVE'
      : clientIdRecord
        ? 'APPROVED_FOR_ID_GENERATION'
        : verifCase?.status === 'INFO_REQUESTED'
          ? 'CORRECTION_REQUIRED'
          : verifCase?.status === 'UNASSIGNED' || verifCase?.status === 'UNDER_REVIEW'
            ? 'VERIFICATION_PENDING'
            : profile
              ? 'PROFILE_COMPLETED'
              : 'REGISTERED';

  return {
    user: {
      id: user.id,
      mobileNumber: user.phone,
      email: user.email,
      role,
      status: user.isActive ? 'ACTIVE' : 'SUSPENDED',
    },
    account: {
      id: user.id,
      userId: user.id,
      accountNumber: clientIdRecord?.clientId || `APP-${user.id.slice(0, 8).toUpperCase()}`,
      state: accountState,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    },
    profile: profile
      ? {
          id: profile.id,
          accountId: user.id,
          fullName: profile.fullName,
          dateOfBirth: profile.dateOfBirth.toISOString().split('T')[0],
          gender: profile.gender,
          bloodGroup: profile.bloodGroup,
          bloodGroupSource: profile.bloodGroupVerified ? 'DOCUMENT_VERIFIED' : 'SELF_REPORTED',
          addressLine1: profile.addressLine1,
          district: profile.city,
          stateProvince: profile.state,
          pinCode: profile.pincode,
          countryCode: 'IN',
          emergencyContactName: profile.emergencyContactName,
          emergencyContactPhone: profile.emergencyContactPhone,
          emergencyContactRelation: profile.emergencyContactRelation || '',
          createdAt: profile.createdAt.toISOString(),
          updatedAt: profile.updatedAt.toISOString(),
        }
      : null,
    clientId: clientIdRecord
      ? {
          id: clientIdRecord.id,
          accountId: user.id,
          clientId: clientIdRecord.clientId,
          checksum: clientIdRecord.clientId.slice(-1),
          issuedAt: (clientIdRecord.issuedAt || clientIdRecord.createdAt).toISOString(),
          isActive: clientIdRecord.status === 'ACTIVE' || clientIdRecord.status === 'VERIFIED',
          status: clientIdRecord.status,
        }
      : null,
    card: currentCard
      ? {
          id: currentCard.id,
          clientIdFk: currentCard.clientIdId,
          accountId: user.id,
          cardNumber: currentCard.cardNumber,
          version: currentCard.version,
          status: currentCard.status,
          activatedAt: currentCard.activatedAt ? currentCard.activatedAt.toISOString() : null,
          activatedByUserId: currentCard.activatedByUserId,
          expiresAt: currentCard.expiresAt.toISOString(),
          revokedAt: currentCard.revokedAt ? currentCard.revokedAt.toISOString() : null,
          revokedReason: currentCard.revokedReason,
          createdAt: currentCard.createdAt.toISOString(),
          updatedAt: currentCard.updatedAt.toISOString(),
        }
      : null,
    qrToken:
      activeTokenRow && rawQrToken
        ? {
            token: rawQrToken,
            expiresAt: activeTokenRow.expiresAt.toISOString(),
            scanCount: 0,
          }
        : null,
    verification: verifCase
      ? {
          id: verifCase.id,
          accountId: user.id,
          status:
            verifCase.status === 'APPROVED'
              ? 'VERIFIED'
              : verifCase.status === 'INFO_REQUESTED'
                ? 'RE_VERIFICATION_REQUIRED'
                : verifCase.status === 'UNASSIGNED'
                  ? 'SUBMITTED'
                  : verifCase.status,
          duplicateFlag: verifCase.duplicateFlag,
          reviewNotes: verifCase.notes || verifCase.infoRequestNote || null,
          reviewedAt: verifCase.reviewedAt ? verifCase.reviewedAt.toISOString() : null,
          createdAt: verifCase.createdAt.toISOString(),
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// PROFILE & VERIFICATION SUBMISSION
// ---------------------------------------------------------------------------

export async function pgUpsertProfile(
  userId: string,
  input: {
    fullName: string;
    dateOfBirth: string;
    gender: string;
    bloodGroup?: string | null;
    addressLine1?: string;
    district: string;
    stateProvince: string;
    pinCode: string;
    emergencyContactName: string;
    emergencyContactPhone: string;
    emergencyContactRelation?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
  },
  client?: PrismaClient
) {
  const db = getDb(client);
  const dob = new Date(input.dateOfBirth);
  if (Number.isNaN(dob.getTime())) {
    throw new PersistentDatabaseError('Invalid date of birth.', 400, 'INVALID_DOB');
  }

  return db.$transaction(async (tx) => {
    const profile = await tx.profile.upsert({
      where: { userId },
      update: {
        fullName: input.fullName.trim(),
        dateOfBirth: dob,
        gender: input.gender || 'PREFER_NOT_TO_SAY',
        bloodGroup: input.bloodGroup || null,
        addressLine1: input.addressLine1?.trim() || '',
        city: input.district.trim(),
        state: input.stateProvince.trim(),
        pincode: input.pinCode.trim(),
        emergencyContactName: input.emergencyContactName.trim(),
        emergencyContactPhone: input.emergencyContactPhone.trim(),
        emergencyContactRelation: input.emergencyContactRelation?.trim() || null,
      },
      create: {
        userId,
        fullName: input.fullName.trim(),
        dateOfBirth: dob,
        gender: input.gender || 'PREFER_NOT_TO_SAY',
        bloodGroup: input.bloodGroup || null,
        bloodGroupVerified: false,
        addressLine1: input.addressLine1?.trim() || '',
        city: input.district.trim(),
        state: input.stateProvince.trim(),
        pincode: input.pinCode.trim(),
        emergencyContactName: input.emergencyContactName.trim(),
        emergencyContactPhone: input.emergencyContactPhone.trim(),
        emergencyContactRelation: input.emergencyContactRelation?.trim() || null,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: 'PROFILE_UPDATED',
        entityType: 'Profile',
        entityId: profile.id,
        ipAddress: input.ipAddress || null,
        userAgent: input.userAgent || null,
        metadata: { bloodGroupSource: 'SELF_REPORTED' },
      },
    });

    return profile;
  });
}

export async function pgSubmitVerificationCase(
  params: {
    userId: string;
    docType: string;
    docNumber: string;
    fileName?: string;
    fileSizeBytes?: number;
    ipAddress?: string | null;
    userAgent?: string | null;
  },
  client?: PrismaClient
) {
  const db = getDb(client);
  const docType = normalizeDocType(params.docType);
  const docHash = hashDocumentWithPepper(docType, params.docNumber);
  const maskedNumber =
    params.docNumber.length > 4
      ? `XXXX-XXXX-${params.docNumber.slice(-4)}`
      : `XXXX-${params.docNumber}`;

  return db.$transaction(async (tx) => {
    const profile = await tx.profile.findUnique({
      where: { userId: params.userId },
      include: { verificationCase: true },
    });

    if (!profile) {
      throw new PersistentDatabaseError(
        'Please complete your profile before submitting verification documents.',
        400,
        'PROFILE_REQUIRED'
      );
    }

    const existingClientId = await tx.clientId.findUnique({
      where: { userId: params.userId },
    });
    if (existingClientId || profile.verificationCase?.status === 'APPROVED') {
      throw new PersistentDatabaseError(
        'Your identity is already verified and an AHCS Client ID has been issued.',
        409,
        'ALREADY_VERIFIED'
      );
    }

    if (
      profile.verificationCase &&
      (profile.verificationCase.status === 'UNASSIGNED' ||
        profile.verificationCase.status === 'UNDER_REVIEW')
    ) {
      throw new PersistentDatabaseError(
        'An application is already under review. Duplicate submissions are blocked.',
        409,
        'DUPLICATE_SUBMISSION'
      );
    }

    // Privacy-preserving duplicate check via HMAC hash only
    const duplicateDoc = await tx.identityDocument.findFirst({
      where: {
        documentNumberHash: docHash,
        profileId: { not: profile.id },
      },
      select: { id: true, profileId: true },
    });

    const verifCase = await tx.verificationCase.upsert({
      where: { profileId: profile.id },
      update: {
        status: 'UNASSIGNED',
        duplicateFlag: Boolean(duplicateDoc),
        duplicateNotes: duplicateDoc
          ? 'Potential duplicate document hash detected; officer review required.'
          : null,
        notes: 'Resubmitted by applicant.',
      },
      create: {
        profileId: profile.id,
        status: 'UNASSIGNED',
        duplicateFlag: Boolean(duplicateDoc),
        duplicateNotes: duplicateDoc
          ? 'Potential duplicate document hash detected; officer review required.'
          : null,
      },
    });

    const doc = await tx.identityDocument.create({
      data: {
        profileId: profile.id,
        docType,
        documentNumberMasked: maskedNumber,
        documentNumberHash: docHash,
        storagePath: `vault/documents/${params.userId}/${Date.now()}_${(params.fileName || 'doc.pdf').replace(/[^a-zA-Z0-9._-]/g, '_')}`,
        mimeType: 'application/pdf',
        fileSizeBytes: params.fileSizeBytes || 0,
        status: 'PENDING',
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.userId,
        action: 'DOCUMENT_UPLOADED',
        entityType: 'VerificationCase',
        entityId: verifCase.id,
        ipAddress: params.ipAddress || null,
        userAgent: params.userAgent || null,
        metadata: {
          docType,
          duplicateFlag: Boolean(duplicateDoc),
        },
      },
    });

    return {
      verificationRequestId: verifCase.id,
      documentId: doc.id,
      duplicateFlag: Boolean(duplicateDoc),
      status: 'SUBMITTED',
    };
  });
}

// ---------------------------------------------------------------------------
// OFFICER QUEUE & ATOMIC CONCURRENCY-SAFE DECISION
// ---------------------------------------------------------------------------

export async function pgGetPendingVerificationQueue(client?: PrismaClient) {
  const db = getDb(client);
  const cases = await db.verificationCase.findMany({
    where: {
      status: { in: ['UNASSIGNED', 'UNDER_REVIEW'] },
    },
    include: {
      profile: {
        include: {
          documents: { orderBy: { uploadedAt: 'desc' } },
          user: { select: { id: true, phone: true, email: true } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  return cases.map((c) => ({
    id: c.id,
    accountId: c.profile.userId,
    status: c.status === 'UNASSIGNED' ? 'SUBMITTED' : c.status,
    duplicateScore: c.duplicateFlag ? 95 : 0,
    duplicateCheckResult: c.duplicateFlag ? 'POSSIBLE_DUPLICATE' : 'CLEAN',
    createdAt: c.createdAt.toISOString(),
    account: {
      id: c.profile.userId,
      accountNumber: `APP-${c.profile.userId.slice(0, 8).toUpperCase()}`,
    },
    profile: {
      id: c.profile.id,
      fullName: c.profile.fullName,
      dateOfBirth: c.profile.dateOfBirth.toISOString().split('T')[0],
      gender: c.profile.gender,
      district: c.profile.city,
      bloodGroup: c.profile.bloodGroup || 'UNKNOWN',
      emergencyContactName: c.profile.emergencyContactName,
      emergencyContactPhone: c.profile.emergencyContactPhone,
    },
    documents: c.profile.documents.map((d) => ({
      id: d.id,
      documentType: d.docType,
      documentNumberMasked: d.documentNumberMasked || 'XXXX',
      status: d.status,
      s3ObjectKey: d.storagePath,
    })),
  }));
}

export async function pgOfficerDecision(
  params: {
    officerUserId: string;
    verificationRequestId: string;
    decision: 'APPROVE' | 'REJECT' | 'REQUEST_CORRECTION';
    notes?: string;
    rejectionReason?: string;
    ipAddress?: string | null;
    userAgent?: string | null;
  },
  client?: PrismaClient
) {
  const db = getDb(client);

  return db.$transaction(async (tx) => {
    const verifCase = await tx.verificationCase.findUnique({
      where: { id: params.verificationRequestId },
      include: { profile: true },
    });

    if (!verifCase) {
      throw new PersistentDatabaseError('Verification request ticket not found.', 404, 'CASE_NOT_FOUND');
    }

    const applicantUserId = verifCase.profile.userId;

    // Strict conflict-of-interest rule: officers may NEVER review their own application
    if (applicantUserId === params.officerUserId) {
      throw new PersistentDatabaseError(
        'CONFLICT OF INTEREST: Verification Officers are strictly prohibited from reviewing or approving their own identity application.',
        403,
        'SELF_APPROVAL_FORBIDDEN'
      );
    }

    if (params.decision === 'REJECT') {
      const reason = (params.rejectionReason || params.notes || '').trim();
      if (!reason) {
        throw new PersistentDatabaseError(
          'Mandatory rejection reason required.',
          400,
          'REJECTION_REASON_REQUIRED'
        );
      }

      const locked = await tx.verificationCase.updateMany({
        where: {
          id: verifCase.id,
          status: { in: ['UNASSIGNED', 'UNDER_REVIEW', 'INFO_REQUESTED'] },
        },
        data: {
          status: 'REJECTED',
          reviewedById: params.officerUserId,
          reviewedAt: new Date(),
          notes: reason,
        },
      });

      if (locked.count !== 1) {
        throw new PersistentDatabaseError(
          'This verification case has already been finalized.',
          409,
          'CASE_ALREADY_FINALIZED'
        );
      }

      await tx.identityDocument.updateMany({
        where: { profileId: verifCase.profileId, status: 'PENDING' },
        data: { status: 'REJECTED', rejectionReason: reason },
      });

      await tx.notification.create({
        data: {
          userId: applicantUserId,
          title: 'Verification Application Rejected',
          message: `Your AHCS verification could not be approved. Reason: "${reason}".`,
          category: 'VERIFICATION',
          channel: 'IN_APP',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: params.officerUserId,
          action: 'DOCUMENT_REJECTED',
          entityType: 'VerificationCase',
          entityId: verifCase.id,
          ipAddress: params.ipAddress || null,
          userAgent: params.userAgent || null,
          metadata: { rejectionReason: reason },
        },
      });

      return { status: 'REJECTED', rejectionReason: reason };
    }

    if (params.decision === 'REQUEST_CORRECTION') {
      const note = (params.notes || 'Correction required on submitted documents.').trim();
      const locked = await tx.verificationCase.updateMany({
        where: {
          id: verifCase.id,
          status: { in: ['UNASSIGNED', 'UNDER_REVIEW'] },
        },
        data: {
          status: 'INFO_REQUESTED',
          reviewedById: params.officerUserId,
          reviewedAt: new Date(),
          infoRequestNote: note,
          notes: note,
        },
      });

      if (locked.count !== 1) {
        throw new PersistentDatabaseError(
          'Correction can only be requested for pending cases.',
          409,
          'CASE_ALREADY_FINALIZED'
        );
      }

      await tx.auditLog.create({
        data: {
          actorId: params.officerUserId,
          action: 'CORRECTION_REQUESTED',
          entityType: 'VerificationCase',
          entityId: verifCase.id,
          ipAddress: params.ipAddress || null,
          userAgent: params.userAgent || null,
          metadata: { note },
        },
      });

      return { status: 'CORRECTION_REQUIRED' };
    }

    // --- APPROVE: Atomic optimistic lock prevents concurrent duplicate approvals ---
    const targetStatuses: VerificationCaseStatus[] = ['UNASSIGNED', 'UNDER_REVIEW', 'INFO_REQUESTED'];
    const claim = await tx.verificationCase.updateMany({
      where: {
        id: verifCase.id,
        status: { in: targetStatuses },
      },
      data: {
        status: 'APPROVED',
        reviewedById: params.officerUserId,
        reviewedAt: new Date(),
        notes: params.notes || 'Approved by verification officer',
      },
    });

    if (claim.count !== 1) {
      throw new PersistentDatabaseError(
        'This verification request has already been finalized or approved. Duplicate issuance is blocked.',
        409,
        'DUPLICATE_APPROVAL_BLOCKED'
      );
    }

    if (verifCase.duplicateFlag) {
      // Allow explicit officer override only with notes; already tracked in audit metadata
      if (!params.notes || params.notes.trim().length < 5) {
        throw new PersistentDatabaseError(
          'Duplicate flag detected: explicit officer review note is required to override.',
          409,
          'DUPLICATE_OVERRIDE_NOTE_REQUIRED'
        );
      }
    }

    await tx.identityDocument.updateMany({
      where: { profileId: verifCase.profileId, status: 'PENDING' },
      data: { status: 'VERIFIED', verifiedAt: new Date() },
    });

    // Unique permanent Client ID generation with collision retry
    let clientIdRecord = await tx.clientId.findUnique({
      where: { userId: applicantUserId },
    });

    if (!clientIdRecord) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const { clientId } = generateAhcsClientId('IN');
        try {
          clientIdRecord = await tx.clientId.create({
            data: {
              userId: applicantUserId,
              clientId,
              status: 'VERIFIED',
              issuedAt: new Date(),
            },
          });
          break;
        } catch (err) {
          if (!isUniqueViolation(err) || attempt === 4) {
            throw err;
          }
        }
      }
    }

    if (!clientIdRecord) {
      throw new PersistentDatabaseError('Failed to mint unique Client ID.', 500, 'CLIENT_ID_GEN_FAILED');
    }

    // Mint Card v1 (PENDING_ACTIVATION) + opaque hashed/encrypted CardToken
    const { code: rawActivationCode, codeHash } = generateCardActivationCode();
    const cardNumber = `CRD-${crypto.randomInt(1000, 9999)}-${crypto.randomInt(1000, 9999)}`;
    const expiresAt = new Date(Date.now() + CARD_VALIDITY_MS);

    const card = await tx.card.create({
      data: {
        clientIdId: clientIdRecord.id,
        userId: applicantUserId,
        cardNumber,
        version: 1,
        status: 'PENDING_ACTIVATION',
        activationCodeHash: codeHash,
        expiresAt,
      },
    });

    const rawQrToken = generateSecureAccessToken();
    const tokenHash = hashQrToken(rawQrToken);
    const nonce = crypto.randomBytes(16).toString('hex');

    await tx.cardToken.create({
      data: {
        clientIdId: clientIdRecord.id,
        cardId: card.id,
        tokenHash,
        publicTokenEncrypted: encryptQrToken(rawQrToken),
        signature: signQrPayload(tokenHash),
        nonce,
        expiresAt,
        isRevoked: false,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.officerUserId,
        action: 'PROFILE_APPROVED',
        entityType: 'ClientId',
        entityId: clientIdRecord.id,
        ipAddress: params.ipAddress || null,
        userAgent: params.userAgent || null,
        metadata: {
          clientId: clientIdRecord.clientId,
          cardNumber: card.cardNumber,
          verificationCaseId: verifCase.id,
          duplicateOverride: verifCase.duplicateFlag,
        },
      },
    });

    return {
      status: 'APPROVED',
      clientId: clientIdRecord.clientId,
      card: {
        id: card.id,
        cardNumber: card.cardNumber,
        status: card.status,
      },
      qrToken: {
        token: rawQrToken,
      },
      activationCode: rawActivationCode,
    };
  });
}

// ---------------------------------------------------------------------------
// CARD LIFECYCLE: ACTIVATE, REPLACE, REVOKE (ALL TRANSACTIONAL)
// ---------------------------------------------------------------------------

export async function pgActivateCard(
  params: {
    userId: string;
    activationCode: string;
    ipAddress?: string | null;
    userAgent?: string | null;
  },
  client?: PrismaClient
) {
  const db = getDb(client);
  const enteredHash = crypto.createHash('sha256').update(params.activationCode.trim()).digest('hex');

  return db.$transaction(async (tx) => {
    const card = await tx.card.findFirst({
      where: { userId: params.userId, status: { not: 'REPLACED' } },
      orderBy: { version: 'desc' },
    });

    if (!card) {
      throw new PersistentDatabaseError('No issued health card found for this account.', 404, 'CARD_NOT_FOUND');
    }

    if (card.status === 'ACTIVE') {
      return { alreadyActive: true, card };
    }

    if (card.status !== 'PENDING_ACTIVATION') {
      throw new PersistentDatabaseError(
        `Card cannot be activated from status ${card.status}.`,
        409,
        'CARD_INVALID_STATE'
      );
    }

    if (!timingSafeHexEqual(enteredHash, card.activationCodeHash)) {
      throw new PersistentDatabaseError('Invalid card activation code.', 400, 'INVALID_ACTIVATION_CODE');
    }

    const updated = await tx.card.updateMany({
      where: { id: card.id, status: 'PENDING_ACTIVATION' },
      data: {
        status: 'ACTIVE',
        activatedAt: new Date(),
        activatedByUserId: params.userId,
      },
    });

    if (updated.count !== 1) {
      throw new PersistentDatabaseError('Card activation state changed concurrently.', 409, 'CONCURRENT_UPDATE');
    }

    await tx.clientId.update({
      where: { id: card.clientIdId },
      data: { status: 'ACTIVE', lastStatusChange: new Date() },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.userId,
        action: 'CARD_ACTIVATED',
        entityType: 'Card',
        entityId: card.id,
        ipAddress: params.ipAddress || null,
        userAgent: params.userAgent || null,
        metadata: { cardNumber: card.cardNumber },
      },
    });

    const refreshed = await tx.card.findUniqueOrThrow({ where: { id: card.id } });
    return { alreadyActive: false, card: refreshed };
  });
}

export async function pgReplaceCard(
  params: {
    userId: string;
    reason?: string;
    ipAddress?: string | null;
    userAgent?: string | null;
  },
  client?: PrismaClient
) {
  const db = getDb(client);
  const reason = (params.reason || 'REPLACEMENT_REQUESTED').trim();

  return db.$transaction(async (tx) => {
    const clientIdRecord = await tx.clientId.findUnique({ where: { userId: params.userId } });
    if (!clientIdRecord) {
      throw new PersistentDatabaseError('No issued Client ID found for this account.', 400, 'NO_CLIENT_ID');
    }

    const latestCard = await tx.card.findFirst({
      where: { clientIdId: clientIdRecord.id },
      orderBy: { version: 'desc' },
    });

    if (latestCard && latestCard.status !== 'REPLACED') {
      await tx.card.update({
        where: { id: latestCard.id },
        data: { status: 'REPLACED', revokedAt: new Date(), revokedReason: reason },
      });
      await tx.cardToken.updateMany({
        where: { cardId: latestCard.id, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date(), revokedReason: reason },
      });
      await tx.auditLog.create({
        data: {
          actorId: params.userId,
          action: 'CARD_REPLACED',
          entityType: 'Card',
          entityId: latestCard.id,
          ipAddress: params.ipAddress || null,
          userAgent: params.userAgent || null,
          metadata: { reason, cardNumber: latestCard.cardNumber },
        },
      });
    }

    const { code: rawActivationCode, codeHash } = generateCardActivationCode();
    const newVersion = (latestCard?.version || 0) + 1;
    const cardNumber = `CRD-${crypto.randomInt(1000, 9999)}-${crypto.randomInt(1000, 9999)}`;
    const expiresAt = new Date(Date.now() + CARD_VALIDITY_MS);

    const newCard = await tx.card.create({
      data: {
        clientIdId: clientIdRecord.id,
        userId: params.userId,
        cardNumber,
        version: newVersion,
        status: 'PENDING_ACTIVATION',
        activationCodeHash: codeHash,
        expiresAt,
      },
    });

    const rawQrToken = generateSecureAccessToken();
    const tokenHash = hashQrToken(rawQrToken);
    await tx.cardToken.create({
      data: {
        clientIdId: clientIdRecord.id,
        cardId: newCard.id,
        tokenHash,
        publicTokenEncrypted: encryptQrToken(rawQrToken),
        signature: signQrPayload(tokenHash),
        nonce: crypto.randomBytes(16).toString('hex'),
        expiresAt,
        isRevoked: false,
      },
    });

    return {
      card: newCard,
      clientId: clientIdRecord.clientId,
      activationCode: rawActivationCode,
    };
  });
}

export async function pgRevokeCard(
  params: {
    actorUserId: string;
    isStaff: boolean;
    cardId?: string;
    reason?: string;
    ipAddress?: string | null;
    userAgent?: string | null;
  },
  client?: PrismaClient
) {
  const db = getDb(client);
  const reason = (params.reason || 'USER_REQUESTED').trim();

  return db.$transaction(async (tx) => {
    const targetCard = params.cardId
      ? await tx.card.findUnique({ where: { id: params.cardId } })
      : await tx.card.findFirst({
          where: { userId: params.actorUserId, status: { not: 'REPLACED' } },
          orderBy: { version: 'desc' },
        });

    if (!targetCard) {
      throw new PersistentDatabaseError('Target health card not found.', 404, 'CARD_NOT_FOUND');
    }

    const isOwner = targetCard.userId === params.actorUserId;
    if (!isOwner && !params.isStaff) {
      throw new PersistentDatabaseError(
        'FORBIDDEN: You are not authorized to revoke this card.',
        403,
        'FORBIDDEN'
      );
    }

    if (targetCard.status === 'REVOKED') {
      return { alreadyRevoked: true, card: targetCard };
    }

    await tx.card.update({
      where: { id: targetCard.id },
      data: { status: 'REVOKED', revokedAt: new Date(), revokedReason: reason },
    });

    await tx.cardToken.updateMany({
      where: { cardId: targetCard.id, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date(), revokedReason: reason },
    });

    await tx.clientId.update({
      where: { id: targetCard.clientIdId },
      data: { status: 'SUSPENDED', lastStatusChange: new Date(), statusReason: reason },
    });

    await tx.auditLog.create({
      data: {
        actorId: params.actorUserId,
        action: 'CARD_REVOKED',
        entityType: 'Card',
        entityId: targetCard.id,
        ipAddress: params.ipAddress || null,
        userAgent: params.userAgent || null,
        metadata: { reason, cardNumber: targetCard.cardNumber, revokedByOwner: isOwner },
      },
    });

    const refreshed = await tx.card.findUniqueOrThrow({ where: { id: targetCard.id } });
    return { alreadyRevoked: false, card: refreshed };
  });
}

// ---------------------------------------------------------------------------
// PUBLIC STATUS-ONLY VERIFICATION (ZERO PERSONAL / MEDICAL DATA)
// ---------------------------------------------------------------------------

export async function pgVerifyPublicReference(
  normalizedInput: string,
  client?: PrismaClient
): Promise<{
  found: boolean;
  valid: boolean;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'REVOKED' | 'EXPIRED' | 'NOT_FOUND';
  issuedAt: string | null;
  expiresAt: string | null;
}> {
  const db = getDb(client);
  const upper = normalizedInput.toUpperCase();

  // 1. Check Client ID lookup
  const cid = await db.clientId.findUnique({
    where: { clientId: upper },
    include: {
      cards: { orderBy: { version: 'desc' }, take: 1 },
    },
  });

  if (cid) {
    const latestCard = cid.cards[0];
    const computed = computeCardStatus(latestCard?.status, latestCard?.expiresAt, cid.status === 'SUSPENDED' || cid.status === 'DEACTIVATED', false);
    return {
      found: true,
      valid: computed === 'ACTIVE',
      status: computed,
      issuedAt: (latestCard?.activatedAt || latestCard?.createdAt || cid.issuedAt || cid.createdAt).toISOString(),
      expiresAt: latestCard?.expiresAt ? latestCard.expiresAt.toISOString() : null,
    };
  }

  // 2. Check opaque hashed QR token lookup (including revoked tokens!)
  const tokenHash = hashQrToken(normalizedInput);
  const tokenRow = await db.cardToken.findUnique({
    where: { tokenHash },
    include: {
      card: true,
      clientIdRecord: {
        include: { cards: { orderBy: { version: 'desc' }, take: 1 } },
      },
    },
  });

  if (!tokenRow) {
    return { found: false, valid: false, status: 'NOT_FOUND', issuedAt: null, expiresAt: null };
  }

  const card = tokenRow.card || tokenRow.clientIdRecord.cards[0];
  const cidStatus = tokenRow.clientIdRecord.status;
  const computed = computeCardStatus(
    card?.status,
    tokenRow.expiresAt || card?.expiresAt,
    cidStatus === 'SUSPENDED' || cidStatus === 'DEACTIVATED',
    tokenRow.isRevoked
  );

  return {
    found: true,
    valid: computed === 'ACTIVE',
    status: computed,
    issuedAt: (card?.activatedAt || card?.createdAt || tokenRow.createdAt).toISOString(),
    expiresAt: (tokenRow.expiresAt || card?.expiresAt || null)?.toISOString() || null,
  };
}

function computeCardStatus(
  cardStatus: CardStatus | undefined,
  expiresAt: Date | undefined | null,
  clientIdDisabled: boolean,
  tokenRevoked: boolean
): 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'REVOKED' | 'EXPIRED' {
  if (tokenRevoked || cardStatus === 'REVOKED' || cardStatus === 'REPLACED') return 'REVOKED';
  if (clientIdDisabled || cardStatus === 'SUSPENDED') return 'SUSPENDED';
  if (expiresAt && expiresAt.getTime() < Date.now()) return 'EXPIRED';
  if (cardStatus === 'ACTIVE') return 'ACTIVE';
  return 'INACTIVE';
}

export async function pgGetCardForOwnerPdf(
  params: { userId: string; requestedCardId?: string | null },
  client?: PrismaClient
) {
  const db = getDb(client);
  const user = await db.user.findUnique({
    where: { id: params.userId },
    include: {
      profile: true,
      clientIdRecord: {
        include: {
          cards: {
            orderBy: { version: 'desc' },
            include: { cardTokens: { where: { isRevoked: false }, orderBy: { createdAt: 'desc' }, take: 1 } },
          },
        },
      },
    },
  });

  if (!user) {
    throw new PersistentDatabaseError('No member account found for this session.', 404, 'USER_NOT_FOUND');
  }

  const card = user.clientIdRecord?.cards.find((c) => c.status !== 'REPLACED');
  if (params.requestedCardId && (!card || card.id !== params.requestedCardId)) {
    throw new PersistentDatabaseError(
      'FORBIDDEN: You can only download your own issued AHCS Health Card.',
      403,
      'FORBIDDEN'
    );
  }

  if (!user.clientIdRecord || !card) {
    throw new PersistentDatabaseError(
      'No issued AHCS Health Card found. Cards are issued only after officer approval.',
      403,
      'NO_CARD'
    );
  }

  if (card.status !== 'ACTIVE') {
    throw new PersistentDatabaseError(
      `Card PDF download is available only for ACTIVE cards (current status: ${card.status}).`,
      403,
      'CARD_NOT_ACTIVE'
    );
  }

  const tokenRow = card.cardTokens[0];
  const rawQrToken = tokenRow ? decryptQrToken(tokenRow.publicTokenEncrypted) : null;
  if (!tokenRow || !rawQrToken) {
    throw new PersistentDatabaseError(
      'No active verification QR token found for this card.',
      409,
      'QR_TOKEN_MISSING'
    );
  }

  return {
    memberName: user.profile?.fullName || 'Verified Member',
    clientId: user.clientIdRecord.clientId,
    cardId: card.id,
    cardNumber: card.cardNumber,
    version: card.version,
    issuedAt: (card.activatedAt || card.createdAt).toISOString(),
    expiresAt: card.expiresAt.toISOString(),
    rawQrToken,
  };
}
