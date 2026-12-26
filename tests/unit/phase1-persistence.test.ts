import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  isPersistentDbMode,
  assertPersistentDbConfig,
  isLocalSyntheticDemoAllowed,
  sanitizeAuditMetadata,
  PersistentDatabaseError,
} from '@/lib/db/mode';
import {
  decryptQrToken,
  encryptQrToken,
  hashOtpWithPepper,
  hashQrToken,
} from '@/lib/security/qr-crypto';
import { getStagingSigningSecret } from '@/lib/staging';
import {
  pgActivateCard,
  pgCreateOtpAttempt,
  pgGetCardForOwnerPdf,
  pgOfficerDecision,
  pgReplaceCard,
  pgRevokeCard,
  pgSubmitVerificationCase,
  pgVerifyAndConsumeOtpAttempt,
  pgVerifyPublicReference,
} from '@/lib/db/pg-workflow';

const ORIGINAL_ENV = { ...process.env };

function resetEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL_ENV);
}

afterEach(() => resetEnv());

/**
 * In-memory relational fake implementing ONLY the subset of Prisma operations
 * used by `lib/db/pg-workflow.ts`, including atomic `updateMany` optimistic locks
 * and `$transaction`, so we can thoroughly test workflow state machines and
 * concurrency races when no local PostgreSQL server is installed.
 */
