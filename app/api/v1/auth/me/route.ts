import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { db } from '@/lib/db/store';
import { isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { pgGetFullMemberState } from '@/lib/db/pg-workflow';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await getCurrentUser();

    if (!auth) {
      return NextResponse.json({
        success: false,
        authenticated: false,
        user: null,
      });
    }

    if (isPersistentDbMode()) {
      const state = await pgGetFullMemberState(auth.user.id);
      if (!state) {
        return NextResponse.json({
          success: false,
          authenticated: false,
          user: null,
        });
      }
      return NextResponse.json({
        success: true,
        authenticated: true,
        persistenceMode: 'postgresql',
        ...state,
        emergencyProfile: null,
      });
    }

    // Explicit local synthetic demo mode only
    const account = db.findAccountByUserId(auth.user.id);
    const profile = account ? db.findProfileByAccountId(account.id) : null;
    const clientId = account ? db.findClientIdByAccountId(account.id) : null;
    const card = account ? db.findCardByAccountId(account.id) : null;
    const qrToken = card ? db.findActiveQrTokenByCardId(card.id) : null;
    const verification = account ? db.findVerificationRequestByAccountId(account.id) : null;
    const emergencyProfile = account ? db.findEmergencyProfileByAccountId(account.id) : null;

    return NextResponse.json({
      success: true,
      authenticated: true,
      persistenceMode: 'local_synthetic_demo',
      user: {
        id: auth.user.id,
        mobileNumber: auth.user.mobileNumber,
        email: auth.user.email,
        role: auth.user.role,
        status: auth.user.status,
      },
      account,
      profile,
      clientId,
      card,
      qrToken: qrToken ? { token: qrToken.tokenRaw, expiresAt: qrToken.expiresAt, scanCount: qrToken.scanCount } : null,
      verification,
      emergencyProfile,
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    console.error('[AUTH_ME_ERROR]', err?.message || 'Unexpected error');
    return NextResponse.json(
      { success: false, error: 'Unable to check authenticated session.' },
      { status: 500 }
    );
  }
}
