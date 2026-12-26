-- AHCS Phase 3 Additive Migration: Private S3 Storage, AAD Integrity & ClamAV Scan Binding
-- Non-destructive ALTER TABLE only; preserves all existing Phase 1 & Phase 2 records.

ALTER TABLE "EncryptedObjectMeta"
  ADD COLUMN IF NOT EXISTS "evidenceVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "storageBackend" TEXT NOT NULL DEFAULT 'LOCAL_FIXTURE',
  ADD COLUMN IF NOT EXISTS "encryptionAadHash" TEXT,
  ADD COLUMN IF NOT EXISTS "scanEngine" TEXT,
  ADD COLUMN IF NOT EXISTS "scanSignatureVersion" TEXT,
  ADD COLUMN IF NOT EXISTS "scanSha256Bound" TEXT,
  ADD COLUMN IF NOT EXISTS "scanEvidenceVersion" INTEGER,
  ADD COLUMN IF NOT EXISTS "scanVerdictDetail" TEXT,
  ADD COLUMN IF NOT EXISTS "scannedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "quarantinedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "retentionUntil" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "EncryptedObjectMeta_scanStatus_idx"
  ON "EncryptedObjectMeta"("scanStatus");
