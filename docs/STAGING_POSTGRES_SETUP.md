# AHCS Isolated Staging PostgreSQL Setup & Migration Runbook (No Secrets)

This guide connects the **`staging`** branch (Vercel Preview) to a **completely separate PostgreSQL database** (for example, a dedicated Neon or Supabase staging branch).

> **Safety rule:** NEVER point `staging` / Preview `DATABASE_URL` at production. NEVER run `prisma db push` or `prisma migrate reset` against shared or existing data.

## 1. Create an isolated staging database

1. Create a brand-new, empty project or branch named `ahcs-staging` in Neon or Supabase (or a disposable local Postgres DB).
2. Copy its pooled PostgreSQL connection string (`?sslmode=require` for remote).

## 2. Configure Vercel Preview Environment Variables

In **Vercel → Project Settings → Environment Variables**, add the following scoped to **Preview** (`staging` branch) **only**:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Your isolated `ahcs-staging` Postgres connection string |
| `AHCS_PERSISTENCE_MODE` | `postgres` (fail-closed DB mode; zero JSON fallback) |
| `AHCS_STAGING_MODE` | `true` |
| `STAGING_TEST_OTP_ALLOWLIST` | `+919000000101,applicant.staging@ahcs.invalid,+919000000901,officer.staging@ahcs.invalid` |
| `STAGING_EPHEMERAL_SECRET` | Random 64-char hex secret generated exclusively for staging (**required** in persistent mode) |
| `SESSION_SECRET` | Random 64-char hex secret generated exclusively for staging (**required** in persistent mode) |
| `PEPPER_SECRET` | Random 32-char hex secret generated exclusively for staging (**required** in persistent mode) |
| `NEXT_PUBLIC_APP_URL` | Your Vercel Preview URL (e.g. `https://<preview>.vercel.app`) |

> **Fail-Closed Secret Rule:** When `AHCS_PERSISTENCE_MODE=postgres` or `DATABASE_URL` is configured, there are **NO hardcoded crypto key fallbacks**. Missing or weak placeholder secrets return `HTTP 503 CRYPTO_SECRET_MISSING`.

## 3. Migration Chain Overview

Committed migrations execute strictly in timestamp order:

1. `prisma/migrations/20261225000000_baseline_schema/migration.sql` — Exact baseline schema from pre-Phase-1 commit `9a077c8` (all 31 tables, 8 enums).
2. `prisma/migrations/20261226000000_phase1_card_workflow/migration.sql` — Strictly additive Phase 1 migration (`CardStatus`, `Card` table, optional `User.email`/`emailVerifiedAt`, `Profile.emergencyContactRelation`, `CardToken.cardId`/`publicTokenEncrypted`/`revokedReason`, unique indexes, FKs, `UserRole` partial unique indexes, immutable `AuditLog` trigger).

### Path A — Brand-New Empty Isolated Staging Database (Recommended)

```bash
export DATABASE_URL="postgresql://...ahcs_staging..."
npx prisma generate
npx prisma migrate deploy
```

### Path B — Existing Staging Database Already Matching Exact Pre-Phase-1 Schema (`9a077c8`)

> **Use ONLY after confirming the staging DB schema already matches `9a077c8:prisma/schema.prisma` exactly.** Never run this on production or on a mismatched schema. Do **not** run `prisma db push` or `prisma migrate reset`.

```bash
export DATABASE_URL="postgresql://...ahcs_staging..."
npx prisma generate
# Mark the baseline migration as already applied (no tables dropped or recreated)
npx prisma migrate resolve --applied 20261225000000_baseline_schema
# Apply only the additive Phase 1 migration
npx prisma migrate deploy
```

## 4. Seed Synthetic Staging Data (Idempotent)

```bash
export DATABASE_URL="postgresql://...ahcs_staging..."
export AHCS_CONFIRM_STAGING_DB="YES_ISOLATED_STAGING"
node scripts/seed_postgres_staging.mjs
```

The seed script refuses Vercel production, `NODE_ENV=production` without `AHCS_STAGING_MODE=true`, prod-like DB URLs/hosts, and remote URLs without `AHCS_CONFIRM_STAGING_DB=YES_ISOLATED_STAGING`.

It provisions:
- Synthetic Verification Officer: `+919000000901` (`STG-VO-01`)
- Synthetic Applicant: `+919000000101` (`Aarav Demo Applicant`)
- Masked/hashed synthetic `IdentityDocument` + `VerificationCase` (`UNASSIGNED`)
- 2 distinct `[STAGING DEMO]` facilities (Bengaluru Clinic, Mumbai Lab)
- 3 draft unpriced membership plans (`isActive: false`)

## 5. Test OTP Rules

- Test OTP is **strictly restricted** to identifiers in `STAGING_TEST_OTP_ALLOWLIST`.
- Non-allowlisted numbers/emails never receive a test OTP or preview bypass.
- When `VERCEL_ENV === 'production'`, staging test OTP code paths unconditionally return `false` / throw.
- Raw OTP codes and secrets are never written to console logs or `AuditLog.metadata`.