function createFakePrisma() {
  const users: any[] = [];
  const profiles: any[] = [];
  const docs: any[] = [];
  const cases: any[] = [];
  const clientIds: any[] = [];
  const cards: any[] = [];
  const cardTokens: any[] = [];
  const otpAttempts: any[] = [];
  const auditLogs: any[] = [];
  const notifications: any[] = [];

  const matchesWhere = (row: any, where: any): boolean => {
    for (const [k, v] of Object.entries(where || {})) {
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        if ('in' in v && !(v as any).in.includes(row[k])) return false;
        if ('not' in v && row[k] === (v as any).not) return false;
      } else if (row[k] !== v) {
        return false;
      }
    }
    return true;
  };

  const client: any = {
    _state: { users, profiles, docs, cases, clientIds, cards, cardTokens, otpAttempts, auditLogs, notifications },
    $transaction: async (fn: any) => fn(client),
    otpAttempt: {
      findFirst: async ({ where }: any) => {
        const list = otpAttempts.filter((r) => matchesWhere(r, where));
        list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return list[0] || null;
      },
      create: async ({ data }: any) => {
        const row = { id: crypto.randomUUID(), consumedAt: null, createdAt: new Date(), ...data };
        otpAttempts.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const row = otpAttempts.find((r) => r.id === where.id);
        Object.assign(row, data);
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const r of otpAttempts) {
          if (matchesWhere(r, where)) {
            Object.assign(r, data);
            count++;
          }
        }
        return { count };
      },
    },
    user: {
      findUnique: async ({ where, include }: any) => {
        const u = users.find((r) => (where.id ? r.id === where.id : r.phone === where.phone));
        if (!u) return null;
        if (!include) return u;
        const p = profiles.find((x) => x.userId === u.id) || null;
        const cid = clientIds.find((x) => x.userId === u.id) || null;
        const userCards = cid
          ? cards
              .filter((c) => c.clientIdId === cid.id)
              .sort((a, b) => b.version - a.version)
              .map((c) => ({
                ...c,
                cardTokens: cardTokens.filter((t) => t.cardId === c.id && !t.isRevoked),
              }))
          : [];
        return {
          ...u,
          profile: p,
          clientIdRecord: cid ? { ...cid, cards: userCards } : null,
        };
      },
    },
    profile: {
      findUnique: async ({ where, include }: any) => {
        const p = profiles.find((r) => (where.userId ? r.userId === where.userId : r.id === where.id));
        if (!p) return null;
        if (!include) return p;
        return {
          ...p,
          verificationCase: cases.find((c) => c.profileId === p.id) || null,
        };
      },
    },
    identityDocument: {
      findFirst: async ({ where }: any) =>
        docs.find((d) => matchesWhere(d, where)) || null,
      create: async ({ data }: any) => {
        const row = { id: crypto.randomUUID(), uploadedAt: new Date(), ...data };
        docs.push(row);
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const d of docs) {
          if (matchesWhere(d, where)) {
            Object.assign(d, data);
            count++;
          }
        }
        return { count };
      },
    },
    verificationCase: {
      findUnique: async ({ where, include }: any) => {
        const c = cases.find((r) => (where.id ? r.id === where.id : r.profileId === where.profileId));
        if (!c) return null;
        if (!include) return c;
        return { ...c, profile: profiles.find((p) => p.id === c.profileId) };
      },
      upsert: async ({ where, create, update }: any) => {
        let c = cases.find((r) => r.profileId === where.profileId);
        if (c) {
          Object.assign(c, update);
          return c;
        }
        c = { id: crypto.randomUUID(), createdAt: new Date(), duplicateFlag: false, ...create };
        cases.push(c);
        return c;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const c of cases) {
          if (matchesWhere(c, where)) {
            Object.assign(c, data);
            count++;
          }
        }
        return { count };
      },
    },
    clientId: {
      findUnique: async ({ where, include }: any) => {
        const cid = clientIds.find((r) =>
          where.userId ? r.userId === where.userId : r.clientId === where.clientId
        );
        if (!cid) return null;
        if (!include) return cid;
        const cidCards = cards
          .filter((c) => c.clientIdId === cid.id)
          .sort((a, b) => b.version - a.version);
        return { ...cid, cards: cidCards };
      },
      create: async ({ data }: any) => {
        if (clientIds.some((r) => r.clientId === data.clientId || r.userId === data.userId)) {
          const err: any = new Error('Unique constraint');
          err.code = 'P2002';
          throw err;
        }
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        clientIds.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const row = clientIds.find((r) => r.id === where.id);
        Object.assign(row, data);
        return row;
      },
    },
    card: {
      findUnique: async ({ where }: any) => cards.find((c) => c.id === where.id) || null,
      findUniqueOrThrow: async ({ where }: any) => {
        const found: any = cards.find((r) => r.id === where.id);
        if (!found) throw new Error('Not found');
        return found;
      },
      findFirst: async ({ where }: any) => {
        const list = cards.filter((c) => matchesWhere(c, where));
        list.sort((a, b) => b.version - a.version);
        return list[0] || null;
      },
      create: async ({ data }: any) => {
        if (cards.some((c) => c.clientIdId === data.clientIdId && c.version === data.version)) {
          const err: any = new Error('Unique card version');
          err.code = 'P2002';
          throw err;
        }
        const row = {
          id: crypto.randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
          activatedAt: null,
          revokedAt: null,
          ...data,
        };
        cards.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const row = cards.find((c) => c.id === where.id);
        Object.assign(row, data);
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const c of cards) {
          if (matchesWhere(c, where)) {
            Object.assign(c, data);
            count++;
          }
        }
        return { count };
      },
    },
    cardToken: {
      findUnique: async ({ where, include }: any) => {
        const t = cardTokens.find((r) => r.tokenHash === where.tokenHash);
        if (!t) return null;
        if (!include) return t;
        const cid = clientIds.find((c) => c.id === t.clientIdId);
        const card = cards.find((c) => c.id === t.cardId) || null;
        const cidCards = cards
          .filter((c) => c.clientIdId === t.clientIdId)
          .sort((a, b) => b.version - a.version);
        return { ...t, card, clientIdRecord: { ...cid, cards: cidCards } };
      },
      create: async ({ data }: any) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        cardTokens.push(row);
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const t of cardTokens) {
          if (matchesWhere(t, where)) {
            Object.assign(t, data);
            count++;
          }
        }
        return { count };
      },
    },
    notification: {
      create: async ({ data }: any) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        notifications.push(row);
        return row;
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        const row = { id: crypto.randomUUID(), timestamp: new Date(), ...data };
        auditLogs.push(row);
        return row;
      },
    },
  };

  return client;
}

