/**
 * Explicit AHCS Persistence Mode Switch
 *
 * Rules:
 * 1. If `DATABASE_URL` is configured OR `AHCS_PERSISTENCE_MODE === 'postgres'`,
 *    persistent PostgreSQL mode is ACTIVE. NO silent fallback to JSON/memory
 *    is permitted anywhere in core workflows.
 * 2. If `AHCS_PERSISTENCE_MODE === 'postgres'` without `DATABASE_URL`,
 *    fail closed with `PersistentDatabaseError` (HTTP 503).
 * 3. Local synthetic JSON demo store (`lib/db/store.ts`) is ONLY permitted
 *    when persistent mode is NOT active AND explicit local demo/test/preview
 *    mode is enabled.
 */

export class PersistentDatabaseError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 503, code = 'DB_UNAVAILABLE') {
    super(message);
    this.name = 'PersistentDatabaseError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function isPersistentDbRequested(): boolean {
  return (
    Boolean(process.env.DATABASE_URL?.trim()) ||
    process.env.AHCS_PERSISTENCE_MODE?.trim().toLowerCase() === 'postgres'
  );
}

export function isPersistentDbMode(): boolean {
  return isPersistentDbRequested();
}

export function assertPersistentDbConfig(): void {
  if (!process.env.DATABASE_URL?.trim()) {
    throw new PersistentDatabaseError(
      'Persistent database mode is required but DATABASE_URL is not configured.',
      503,
      'DB_NOT_CONFIGURED'
    );
  }
}

export function isLocalSyntheticDemoAllowed(): boolean {
  if (isPersistentDbMode()) {
    return false;
  }
  // Never allow local synthetic JSON store on deployed Vercel production
  if (process.env.VERCEL_ENV === 'production') {
    return false;
  }
  // Require explicit preview/staging, test, development, or AHCS_LOCAL_DEMO_MODE opt-in
  return (
    process.env.VERCEL_ENV === 'preview' ||
    process.env.AHCS_STAGING_MODE === 'true' ||
    process.env.AHCS_LOCAL_DEMO_MODE === 'true' ||
    process.env.NODE_ENV === 'test' ||
    process.env.NODE_ENV === 'development'
  );
}

export function sanitizeAuditMetadata(
  input?: Record<string, unknown> | null
): Record<string, unknown> | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const BLOCKED_KEYS = new Set([
    'otp',
    'code',
    'devcode',
    'password',
    'secret',
    'token',
    'rawtoken',
    'tokenraw',
    'activationcode',
    'sessiontoken',
    'authorization',
    'cookie',
  ]);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (BLOCKED_KEYS.has(key.toLowerCase())) continue;
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

export function mapRoleFromDb(roles: Array<{ role: string; revokedAt?: Date | null }> | undefined): string {
  const active = roles?.find((r) => !r.revokedAt)?.role;
  if (!active || active === 'CITIZEN') return 'PATIENT';
  if (active === 'PLATFORM_ADMIN') return 'SUPER_ADMIN';
  return active;
}

export function isOfficerRole(role: string | undefined): boolean {
  return role === 'VERIFICATION_OFFICER' || role === 'SUPER_ADMIN' || role === 'ADMIN';
}
