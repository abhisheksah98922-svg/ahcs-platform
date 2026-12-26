import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { isOfficerRole, PersistentDatabaseError } from '@/lib/db/mode';
import { listOfficerKycQueue } from '@/lib/kyc/service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await getCurrentUser();
    if (!auth || !isOfficerRole(auth.user.role)) {
      return NextResponse.json(
        { success: false, error: 'FORBIDDEN: Authorized reviewer role required.' },
        { status: 403 }
      );
    }

    const sessionId = auth.session?.id || auth.user.id;
    const queue = await listOfficerKycQueue(auth.user.id, sessionId);
    return NextResponse.json({
      success: true,
      count: queue.length,
      items: queue,
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json({ success: false, error: 'Unable to load KYC review queue.' }, { status: 500 });
  }
}
