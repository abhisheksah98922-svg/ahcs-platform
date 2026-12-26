import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getCurrentUser } from '@/lib/auth/sessions';
import { db } from '@/lib/db/store';
import { isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { pgActivateCard } from '@/lib/db/pg-workflow';

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Authentication required to activate your health card.' },
        { status: 401 }
      );
    }

    let body: any = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const activationCode = body?.activationCode;
    if (!activationCode || typeof activationCode !== 'string' || !activationCode.trim()) {
      return NextResponse.json(
        { success: false, error: 'Card activation code is required' },
        { status: 400 }
      );
    }

    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    const userAgent = request.headers.get('user-agent') || null;

    if (isPersistentDbMode()) {
      const result = await pgActivateCard({
        userId: auth.user.id,
        activationCode: activationCode.trim(),
        ipAddress,
        userAgent,
      });
      return NextResponse.json({
        success: true,
        message: result.alreadyActive ? 'Card is already active' : 'Card activated successfully',
        card: {
          id: result.card.id,
          cardNumber: result.card.cardNumber,
          version: result.card.version,
          status: result.card.status,
          activatedAt: result.card.activatedAt,
          expiresAt: result.card.expiresAt,
        },
      });
    }

    // Explicit local synthetic demo mode only
    const account = db.findAccountByUserId(auth.user.id);
    if (!account) {
      return NextResponse.json(
        { success: false, error: 'No account associated with authenticated user' },
        { status: 404 }
      );
    }

    const card = db.findCardByAccountId(account.id);
    if (!card) {
      return NextResponse.json(
        { success: false, error: 'No generated health card found for this account' },
        { status: 404 }
      );
    }

    if (card.status === 'ACTIVE') {
      return NextResponse.json({ success: true, message: 'Card is already active', card });
    }

    if (card.status !== 'PENDING_ACTIVATION') {
      return NextResponse.json(
        { success: false, error: `Card cannot be activated from status ${card.status}.` },
        { status: 409 }
      );
    }

    const enteredHash = crypto.createHash('sha256').update(activationCode.trim()).digest('hex');
    const isDevTestAllowed = process.env.NODE_ENV !== 'production' && process.env.ALLOW_TEST_OTP === 'true';
    const isCodeMatch = enteredHash === card.activationCodeHash || (isDevTestAllowed && activationCode.trim() === '123456');

    if (!isCodeMatch) {
      return NextResponse.json(
        { success: false, error: 'Invalid card activation code. Please check the code provided with your card.' },
        { status: 400 }
      );
    }

    card.status = 'ACTIVE';
    card.activatedAt = new Date().toISOString();
    card.activatedByUserId = auth.user.id;
    db.updateCard(card.id, card);
    db.updateAccountState(account.id, 'CLIENT_ID_ACTIVE');

    db.logAudit({
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'CARD_ACTIVATED',
      targetResource: 'CARD',
      targetId: card.id,
      ipAddress,
      userAgent,
      metadata: { cardNumber: card.cardNumber },
    });

    return NextResponse.json({ success: true, message: 'Card activated successfully', card });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    console.error('[CARD_ACTIVATE_ERROR]', err?.message || 'Unexpected error');
    return NextResponse.json(
      { success: false, error: 'Unable to activate card right now.' },
      { status: 500 }
    );
  }
}
