import crypto from 'crypto';
import { cookies } from 'next/headers';
import { db } from '../db/store';
import { prisma } from '../db/prisma';
import {
  isPersistentDbMode,
  mapRoleFromDb,
  PersistentDatabaseError,
} from '../db/mode';
import { pgCreateSession } from '../db/pg-workflow';
import { isStagingMode, createStagingSignedToken, verifyStagingSignedToken } from '../staging';
import { UserRecord, UserSessionRecord, Role, AccountRecord, ProfileRecord, ClientIdRecord, CardRecord } from '../db/types';

export const SESSION_COOKIE_NAME = 'ahcs_session';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSessionForUser(userId: string, userAgent?: string, ipAddress?: string): {
  rawToken: string;
  expiresAt: string;
} {
  if (isPersistentDbMode()) {
    throw new PersistentDatabaseError(
      'Synchronous session creation is forbidden in persistent PostgreSQL mode. Use createSessionForUserAsync.',
      500,
      'SYNC_SESSION_FORBIDDEN'
    );
  }
  const rawToken = isStagingMode()
    ? createStagingSignedToken(userId, SESSION_TTL_MS)
    : crypto.randomBytes(32).toString('hex');
  const sessionTokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

  db.createSession({
    userId,
    sessionTokenHash,
    ipAddress: ipAddress || null,
    userAgent: userAgent || null,
    expiresAt,
    revokedAt: null,
  });

  return { rawToken, expiresAt };
}

