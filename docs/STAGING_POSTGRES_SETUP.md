# AHCS Isolated Staging PostgreSQL Setup (No Secrets)

This guide connects the **`staging`** branch (Vercel Preview) to a **completely separate PostgreSQL database** (for example, a dedicated Neon or Supabase staging branch).

> **Safety rule:** NEVER point `staging` / Preview `DATABASE_URL` at the production database.

## 1. Create an isolated staging database

1. Create a new project or branch named `ahcs-staging` in Neon or Supabase.
2. Copy its pooled PostgreSQL connection string (`?sslmode=require`).

## 2. Configure Vercel Preview Environment Variables

In **Vercel → Project Settings → Environment Variables**, add the following scoped to **Preview** (`staging` branch) **only**:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Your isolated `ahcs-staging` Postgres connection string |
| `AHCS_PERSISTENCE_MODE` | `postgres` (enforces fail-closed DB mode with zero JSON fallback) |
| `AHCS_STAGING_MODE` | `true` |
| `STAGING_TEST_OTP_ALLOWLIST` | `+919000000101,applicant.staging@ahcs.invalid,+919000000901,officer.staging@ahcs.invalid` |
| `STAGING_EPHEMERAL_SECRET` | Random 64-char hex secret generated exclusively for staging |
| `SESSION_SECRET` | Random 64-char hex secret generated exclusively for staging |
| `PEPPER_SECRET` | Random 32-char hex secret generated exclusively for staging |
| `NEXT_PUBLIC_APP_URL` | Your Vercel Preview URL (e.g. `https://<preview>.vercel.app`) |

## 3. Apply Versioned Migration & Seed Synthetic Data

Run locally against the staging database URL (never production):

```bash
export DATABASE_URL="postgresql://...ahcs_staging..."
export AHCS_CONFIRM_STAGING_DB="YES_ISOLATED_STAGING"
npx prisma generate
npx prisma migrate deploy
node scripts/seed_postgres_staging.mjs
```

The seed script is **idempotent**, refuses production environments/hostnames, and requires `AHCS_CONFIRM_STAGING_DB=YES_ISOLATED_STAGING` for remote hosts.

It provisions:
- Synthetic Verification Officer: `+919000000901` (`STG-VO-01`)
- Synthetic Applicant: `+919000000101` (`Aarav Demo Applicant`)
- 2 distinct `[STAGING DEMO]` facilities (Bengaluru Clinic, Mumbai Lab)
- 3 draft unpriced membership plans (`isActive: false`)

## 4. Test OTP Rules

- Test OTP is **strictly restricted** to identifiers in `STAGING_TEST_OTP_ALLOWLIST`.
- Non-allowlisted numbers/emails never receive a test OTP or preview bypass.
- When `VERCEL_ENV === 'production'`, staging test OTP code paths unconditionally return `false` / throw.

## 5. Backups & Persistence Check

1. Enable point-in-time recovery (PITR) or daily automated snapshots on your Postgres provider.
2. Verify persistence after a fresh staging deployment: approve the synthetic applicant, redeploy `staging` without re-running the seed script, and confirm `/api/v1/verify` and `/api/v1/auth/me` still return the issued credential.
