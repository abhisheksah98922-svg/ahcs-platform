import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { isOfficerRole, PersistentDatabaseError } from '@/lib/db/mode';
import { reviewKycApplication } from '@/lib/kyc/service';
import { isStagingMode } from '@/lib/staging';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser();
    if (!auth || !isOfficerRole(auth.user.role)) {
      return NextResponse.json(
        { success: false, error: 'FORBIDDEN: Authorized reviewer role required.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { applicantUserId, decision, reason } = body;
    if (
      !applicantUserId ||
      !['CLAIM', 'START_REVIEW', 'RESUBMISSION_REQUIRED', 'REJECT', 'APPROVE'].includes(decision)
    ) {
      return NextResponse.json(
        { success: false, error: 'Invalid reviewer payload.' },
        { status: 400 }
      );
    }

    const result = await reviewKycApplication({
      reviewerUserId: auth.user.id,
      applicantUserId,
      decision,
      reason,
    });

    return NextResponse.json({
      success: true,
      ...result,
      activationCode:
        isStagingMode() || process.env.NODE_ENV !== 'production'
          ? result.activationCode
          : undefined,
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json({ success: false, error: 'Unable to process KYC review decision.' }, { status: 500 });
  }
}
