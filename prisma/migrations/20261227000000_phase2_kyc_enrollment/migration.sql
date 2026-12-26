-- ==============================================================================
-- AHCS Phase 2 — Additive KYC Enrollment, Encrypted Object Metadata & Consent
-- Migration: 20261227000000_phase2_kyc_enrollment
-- Safety: Strictly additive / idempotent. Zero DROP TABLE / TRUNCATE / DELETE.
-- ==============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'KycStage') THEN
    CREATE TYPE "KycStage" AS ENUM (
      'DRAFT',
      'OTP_VERIFIED',
      'PROFILE_COMPLETE',
      'DOCUMENT_PENDING',
      'PHOTO_PENDING',
      'SUBMITTED',
      'UNDER_REVIEW',
      'RESUBMISSION_REQUIRED',
      'GUARDIAN_REQUIRED',
      'APPROVED',
      'REJECTED'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'EnrollmentDocCategory') THEN
    CREATE TYPE "EnrollmentDocCategory" AS ENUM (
      'PASSPORT',
      'DRIVING_LICENCE',
      'VOTER_ID',
      'OTHER_GOVT_ID',
      'PAN_OPTIONAL'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MalwareScanStatus') THEN
    CREATE TYPE "MalwareScanStatus" AS ENUM (
      'PENDING_SCANNER_UNCONFIGURED',
      'CLEAN',
      'QUARANTINED',
      'REJECTED'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "KycEnrollmentDraft" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "stage" "KycStage" NOT NULL DEFAULT 'DRAFT',
  "displayCardName" TEXT,
  "isAdultConfirmed" BOOLEAN NOT NULL DEFAULT false,
  "guardianRequired" BOOLEAN NOT NULL DEFAULT false,
  "optionalEmail" TEXT,
  "optionalEmailVerifiedAt" TIMESTAMP(3),
  "selectedDocCategory" "EnrollmentDocCategory",
  "docPurposeNote" TEXT,
  "docNumberMasked" TEXT,
  "docNumberHash" TEXT,
  "documentObjectKey" TEXT,
  "photoObjectKey" TEXT,
  "photoCaptureSource" TEXT,
  "livenessVerified" BOOLEAN NOT NULL DEFAULT false,
  "consentIdentityVerif" BOOLEAN NOT NULL DEFAULT false,
  "consentPhoto" BOOLEAN NOT NULL DEFAULT false,
  "consentOptionalComms" BOOLEAN NOT NULL DEFAULT false,
  "consentNoticeVersion" TEXT NOT NULL DEFAULT '2026-12-v1',
  "retentionPolicyVersion" TEXT NOT NULL DEFAULT '2026-12-draft-v1',
  "consentedAt" TIMESTAMP(3),
  "resubmissionNote" TEXT,
  "rejectionReason" TEXT,
  "duplicateEscalated" BOOLEAN NOT NULL DEFAULT false,
  "assignedReviewerId" TEXT,
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "submittedAt" TIMESTAMP(3),
  "lastStepCompleted" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "KycEnrollmentDraft_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KycEnrollmentDraft_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "KycEnrollmentDraft_userId_key" ON "KycEnrollmentDraft"("userId");
CREATE INDEX IF NOT EXISTS "KycEnrollmentDraft_stage_idx" ON "KycEnrollmentDraft"("stage");
CREATE INDEX IF NOT EXISTS "KycEnrollmentDraft_docNumberHash_idx" ON "KycEnrollmentDraft"("docNumberHash");
CREATE INDEX IF NOT EXISTS "KycEnrollmentDraft_assignedReviewerId_idx" ON "KycEnrollmentDraft"("assignedReviewerId");

CREATE TABLE IF NOT EXISTS "EncryptedObjectMeta" (
  "id" TEXT NOT NULL,
  "ownerUserId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "purpose" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "sha256Hex" TEXT NOT NULL,
  "ivB64" TEXT NOT NULL,
  "authTagB64" TEXT NOT NULL,
  "encryptionScheme" TEXT NOT NULL DEFAULT 'AES-256-GCM',
  "scanStatus" "MalwareScanStatus" NOT NULL DEFAULT 'PENDING_SCANNER_UNCONFIGURED',
  "expiresAt" TIMESTAMP(3),
  "deletedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EncryptedObjectMeta_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EncryptedObjectMeta_ownerUserId_fkey" FOREIGN KEY ("ownerUserId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "EncryptedObjectMeta_objectKey_key" ON "EncryptedObjectMeta"("objectKey");
CREATE INDEX IF NOT EXISTS "EncryptedObjectMeta_ownerUserId_purpose_idx" ON "EncryptedObjectMeta"("ownerUserId", "purpose");

CREATE TABLE IF NOT EXISTS "KycConsentRecord" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "consentType" TEXT NOT NULL,
  "granted" BOOLEAN NOT NULL,
  "noticeVersion" TEXT NOT NULL,
  "language" TEXT NOT NULL DEFAULT 'en',
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "withdrawnAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "KycConsentRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KycConsentRecord_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "KycConsentRecord_userId_consentType_idx" ON "KycConsentRecord"("userId", "consentType");

CREATE TABLE IF NOT EXISTS "PrivacyRequest" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "requestType" TEXT NOT NULL,
  "reason" TEXT,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PrivacyRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PrivacyRequest_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "PrivacyRequest_userId_status_idx" ON "PrivacyRequest"("userId", "status");
