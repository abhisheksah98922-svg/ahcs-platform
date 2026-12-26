import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { db } from '@/lib/db/store';
import { isOfficerRole, isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { pgGetPendingVerificationQueue } from '@/lib/db/pg-workflow';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await getCurrentUser();

    if (!auth || !isOfficerRole(auth.user.role)) {
      return NextResponse.json(
        {
          success: false,
          error: 'FORBIDDEN: Verification Officer access required. Please login with an officer credential.',
        },
        { status: 403 }
      );
    }

    const queue = isPersistentDbMode()
      ? await pgGetPendingVerificationQueue()
      : db.getPendingVerificationQueue();

    return NextResponse.json({
      success: true,
      officer: {
        id: auth.user.id,
        mobileNumber: auth.user.mobileNumber,
        role: auth.user.role,
      },
      queueLength: queue.length,
      tickets: queue,
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    console.error('[OFFICER_QUEUE_ERROR]', err?.message || 'Unexpected error');
    return NextResponse.json(
      { success: false, error: 'Unable to fetch verification queue right now.' },
      { status: 500 }
    );
  }
}
