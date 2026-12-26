import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getCurrentUser } from '@/lib/auth/sessions';
import { db } from '@/lib/db/store';
import { isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { pgReplaceCard } from '@/lib/db/pg-workflow';
import { generateSecureAccessToken, generateCardActivationCode } from '@/lib/tokens';
import { isStagingMode } from '@/lib/staging';

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Authentication required to replace your health card.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { reason } = body;
    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    const userAgent = request.headers.get('user-agent') || null;

    if (isPersistentDbMode()) {
      const result = await pgReplaceCard({
        userId: auth.user.id,
        reason,
        ipAddress,
        userAgent,
      });

      return NextResponse.json({
        success: true,
        message: 'New replacement health card issued. Previous card and tokens have been revoked.',
        card: {
          id: result.card.id,
          cardNumber: result.card.cardNumber,
          version: result.card.version,
          status: result.card.status,
          expiresAt: result.card.expiresAt,
        },
        clientId: result.clientId,
        activationCode:
          isStagingMode() || process.env.NODE_ENV !== 'production'
            ? result.activationCode
            : undefined,
      });
    }

    // Explicit local synthetic demo mode only
    const account = db.findAccountByUserId(auth.user.id);
    if (!account) {
      return NextResponse.json({ success: false, error: 'Account not found' }, { status: 404 });
    }

    const clientId = db.findClientIdByAccountId(account.id);
    if (!clientId) {
      return NextResponse.json(
        { success: false, error: 'Cannot replace card: No active Client ID issued' },
        { status: 400 }
      );
    }

    const currentCard = db.findCardByAccountId(account.id);
    if (currentCard) {
      currentCard.status = 'REPLACED';
      db.updateCard(currentCard.id, currentCard);
      db.revokeQrTokensForCard(currentCard.id);

      db.logAudit({
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'CARD_REVOKED',
        targetResource: 'CARD',
        targetId: currentCard.id,
        ipAddress,
        userAgent,
        metadata: { reason: reason || 'REPLACEMENT_REQUESTED' },
      });
    }

    const { code, codeHash } = generateCardActivationCode();
    const newCardNumber = `CRD-${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newCard = db.createCard({
      clientIdFk: clientId.id,
      accountId: account.id,
      cardNumber: newCardNumber,
      version: (currentCard?.version || 1) + 1,
      status: 'PENDING_ACTIVATION',
      activationCodeHash: codeHash,
      activatedAt: null,
      activatedByUserId: null,
      expiresAt: new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000).toISOString(),
    });

    const tokenRaw = generateSecureAccessToken();
    const tokenHash = crypto.createHash('sha256').update(tokenRaw).digest('hex');

    db.createQrToken({
      cardId: newCard.id,
      tokenHash,
      tokenRaw,
      tokenType: 'EMERGENCY_QR',
      isRevoked: false,
      scanCount: 0,
      lastScannedAt: null,
      expiresAt: new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000).toISOString(),
    });

    db.logAudit({
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'CARD_GENERATED',
      targetResource: 'CARD',
      targetId: newCard.id,
      ipAddress,
      userAgent,
      metadata: {
        cardNumber: newCard.cardNumber,
        replacementFor: currentCard?.cardNumber,
        clientId: clientId.clientId,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'New replacement health card issued. Previous card and tokens have been revoked.',
      card: newCard,
      clientId: clientId.clientId,
      activationCode:
        isStagingMode() || process.env.NODE_ENV !== 'production' ? code : undefined,
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    console.error('[CARD_REPLACE_ERROR]', err?.message || 'Unexpected error');
    return NextResponse.json(
      { success: false, error: 'Unable to replace card right now.' },
      { status: 500 }
    );
  }
}
