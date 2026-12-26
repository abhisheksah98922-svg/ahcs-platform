import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { db } from '@/lib/db/store';
import { isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { pgLogAudit, pgRevokeSession } from '@/lib/db/pg-workflow';
import { hashSessionToken, SESSION_COOKIE_NAME, getCurrentUser } from '@/lib/auth/sessions';

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser();
    const cookieStore = cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (isPersistentDbMode()) {
      if (rawToken) {
        await pgRevokeSession(hashSessionToken(rawToken));
      }
      if (auth) {
        await pgLogAudit({
          actorId: auth.user.id,
          action: 'LOGOUT',
          entityType: 'User',
          entityId: auth.user.id,
          ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
          userAgent: request.headers.get('user-agent') || null,
          metadata: {},
        });
      }
    } else {
      if (rawToken) {
        db.revokeSession(hashSessionToken(rawToken));
      }
      if (auth) {
        db.logAudit({
          actorId: auth.user.id,
          actorRole: auth.user.role,
          action: 'LOGOUT',
          targetResource: 'USER',
          targetId: auth.user.id,
          ipAddress: request.headers.get('x-forwarded-for'),
          userAgent: request.headers.get('user-agent'),
          metadata: {},
        });
      }
    }

    const response = NextResponse.json({ success: true, message: 'Logged out successfully' });
    response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    console.error('[LOGOUT_ERROR]', err?.message || 'Unexpected error');
    return NextResponse.json(
      { success: false, error: 'Unable to complete logout.' },
      { status: 500 }
    );
  }
}
