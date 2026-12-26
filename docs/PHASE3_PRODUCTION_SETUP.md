# AHCS Phase 3 — Production Integrations & Readiness Checklist

> **Status:** Backend adapters implemented on isolated branch `feature/phase3-production-integrations` (off `ef7256e`). **All live production capabilities remain DEFAULT OFF (fail-closed)** until hosted services, DLT templates, private ClamAV hosting, and legal retention approval are confirmed.

---

## 1. Observed Account / Environment Availability (Names Only — Zero Secret Values)

| Surface | Observed Status | Action Required |
|---|---|---|
| Local `.env` / `.env.local` | Not present (only `.env.example`) | Keep secrets out of git |
| Local `vercel` CLI & `.vercel/project.json` | Not installed / not linked | Abhishek must inspect Vercel Dashboard → Settings → Environment Variables |
| Local `docker` | Not installed | Real MinIO + ClamAV runs in GitHub Actions CI or hosted staging |
| GitHub repo secrets (`gh secret list`) | Empty (0 configured) | None needed for public CI; add only when staging hosted DB tests are approved |
| GitHub repo variables (`gh variable list`) | Empty (0 configured) | None configured |
| GitHub environments (`gh api .../environments`) | `Preview`, `Production` (managed by `vercel[bot]`) | Do NOT mix staging/preview credentials with production |

---

## 2. Exact Required Server-Only Environment Variables

### A. PostgreSQL (Pooled Runtime + Direct Migrations)
- `AHCS_PERSISTENCE_MODE="postgres"`
- `DATABASE_URL` — Pooled connection URL (e.g. Neon/Supabase PgBouncer pooler with `sslmode=require`)
- `DIRECT_URL` — **Unpooled direct connection URL** used by `prisma migrate deploy` (required by Prisma `directUrl = env("DIRECT_URL")`)

### B. Dedicated Encryption & Session Secrets (min 32 random bytes each, distinct!)
- `SESSION_SECRET`
- `PEPPER_SECRET`
- `KYC_STORAGE_ENCRYPTION_KEY` (dedicated key for AES-256-GCM envelope encryption with metadata-bound AAD)

### C. Private S3-Compatible Object Storage (India `ap-south-1` recommended, TLS mandatory)
- `KYC_S3_REGION` (e.g. `ap-south-1`)
- `KYC_S3_BUCKET` (**private bucket only**, Block Public Access ON, zero public URLs)
- `KYC_S3_ENDPOINT` (optional for AWS S3; required `https://` for Cloudflare R2 / Wasabi / Backblaze B2 / self-hosted MinIO)
- `KYC_S3_ACCESS_KEY_ID` (least-privilege IAM policy: `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` scoped to `kyc-private/*` ONLY)
- `KYC_S3_SECRET_ACCESS_KEY`
- `KYC_S3_FORCE_PATH_STYLE` (`false` for AWS/R2, `true` for MinIO)
- `KYC_S3_SSE` (`AES256` default)

### D. Controlled Private ClamAV Scanner (NEVER VirusTotal / public unencrypted `clamd`)
- `CLAMAV_HOST` (private VPC/Tailscale/Fly.io/Render private service hostname — unencrypted public hosts are **rejected** by `resolveClamavConfig()`)
- `CLAMAV_PORT` (`3310`)
- `CLAMAV_TIMEOUT_MS` (`15000`)
- `CLAMAV_TLS` (`true` required for non-private endpoints; strict `rejectUnauthorized: true`)
- `CLAMAV_CA_CERT_B64` (optional base64-encoded private CA certificate PEM for authenticated TLS)
- `CLAMAV_PRIVATE_NETWORK` (`true` only if hostname resolves exclusively over private VPC/WireGuard/mesh)
- `CLAMAV_MAX_SIGNATURE_AGE_HOURS` (`72` default — stale or unparseable `zVERSION` signature DB timestamps fail closed into `QUARANTINED`)
- **Failure behavior:** Timeout, unreachable, stale signature DB, or unknown response → **`QUARANTINED`** (fail closed; reviewer access & approval blocked).

### E. India DLT-Compliant Transactional SMS OTP (Official Fast2SMS `bulkV2` Docs)
- `FAST2SMS_API_KEY`
- `FAST2SMS_SENDER_ID` (TRAI DLT approved 3–6 char header)
- **Option A (`route: "dlt"` — Fast2SMS DLT Manager):**
  - `FAST2SMS_DLT_MESSAGE_ID` (numeric **Message ID** from Fast2SMS DLT Manager — NOT the 19-digit TRAI template ID)
- **Option B (`route: "dlt_manual"` — direct template pass-through):**
  - `FAST2SMS_DLT_TEMPLATE_ID` (19-digit TRAI content template ID)
  - `FAST2SMS_ENTITY_ID` (Principal Entity ID)
  - `FAST2SMS_DLT_MESSAGE_TEMPLATE` (exact character-for-character approved text containing `{#var#}`)
