import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db/store';
import { checkRateLimit, RATE_LIMIT_RULES } from '@/lib/security/rate-limiter';
import { normalizeVerificationInput } from '@/lib/verification/helpers';
import { isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { pgVerifyPublicReference } from '@/lib/db/pg-workflow';
import { isStagingMode } from '@/lib/staging';

export const dynamic = 'force-dynamic';

const VerifyPayloadSchema = z.object({
  query: z.string().optional(),
  clientId: z.string().optional(),
  token: z.string().optional(),
});

const PUBLIC_DISCLAIMER =
  'Verification reflects private AHCS platform status only. No personal or medical details are shown publicly. Not a government ID or insurance card.';

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const rl = await checkRateLimit(`verify:${ip}`, RATE_LIMIT_RULES.CARD_VERIFY_SCAN);
    if (!rl.success) {
      return NextResponse.json(
        {
          valid: false,
          status: 'RATE_LIMITED',
          message: 'Too many verification attempts. Please wait a minute and try again.',
        },
        { status: 429 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { valid: false, status: 'INVALID_FORMAT', message: 'Malformed request body.' },
        { status: 400 }
      );
    }

    const parsed = VerifyPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { valid: false, status: 'INVALID_FORMAT', message: 'Invalid verification request.' },
        { status: 400 }
      );
    }

    const candidate = parsed.data.query || parsed.data.clientId || parsed.data.token || '';
    const check = normalizeVerificationInput(candidate);
    if (!check.valid) {
      return NextResponse.json(
        { valid: false, status: 'INVALID_FORMAT', message: check.reason },
        { status: 400 }
      );
    }

    const normalized = check.value;
    const upper = normalized.toUpperCase();

    // 1. STRICT PERSISTENT POSTGRESQL MODE — typed Prisma, hashed opaque token, zero JSON fallback
    if (isPersistentDbMode()) {
      try {
        const result = await pgVerifyPublicReference(normalized);
        if (!result.found) {
          return NextResponse.json(
            {
              valid: false,
              status: 'NOT_FOUND',
              message: 'No active or registered AHCS credential matches the provided reference.',
            },
            { status: 404 }
          );
        }

        return NextResponse.json({
          valid: result.valid,
          status: result.status,
          cardType: 'PRIVATE_HEALTH_CARD',
          issuedAt: result.issuedAt,
          expiresAt: result.expiresAt,
          disclaimer: PUBLIC_DISCLAIMER,
        });
      } catch (err) {
        if (err instanceof PersistentDatabaseError) {
          return NextResponse.json(
            { valid: false, status: 'TEMPORARILY_UNAVAILABLE', message: err.message },
            { status: err.statusCode }
          );
        }
        console.error('[VERIFY_DB_UNAVAILABLE]', err instanceof Error ? err.message : 'DB error');
        return NextResponse.json(
          {
            valid: false,
            status: 'TEMPORARILY_UNAVAILABLE',
            message: 'Verification service is temporarily unavailable. Please try again later.',
          },
          { status: 503 }
        );
      }
    }

    // 2. Explicit local synthetic demo mode ONLY (never reached when DATABASE_URL is configured)
    if (process.env.NODE_ENV !== 'production' || isStagingMode()) {
      const qr = db.findQrTokenByRawIncludingRevoked(normalized);
      let localCard = qr ? db.findCardById(qr.cardId) : undefined;
      if (!localCard) {
        const cid = db.findClientIdByValue(upper);
        if (cid) localCard = db.findCardByAccountId(cid.accountId);
      }
      if (localCard) {
        const computedStatus =
          qr?.isRevoked || localCard.status === 'REVOKED' || localCard.status === 'REPLACED'
            ? 'REVOKED'
            : localCard.status === 'ACTIVE'
              ? 'ACTIVE'
              : localCard.status === 'SUSPENDED'
                ? 'SUSPENDED'
                : 'INACTIVE';

        return NextResponse.json({
          valid: computedStatus === 'ACTIVE',
          status: computedStatus,
          cardType: 'PRIVATE_HEALTH_CARD',
          issuedAt: localCard.createdAt || null,
          expiresAt: null,
          disclaimer: PUBLIC_DISCLAIMER,
        });
      }
    }

    return NextResponse.json(
      {
        valid: false,
        status: 'NOT_FOUND',
        message: 'No active or registered AHCS credential matches the provided reference.',
      },
      { status: 404 }
    );
  } catch (error) {
    console.error('[VERIFY_UNEXPECTED]', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json(
      {
        valid: false,
        status: 'TEMPORARILY_UNAVAILABLE',
        message: 'Unable to verify this reference right now. Please try again later.',
      },
      { status: 503 }
    );
  }
}