export async function createSessionForUserAsync(
  userId: string,
  userAgent?: string,
  ipAddress?: string
): Promise<{ rawToken: string; expiresAt: string }> {
  if (!isPersistentDbMode()) {
    return createSessionForUser(userId, userAgent, ipAddress);
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const sessionTokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await pgCreateSession({
    userId,
    sessionTokenHash,
    expiresAt,
    ipAddress: ipAddress || null,
    userAgent: userAgent || null,
  });

  return { rawToken, expiresAt: expiresAt.toISOString() };
}

export interface AuthenticatedContext {
  user: UserRecord;
  session?: UserSessionRecord;
  account?: AccountRecord;
  profile?: ProfileRecord;
  clientId?: ClientIdRecord;
  card?: CardRecord;
}

export async function getCurrentUser(): Promise<AuthenticatedContext | null> {
  const cookieStore = cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!rawToken) return null;

  const sessionTokenHash = hashSessionToken(rawToken);

  // STRICT PERSISTENT POSTGRESQL MODE: Zero fallback to JSON or signed tokens
  if (isPersistentDbMode()) {
    if (!process.env.DATABASE_URL?.trim()) {
      throw new PersistentDatabaseError('Persistent database mode requires DATABASE_URL.', 503, 'DB_NOT_CONFIGURED');
    }

    const dbSession = await prisma.session.findUnique({
      where: { sessionTokenHash },
      include: {
        user: {
          include: {
            userRoles: true,
            profile: true,
            clientIdRecord: {
              include: {
                cards: {
                  where: { status: { not: 'REPLACED' } },
                  orderBy: { version: 'desc' },
                  take: 1,
                },
              },
            },
          },
        },
      },
    });

    if (!dbSession || dbSession.revokedAt || new Date(dbSession.expiresAt) <= new Date()) {
      return null;
    }

    const u = dbSession.user;
    if (!u || !u.isActive) return null;

    const mappedRole = mapRoleFromDb(u.userRoles) as Role;
    const p = u.profile;
    const cid = u.clientIdRecord;
    const activeCard = cid?.cards?.[0];

    return {
      user: {
        id: u.id,
        mobileNumber: u.phone,
        mobileVerifiedAt: u.phoneVerifiedAt ? u.phoneVerifiedAt.toISOString() : null,
        email: u.email,
        emailVerifiedAt: u.emailVerifiedAt ? u.emailVerifiedAt.toISOString() : null,
        role: mappedRole,
        status: u.isActive ? 'ACTIVE' : 'SUSPENDED',
        authProvider: u.email ? 'HYBRID' : 'MOBILE_OTP',
        googleSub: null,
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      },
      session: {
        id: dbSession.id,
        userId: dbSession.userId,
        sessionTokenHash: dbSession.sessionTokenHash,
        ipAddress: dbSession.ipAddress,
        userAgent: dbSession.userAgent,
        expiresAt: dbSession.expiresAt.toISOString(),
        createdAt: dbSession.createdAt.toISOString(),
        revokedAt: null,
      },
      account: {
        id: u.id,
        userId: u.id,
        accountNumber: cid?.clientId || `APP-${u.id.slice(0, 8).toUpperCase()}`,
        state: cid && activeCard?.status === 'ACTIVE' ? 'CLIENT_ID_ACTIVE' : cid ? 'APPROVED_FOR_ID_GENERATION' : p ? 'PROFILE_COMPLETED' : 'REGISTERED',
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      },
      profile: p
        ? {
            id: p.id,
            accountId: u.id,
            fullName: p.fullName,
            dateOfBirth: p.dateOfBirth.toISOString().split('T')[0],
            gender: p.gender as any,
            bloodGroup: p.bloodGroup as any,
            bloodGroupSource: (p.bloodGroupVerified ? 'DOCUMENT_VERIFIED' : 'SELF_REPORTED') as any,
            addressLine1: p.addressLine1 || '',
            addressLine2: '',
            district: p.city,
            stateProvince: p.state,
            pinCode: p.pincode,
            countryCode: 'IN',
            emergencyContactName: p.emergencyContactName || '',
            emergencyContactPhone: p.emergencyContactPhone || '',
            emergencyContactRelation: p.emergencyContactRelation || '',
            createdAt: p.createdAt.toISOString(),
            updatedAt: p.updatedAt.toISOString(),
          }
        : undefined,
      clientId: cid
        ? {
            id: cid.id,
            accountId: u.id,
            clientId: cid.clientId,
            checksum: cid.clientId.slice(-1),
            issuedAt: (cid.issuedAt || cid.createdAt).toISOString(),
            isActive: cid.status === 'ACTIVE' || cid.status === 'VERIFIED',
          }
        : undefined,
      card: activeCard
        ? {
            id: activeCard.id,
            clientIdFk: activeCard.clientIdId,
            accountId: u.id,
            cardNumber: activeCard.cardNumber,
            version: activeCard.version,
            status: activeCard.status as any,
            activationCodeHash: activeCard.activationCodeHash,
            activatedAt: activeCard.activatedAt ? activeCard.activatedAt.toISOString() : null,
            activatedByUserId: activeCard.activatedByUserId,
            expiresAt: activeCard.expiresAt.toISOString(),
            createdAt: activeCard.createdAt.toISOString(),
            updatedAt: activeCard.updatedAt.toISOString(),
          }
        : undefined,
    };
  }

  // LOCAL SYNTHETIC DEMO / PREVIEW ONLY (never reached when DATABASE_URL is configured)
  const session = db.findSessionByHash(sessionTokenHash);

  if (!session && isStagingMode()) {
    const stagingUserId = verifyStagingSignedToken(rawToken);
    if (stagingUserId) {
      const stagingUser = db.findUserById(stagingUserId);
      if (stagingUser && stagingUser.status === 'ACTIVE') {
        const account = db.findAccountByUserId(stagingUser.id);
        const profile = account ? db.findProfileByAccountId(account.id) : undefined;
        const clientId = account ? db.findClientIdByAccountId(account.id) : undefined;
        const card = account ? db.findCardByAccountId(account.id) : undefined;
        return {
          user: stagingUser,
          session: {
            id: `stg-sess-${stagingUser.id}`,
            userId: stagingUser.id,
            sessionTokenHash,
            ipAddress: null,
            userAgent: 'Staging Preview Session',
            expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
            createdAt: new Date().toISOString(),
            revokedAt: null,
          },
          account,
          profile,
          clientId,
          card,
        };
      }
    }
  }

  if (!session) return null;

  const user = db.findUserById(session.userId);
  if (!user || user.status === 'SUSPENDED' || user.status === 'LOCKED') {
    return null;
  }

  const account = db.findAccountByUserId(user.id);
  const profile = account ? db.findProfileByAccountId(account.id) : undefined;
  const clientId = account ? db.findClientIdByAccountId(account.id) : undefined;
  const card = account ? db.findCardByAccountId(account.id) : undefined;

  return {
    user,
    session,
    account,
    profile,
    clientId,
    card,
  };
}

export async function requireAuth(): Promise<AuthenticatedContext> {
  const context = await getCurrentUser();
  if (!context) {
    throw new Error('UNAUTHORIZED: Valid authenticated session required');
  }
  return context;
}

export async function requireRole(allowedRoles: Role[]): Promise<AuthenticatedContext> {
  const context = await requireAuth();
  if (!allowedRoles.includes(context.user.role)) {
    throw new Error(`FORBIDDEN: Requires one of roles [${allowedRoles.join(', ')}], current role is ${context.user.role}`);
  }
  return context;
}