- *(Alternative)* `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`

### F. Capability Feature Flags (STRICTLY DEFAULT OFF!)
- `AHCS_LIVE_KYC_ENABLED="false"` — requires DB + `KYC_STORAGE_ENCRYPTION_KEY` + TLS S3 + private ClamAV + `AHCS_LEGAL_RETENTION_APPROVED="true"`
- `AHCS_LIVE_SMS_OTP_ENABLED="false"` — requires complete DLT SMS config
- `AHCS_LEGAL_RETENTION_APPROVED="false"` — flip ONLY after qualified privacy/legal sign-off on retention days & deletion SLA
- `KYC_EVIDENCE_RETENTION_DAYS="90"`

---

## 3. Status-Only Readiness Endpoint
- `GET /api/v1/system/readiness` (`Cache-Control: no-store`)
- Returns ONLY booleans and enum statuses (`READY` / `NOT_READY_FAIL_CLOSED`, blocker codes). Never exposes secrets, hosts, bucket names, DB URLs, or phone numbers.
- Pass `?strict=1` for HTTP `503` when not ready.

---

## 4. Isolated Preview-Only Hosted DB Plan (Recommended — Zero Prod Risk)
1. Create a **separate** Neon or Supabase project (or isolated staging branch) named `ahcs-staging-preview` (`ap-south-1` Mumbai / Singapore).
2. Set `DATABASE_URL` (pooled) and `DIRECT_URL` (direct) on **Vercel Preview scope ONLY** (never Production!).
3. Apply migrations from clean DB:
   `DIRECT_URL=... DATABASE_URL=... npx prisma migrate deploy`
4. Keep `AHCS_LIVE_KYC_ENABLED="false"` and `AHCS_LIVE_SMS_OTP_ENABLED="false"` until S3, ClamAV, DLT SMS, and legal review are all verified in Preview!

---

## 5. Service Limitations & Open Blockers (Honest Status)
- **Hosted DB:** No `DATABASE_URL` / `DIRECT_URL` verified on Vercel yet (local CLI unlinked).
- **Private S3 Storage:** Real `@aws-sdk/client-s3@3.1197.0` adapter verified against loopback S3-protocol HTTP server; needs real private bucket (`ap-south-1`) + least-privilege IAM user created/approved by Abhishek.
- **Private ClamAV:** Native `zINSTREAM` TCP/TLS adapter verified against local `clamd` protocol test server (benign + EICAR + timeout); needs persistent private `clamav/clamav` container deployed in Abhishek's cloud VPC/account (Vercel serverless cannot run `clamd` inline; requires ~1.5–2 GB RAM).
- **India DLT SMS:** Adapter strictly enforces Fast2SMS `route: 'dlt'` + `sender_id` + `template_id` + `entity_id`, tested with fake HTTP transport only; TRAI DLT entity/header/template registration + account KYC/credit is required from Abhishek before any live SMS can send.
- **Legal/Retention Approval:** `AHCS_LEGAL_RETENTION_APPROVED` remains `false` pending review of data retention, consent wording, and DPDP Act compliance.
- **GitHub Actions CI blocker (`51973717013`):** Docker Hub removed `minio/minio` (`pull access denied for minio/minio`). Update line 94 of `.github/workflows/phase3-integration-ci.yml` to official Quay mirror `quay.io/minio/minio:RELEASE.2025-09-07T16-13-09Z` (or `cgr.dev/chainguard/minio:latest` / `chrislusf/seaweedfs`) via connector/owner.

### Draft GitHub Actions Snippet (for connector / Abhishek)
```yaml
services:
  postgres:
    image: postgres:16-alpine
    env: { POSTGRES_USER: ahcs_ci, POSTGRES_PASSWORD: ahcs_ci_local_password, POSTGRES_DB: ahcs_staging_ci }
    ports: ["5432:5432"]
  minio:
    image: quay.io/minio/minio:RELEASE.2025-09-07T16-13-09Z
    command: server /data
    env: { MINIO_ROOT_USER: ahcs_ci_minio, MINIO_ROOT_PASSWORD: ahcs_ci_minio_password }
    ports: ["9000:9000"]
  clamav:
    image: clamav/clamav:1.4
    ports: ["3310:3310"]
# Run: CI=true KYC_S3_ENDPOINT=http://127.0.0.1:9000 KYC_S3_BUCKET=ahcs-ci-private-kyc \
#      KYC_S3_ACCESS_KEY_ID=ahcs_ci_minio KYC_S3_SECRET_ACCESS_KEY=ahcs_ci_minio_password \
#      CLAMAV_HOST=127.0.0.1 CLAMAV_PORT=3310 node scripts/ci_phase3_integrations.mjs
```
