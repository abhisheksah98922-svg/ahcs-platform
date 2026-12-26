import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { db } from '@/lib/db/store';
import { isOfficerRole, isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { pgRevokeCard } from '@/lib/db/pg-workflow';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Authentication required to revoke a health card.' },
        { status: 401 }
      );
    }

    let body: any = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const reason = typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim() : 'USER_REQUESTED';
    const isStaff = isOfficerRole(auth.user.role);
    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    const userAgent = request.headers.get('user-agent') || null;

    if (isPersistentDbMode()) {
      const result = await pgRevokeCard({
        actorUserId: auth.user.id,
        isStaff,
        cardId: body.cardId,
        reason,
        ipAddress,
        userAgent,
      });

      return NextResponse.json({
        success: true,
        alreadyRevoked: result.alreadyRevoked,
        message: result.alreadyRevoked
          ? 'Card is already revoked.'
          : 'Health card and associated QR verification tokens have been permanently revoked.',
        card: {
          id: result.card.id,
          cardNumber: result.card.cardNumber,
          status: result.card.status,
        },
      });
    }

    // Explicit local synthetic demo mode only
    let targetCard = body.cardId ? db.findCardById(body.cardId) : undefined;
    if (!targetCard && !body.cardId) {
      const ownAccount = db.findAccountByUserId(auth.user.id);
      targetCard = ownAccount ? db.findCardByAccountId(ownAccount.id) : undefined;
    }

    if (!targetCard) {
      return NextResponse.json({ success: false, error: 'Target health card not found.' }, { status: 404 });
    }

    const targetAccount = db.findAccountById(targetCard.accountId);
    const isOwner = Boolean(targetAccount && targetAccount.userId === auth.user.id);

    if (!isOwner && !isStaff) {
      return NextResponse.json(
        { success: false, error: 'FORBIDDEN: You are not authorized to revoke this card.' },
        { status: 403 }
      );
    }

    if (targetCard.status === 'REVOKED') {
      return NextResponse.json({
        success: true,
        alreadyRevoked: true,
        message: 'Card is already revoked.',
        card: { id: targetCard.id, cardNumber: targetCard.cardNumber, status: targetCard.status },
      });
    }

    targetCard.status = 'REVOKED';
    targetCard.updatedAt = new Date().toISOString();
    db.updateCard(targetCard.id, targetCard);
    db.revokeQrTokensForCard(targetCard.id);

    db.logAudit({
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'CARD_REVOKED',
      targetResource: 'CARD',
      targetId: targetCard.id,
      ipAddress,
      userAgent,
      metadata: { reason, cardNumber: targetCard.cardNumber, revokedByOwner: isOwner },
    });

    return NextResponse.json({
      success: true,
      message: 'Health card and associated QR verification tokens have been permanently revoked.',
      card: { id: targetCard.id, cardNumber: targetCard.cardNumber, status: 'REVOKED' },
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    console.error('[CARD_REVOKE_ERROR]', err?.message || 'Revoke error');
    return NextResponse.json(
      { success: false, error: 'Unable to revoke card right now.' },
      { status: 500 }
    );
  }
}
