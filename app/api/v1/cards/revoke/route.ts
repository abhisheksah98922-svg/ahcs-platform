import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { db } from '@/lib/db/store';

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
    const isStaff = auth.user.role === 'VERIFICATION_OFFICER' || auth.user.role === 'SUPER_ADMIN' || auth.user.role === 'ADMIN';

    let targetCard = body.cardId ? db.findCardById(body.cardId) : undefined;
    if (!targetCard && !body.cardId) {
      const ownAccount = db.findAccountByUserId(auth.user.id);
      targetCard = ownAccount ? db.findCardByAccountId(ownAccount.id) : undefined;
    }

    if (!targetCard) {
      return NextResponse.json(
        { success: false, error: 'Target health card not found.' },
        { status: 404 }
      );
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
      ipAddress: request.headers.get('x-forwarded-for'),
      userAgent: request.headers.get('user-agent'),
      metadata: { reason, cardNumber: targetCard.cardNumber, revokedByOwner: isOwner },
    });

    return NextResponse.json({
      success: true,
      message: 'Health card and associated QR verification tokens have been permanently revoked.',
      card: { id: targetCard.id, cardNumber: targetCard.cardNumber, status: 'REVOKED' },
    });
  } catch (err: any) {
    console.error('[CARD_REVOKE_ERROR]', err?.message || 'Revoke error');
    return NextResponse.json(
      { success: false, error: 'Internal server error revoking card.' },
      { status: 500 }
    );
  }
}
