import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { PersistentDatabaseError } from '@/lib/db/mode';
import { createKycPrivacyRequest } from '@/lib/kyc/service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const body = await request.json();
    const req = await createKycPrivacyRequest({
      userId: auth.user.id,
      requestType: body.requestType,
      reason: body.reason,
    });

    return NextResponse.json({
      success: true,
      request: req,
      message: 'Privacy request recorded for compliance review.',
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json({ success: false, error: 'Unable to record privacy request.' }, { status: 500 });
  }
}
