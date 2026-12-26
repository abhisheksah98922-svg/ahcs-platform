import crypto from 'crypto';
import { cookies } from 'next/headers';
import { db } from '../db/store';
import { prisma as basePrisma } from '../db/prisma';
import { isStagingMode, createStagingSignedToken, verifyStagingSignedToken } from '../staging';
const prisma = basePrisma as any;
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
  // In isolated staging preview without PostgreSQL, issue a signed staging token
  // so every stateless serverless preview function recognizes the synthetic test session.
  const rawToken =
    isStagingMode() && !process.env.DATABASE_URL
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
  let session = db.findSessionByHash(sessionTokenHash);

  // Isolated staging preview fallback for stateless serverless lambdas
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

  // Serverless Cold-Start Fallback: Direct PostgreSQL lookup using real Prisma schema fields
  if (!session && process.env.DATABASE_URL && prisma.session?.findUnique) {
    try {
      const dbSession = await prisma.session.findUnique({
        where: { sessionTokenHash },
        include: {
          user: {
            include: {
              userRoles: true,
              profile: true,
              clientIdRecord: {
                include: { cardTokens: true },
              },
            },
          },
        },
      });

      if (dbSession && !dbSession.revokedAt && new Date(dbSession.expiresAt) > new Date()) {
        const u = dbSession.user;
        if (!u || !u.isActive) return null;

        const activeRole = u.userRoles?.find((r: any) => !r.revokedAt)?.role || 'CITIZEN';
        const mappedRole: Role =
          activeRole === 'PLATFORM_ADMIN'
            ? 'SUPER_ADMIN'
            : activeRole === 'CITIZEN'
              ? 'PATIENT'
              : (activeRole as Role);

        const p = u.profile;
        const cid = u.clientIdRecord;

        return {
          user: {
            id: u.id,
            mobileNumber: u.phone,
            mobileVerifiedAt: u.phoneVerifiedAt ? u.phoneVerifiedAt.toISOString() : null,
            email: null,
            emailVerifiedAt: null,
            role: mappedRole,
            status: u.isActive ? 'ACTIVE' : 'SUSPENDED',
            authProvider: 'MOBILE_OTP',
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
                emergencyContactRelation: '',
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
        };
      }
    } catch (e: any) {
      console.warn('[SESSION_PG_LOOKUP_NOTICE]', e.message);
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
