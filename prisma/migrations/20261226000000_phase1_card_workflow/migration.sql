-- ==============================================================================
-- AHCS Phase 1 — Non-Destructive Card Workflow & Persistence Migration
-- Migration: 20261226000000_phase1_card_workflow
-- Safety: Strictly additive / idempotent. Zero DROP TABLE / TRUNCATE / DELETE.
-- ==============================================================================

-- 1. CardStatus enum (additive)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CardStatus') THEN
    CREATE TYPE "CardStatus" AS ENUM (
      'PENDING_ACTIVATION',
      'ACTIVE',
      'SUSPENDED',
      'REVOKED',
      'REPLACED'
    );
  END IF;
END $$;

-- 2. Optional email columns on User (for email OTP compatibility)
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "email" TEXT,
  ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");

-- 3. Optional emergencyContactRelation on Profile
ALTER TABLE "Profile"
  ADD COLUMN IF NOT EXISTS "emergencyContactRelation" TEXT;

-- 4. Card table (relational card lifecycle backed by DB uniqueness)
CREATE TABLE IF NOT EXISTS "Card" (
  "id" TEXT NOT NULL,
  "clientIdId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "cardNumber" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "status" "CardStatus" NOT NULL DEFAULT 'PENDING_ACTIVATION',
  "activationCodeHash" TEXT NOT NULL,
  "activatedAt" TIMESTAMP(3),
  "activatedByUserId" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "revokedReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Card_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Card_clientIdId_fkey" FOREIGN KEY ("clientIdId")
    REFERENCES "ClientId"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Card_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "Card_cardNumber_key" ON "Card"("cardNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "Card_clientIdId_version_key" ON "Card"("clientIdId", "version");
CREATE INDEX IF NOT EXISTS "Card_userId_status_idx" ON "Card"("userId", "status");
CREATE INDEX IF NOT EXISTS "Card_cardNumber_idx" ON "Card"("cardNumber");

-- 5. Additive columns on CardToken (relational link + encrypted owner token)
ALTER TABLE "CardToken"
  ADD COLUMN IF NOT EXISTS "cardId" TEXT,
  ADD COLUMN IF NOT EXISTS "publicTokenEncrypted" TEXT,
  ADD COLUMN IF NOT EXISTS "revokedReason" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'CardToken_cardId_fkey'
  ) THEN
    ALTER TABLE "CardToken"
      ADD CONSTRAINT "CardToken_cardId_fkey"
      FOREIGN KEY ("cardId") REFERENCES "Card"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "CardToken_cardId_idx" ON "CardToken"("cardId");

-- 6. UserRole partial unique indexes (safe idempotent guard)
CREATE UNIQUE INDEX IF NOT EXISTS "user_role_org_unique"
  ON "UserRole" ("userId", "role", "organizationId")
  WHERE "organizationId" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "user_role_global_unique"
  ON "UserRole" ("userId", "role")
  WHERE "organizationId" IS NULL;

-- 7. Enforce immutable append-only behavior on AuditLog
CREATE OR REPLACE FUNCTION enforce_audit_log_immutable()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'UPDATE and DELETE operations are strictly forbidden on AuditLog table';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_log_immutable ON "AuditLog";

CREATE TRIGGER trg_audit_log_immutable
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION enforce_audit_log_immutable();