describe('Phase 1 Persistence Mode & Fail-Closed Guarantees', () => {
  it('enforces persistent mode when DATABASE_URL or AHCS_PERSISTENCE_MODE=postgres is set', () => {
    delete process.env.DATABASE_URL;
    process.env.AHCS_PERSISTENCE_MODE = 'postgres';
    expect(isPersistentDbMode()).toBe(true);
    expect(isLocalSyntheticDemoAllowed()).toBe(false);
    expect(() => assertPersistentDbConfig()).toThrow(PersistentDatabaseError);
  });

  it('strips sensitive keys from audit metadata', () => {
    const clean = sanitizeAuditMetadata({
      clientId: 'AHCS-IN-TEST',
      otp: '123456',
      rawToken: 'secret-tok',
      activationCode: '654321',
      password: 'pw',
      authorization: 'Bearer xyz',
      reason: 'LOST',
    });
    expect(clean).toEqual({ clientId: 'AHCS-IN-TEST', reason: 'LOST' });
  });
});

describe('Phase 1 QR Token Encryption & Hashing', () => {
  it('encrypts opaque QR tokens with AES-256-GCM without storing plaintext and rejects tampering', () => {
    const raw = 'opaque_qr_token_abc123def456';
    const encrypted = encryptQrToken(raw);
    expect(encrypted).not.toContain(raw);
    expect(decryptQrToken(encrypted)).toBe(raw);
    expect(decryptQrToken(encrypted.slice(0, -2) + 'xx')).toBeNull();
    expect(hashQrToken(raw)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashOtpWithPepper('+919000000101', '123456')).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe('Phase 1 Transactional Core Workflow (Mocked Prisma Unit Verification)', () => {
  it('runs OTP -> submit -> concurrent approval lock -> activate -> verify -> PDF -> replace -> revoke', async () => {
    const fake = createFakePrisma();
    fake._state.users.push(
      { id: 'usr_app', phone: '+919000000101', email: null, isActive: true, createdAt: new Date() },
      { id: 'usr_other', phone: '+919000000102', email: null, isActive: true, createdAt: new Date() },
      { id: 'usr_off', phone: '+919000000901', email: null, isActive: true, createdAt: new Date() }
    );
    fake._state.profiles.push({
      id: 'prf_app',
      userId: 'usr_app',
      fullName: 'Aarav Demo Applicant',
      dateOfBirth: new Date('1994-06-15'),
      gender: 'MALE',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
      emergencyContactName: 'Contact',
      emergencyContactPhone: '+919000000103',
    });

    // 1. OTP create + cooldown + wrong code + consume + replay block
    const otpCreate = await pgCreateOtpAttempt('+919000000101', '654321', '127.0.0.1', fake);
    expect(otpCreate.success).toBe(true);
    const otpCooldown = await pgCreateOtpAttempt('+919000000101', '111111', '127.0.0.1', fake);
    expect(otpCooldown.success).toBe(false);
    const otpWrong = await pgVerifyAndConsumeOtpAttempt('+919000000101', '000000', fake);
    expect(otpWrong.success).toBe(false);
    const otpOk = await pgVerifyAndConsumeOtpAttempt('+919000000101', '654321', fake);
    expect(otpOk.success).toBe(true);
    const otpReplay = await pgVerifyAndConsumeOtpAttempt('+919000000101', '654321', fake);
    expect(otpReplay.success).toBe(false);

    // 2. Submit verification case + duplicate submission block
    const sub = await pgSubmitVerificationCase(
      { userId: 'usr_app', docType: 'PAN', docNumber: 'ABCDE1234F' },
      fake
    );
    expect(sub.status).toBe('SUBMITTED');
    await expect(
      pgSubmitVerificationCase({ userId: 'usr_app', docType: 'PAN', docNumber: 'ABCDE1234F' }, fake)
    ).rejects.toMatchObject({ statusCode: 409 });

    // 3. Self-approval conflict of interest block
    await expect(
      pgOfficerDecision(
        { officerUserId: 'usr_app', verificationRequestId: sub.verificationRequestId, decision: 'APPROVE' },
        fake
      )
    ).rejects.toMatchObject({ statusCode: 403 });

    // 4. Concurrent duplicate approval race — EXACTLY ONE wins!
    const [r1, r2] = await Promise.allSettled([
      pgOfficerDecision(
        { officerUserId: 'usr_off', verificationRequestId: sub.verificationRequestId, decision: 'APPROVE' },
        fake
      ),
      pgOfficerDecision(
        { officerUserId: 'usr_off', verificationRequestId: sub.verificationRequestId, decision: 'APPROVE' },
        fake
      ),
    ]);
    const wins = [r1, r2].filter((r) => r.status === 'fulfilled') as PromiseFulfilledResult<any>[];
    const losses = [r1, r2].filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(wins).toHaveLength(1);
    expect(losses).toHaveLength(1);
    expect(losses[0].reason.statusCode).toBe(409);

    const approval = wins[0].value;
    expect(fake._state.clientIds).toHaveLength(1);
    expect(fake._state.cards).toHaveLength(1);
    // DB must NEVER store plaintext raw QR token
    expect(fake._state.cardTokens[0].publicTokenEncrypted).not.toContain(approval.qrToken.token);

    // 5. Pre-activation verify + PDF blocked
    const preVer = await pgVerifyPublicReference(approval.qrToken.token, fake);
    expect(preVer).toMatchObject({ found: true, valid: false, status: 'INACTIVE' });
    await expect(
      pgGetCardForOwnerPdf({ userId: 'usr_app' }, fake)
    ).rejects.toMatchObject({ statusCode: 403 });

    // 6. Activate card (wrong code fails, right code activates)
    await expect(
      pgActivateCard({ userId: 'usr_app', activationCode: '000000' }, fake)
    ).rejects.toMatchObject({ statusCode: 400 });
    const act = await pgActivateCard({ userId: 'usr_app', activationCode: approval.activationCode }, fake);
    expect(act.card.status).toBe('ACTIVE');

    // 7. Public status-only verify returns ACTIVE with ZERO personal info
    const activeVer = await pgVerifyPublicReference(approval.qrToken.token, fake);
    expect(activeVer).toMatchObject({ found: true, valid: true, status: 'ACTIVE' });
    expect((activeVer as any).memberName).toBeUndefined();

    // 8. Owner PDF succeeds and cross-account PDF is denied
    const pdfData = await pgGetCardForOwnerPdf({ userId: 'usr_app' }, fake);
    expect(pdfData.rawQrToken).toBe(approval.qrToken.token);
    await expect(
      pgGetCardForOwnerPdf({ userId: 'usr_other' }, fake)
    ).rejects.toMatchObject({ statusCode: 403 });

    // 9. Replace revokes v1 token and issues v2
    const replaced = await pgReplaceCard({ userId: 'usr_app', reason: 'DAMAGED' }, fake);
    expect(replaced.card.version).toBe(2);
    const oldVer = await pgVerifyPublicReference(approval.qrToken.token, fake);
    expect(oldVer).toMatchObject({ found: true, valid: false, status: 'REVOKED' });

    // 10. Cross-account revoke denied, owner revoke succeeds
    await expect(
      pgRevokeCard({ actorUserId: 'usr_other', isStaff: false, cardId: replaced.card.id }, fake)
    ).rejects.toMatchObject({ statusCode: 403 });
    const revoked = await pgRevokeCard({ actorUserId: 'usr_app', isStaff: false, cardId: replaced.card.id }, fake);
    expect(revoked.card.status).toBe('REVOKED');
    await expect(
      pgGetCardForOwnerPdf({ userId: 'usr_app' }, fake)
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('Non-Destructive Migration Chain & Order Check', () => {
  it('places baseline migration strictly before Phase 1 additive migration and contains zero destructive SQL', () => {
    const migrationsDir = path.join(process.cwd(), 'prisma', 'migrations');
    const dirs = fs
      .readdirSync(migrationsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    const baseIdx = dirs.indexOf('20261225000000_baseline_schema');
    const phase1Idx = dirs.indexOf('20261226000000_phase1_card_workflow');
    expect(baseIdx).toBe(0);
    expect(phase1Idx).toBe(1);

    const baselinePath = path.join(migrationsDir, '20261225000000_baseline_schema', 'migration.sql');
    const phase1Path = path.join(migrationsDir, '20261226000000_phase1_card_workflow', 'migration.sql');
    const baselineRaw = fs.readFileSync(baselinePath, 'utf-8');
    const phase1Raw = fs.readFileSync(phase1Path, 'utf-8');

    for (const table of [
      'User',
      'Session',
      'OtpAttempt',
      'UserRole',
      'Organization',
      'Profile',
      'IdentityDocument',
      'VerificationCase',
      'ClientId',
      'CardToken',
      'AuditLog',
    ]) {
      expect(baselineRaw).toContain(`CREATE TABLE "${table}"`);
    }

    for (const raw of [baselineRaw, phase1Raw]) {
      const sqlWithoutComments = raw
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .toUpperCase();
      expect(sqlWithoutComments).not.toContain('DROP TABLE');
      expect(sqlWithoutComments).not.toContain('TRUNCATE');
      expect(sqlWithoutComments).not.toContain('DELETE FROM');
    }
  });
});

describe('Fail-Closed Crypto Secrets & Production Demo Guard', () => {
  it('refuses local synthetic JSON store unconditionally in deployed Vercel production', () => {
    delete process.env.DATABASE_URL;
    delete process.env.AHCS_PERSISTENCE_MODE;
    process.env.VERCEL_ENV = 'production';
    process.env.AHCS_ALLOW_LOCAL_DEMO_IN_PROD = 'true';
    expect(isLocalSyntheticDemoAllowed()).toBe(false);
  });

  it('throws CRYPTO_SECRET_MISSING in persistent mode when no strong secret is configured', () => {
    process.env.AHCS_PERSISTENCE_MODE = 'postgres';
    delete process.env.PEPPER_SECRET;
    delete process.env.SESSION_SECRET;
    delete process.env.STAGING_EPHEMERAL_SECRET;

    expect(() => encryptQrToken('opaque_test_token')).toThrow(PersistentDatabaseError);
    expect(() => hashOtpWithPepper('+919000000101', '123456')).toThrow(PersistentDatabaseError);
    expect(() => getStagingSigningSecret()).toThrow();

    // Weak placeholder secret MUST also be rejected
    process.env.PEPPER_SECRET = 'replace-with-a-secure-random-32-character-pepper-secret-in-production';
    expect(() => encryptQrToken('opaque_test_token')).toThrow(PersistentDatabaseError);

    // Strong secret succeeds
    process.env.PEPPER_SECRET = 's3cur3_unit_t3st_p3pp3r_k3y_2026_random_entropy';
    const enc = encryptQrToken('opaque_test_token');
    expect(decryptQrToken(enc)).toBe('opaque_test_token');
  });

  it('allows strong STAGING_EPHEMERAL_SECRET in non-production staging persistent mode', () => {
    delete process.env.PEPPER_SECRET;
    delete process.env.SESSION_SECRET;
    delete process.env.VERCEL_ENV;
    process.env.AHCS_PERSISTENCE_MODE = 'postgres';
    process.env.AHCS_STAGING_MODE = 'true';
    process.env.STAGING_EPHEMERAL_SECRET = 'stg_unit_t3st_ephemeral_secret_2026_987654';

    expect(getStagingSigningSecret()).toBe('stg_unit_t3st_ephemeral_secret_2026_987654');
    const enc = encryptQrToken('stg_opaque_token');
    expect(decryptQrToken(enc)).toBe('stg_opaque_token');

    // MUST NOT use STAGING_EPHEMERAL_SECRET when VERCEL_ENV=production
    process.env.VERCEL_ENV = 'production';
    expect(() => encryptQrToken('stg_opaque_token')).toThrow(PersistentDatabaseError);
  });

  it('never logs raw OTP codes or secrets in auth/crypto/workflow modules', () => {
    for (const rel of [
      'lib/auth/otp.ts',
      'lib/db/pg-workflow.ts',
      'lib/security/qr-crypto.ts',
      'app/api/v1/auth/otp/send/route.ts',
    ]) {
      const content = fs.readFileSync(path.join(process.cwd(), rel), 'utf-8');
      const consoleLines = content
        .split(/\r?\n/)
        .filter((line) => line.includes('console.'));
      for (const line of consoleLines) {
        expect(line).not.toMatch(/rawCode|\bCODE=|\bOTP for\b|devCode/i);
      }
    }
  });
});
