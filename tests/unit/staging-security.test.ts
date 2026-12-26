import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  isStagingMode,
  isStagingTestOtpAllowed,
  deriveStagingTestOtp,
  createStagingSignedToken,
  verifyStagingSignedToken,
} from '@/lib/staging';
import { generateAhcsClientId, validateAhcsClientId } from '@/lib/client-id';

const ORIGINAL_ENV = { ...process.env };

function resetEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, ORIGINAL_ENV);
}

afterEach(() => {
  resetEnv();
});

describe('Staging Test OTP Allowlist & Production Kill-Switch', () => {
  it('allows test OTP ONLY for allowlisted synthetic accounts in staging', () => {
    delete process.env.VERCEL_ENV;
    process.env.AHCS_STAGING_MODE = 'true';

    expect(isStagingMode()).toBe(true);
    expect(isStagingTestOtpAllowed('+919000000101')).toBe(true);
    expect(isStagingTestOtpAllowed('applicant.staging@ahcs.invalid')).toBe(true);
    expect(isStagingTestOtpAllowed('+919000000901')).toBe(true);
    expect(isStagingTestOtpAllowed('officer.staging@ahcs.invalid')).toBe(true);

    // Non-allowlisted real numbers/emails MUST be rejected even in preview/staging
    expect(isStagingTestOtpAllowed('+919876543210')).toBe(false);
    expect(isStagingTestOtpAllowed('real.person@gmail.com')).toBe(false);
    expect(() => deriveStagingTestOtp('+919876543210')).toThrow();
  });

  it('supports optional STAGING_TEST_OTP_ALLOWLIST env extension', () => {
    delete process.env.VERCEL_ENV;
    process.env.AHCS_STAGING_MODE = 'true';
    process.env.STAGING_TEST_OTP_ALLOWLIST = 'qa.tester@ahcs.invalid, +919000000555';

    expect(isStagingTestOtpAllowed('qa.tester@ahcs.invalid')).toBe(true);
    expect(isStagingTestOtpAllowed('+919000000555')).toBe(true);
    expect(isStagingTestOtpAllowed('other@ahcs.invalid')).toBe(false);
  });

  it('strictly disables staging mode, test OTP, and signed tokens on production', () => {
    process.env.VERCEL_ENV = 'production';
    process.env.AHCS_STAGING_MODE = 'true';

    expect(isStagingMode()).toBe(false);
    expect(isStagingTestOtpAllowed('+919000000101')).toBe(false);
    expect(() => deriveStagingTestOtp('+919000000101')).toThrow();
    expect(() => createStagingSignedToken('usr_test', 60000)).toThrow();
  });

  it('produces deterministic 6-digit HMAC OTP for allowlisted account within window', () => {
    delete process.env.VERCEL_ENV;
    process.env.AHCS_STAGING_MODE = 'true';

    const otp1 = deriveStagingTestOtp('+919000000101');
    const otp2 = deriveStagingTestOtp('+919000000101');
    expect(otp1).toMatch(/^\d{6}$/);
    expect(otp1).toBe(otp2);
  });

  it('signs and verifies staging session tokens and rejects tampering', () => {
    delete process.env.VERCEL_ENV;
    process.env.AHCS_STAGING_MODE = 'true';

    const token = createStagingSignedToken('usr_stg_1', 60_000);
    expect(verifyStagingSignedToken(token)).toBe('usr_stg_1');
    expect(verifyStagingSignedToken(token + 'x')).toBeNull();
    expect(verifyStagingSignedToken('not-a-staging-token')).toBeNull();

    const expired = createStagingSignedToken('usr_stg_1', -1000);
    expect(verifyStagingSignedToken(expired)).toBeNull();
  });
});

describe('AHCS Client ID Format & Checksum Integrity', () => {
  it('generates unique valid Crockford Base32 Client IDs and rejects tampered characters', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const { clientId } = generateAhcsClientId('IN');
      expect(clientId).toMatch(/^AHCS-IN-[0-9A-HJKMNP-TV-Z]{8}$/);
      expect(validateAhcsClientId(clientId).isValid).toBe(true);
      ids.add(clientId);
    }
    expect(ids.size).toBe(20);

    const sample = Array.from(ids)[0];
    const lastChar = sample.slice(-1);
    const flipped = sample.slice(0, -1) + (lastChar === '0' ? '1' : '0');
    expect(validateAhcsClientId(flipped).isValid).toBe(false);
  });
});

describe('Required Staging Artifacts & Error Pages', () => {
  it('includes branded 404, error boundary, PostgreSQL seed script, and setup guide', () => {
    expect(fs.existsSync(path.join(process.cwd(), 'app', 'not-found.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), 'app', 'error.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), 'scripts', 'seed_postgres_staging.mjs'))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), 'docs', 'STAGING_POSTGRES_SETUP.md'))).toBe(true);
  });
});
