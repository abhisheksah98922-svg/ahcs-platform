import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { PersistentDatabaseError } from '@/lib/db/mode';
import { saveKycConsentAndSubmit } from '@/lib/kyc/service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const body = await request.json();
    const draft = await saveKycConsentAndSubmit({
      userId: auth.user.id,
      consentIdentityVerif: body.consentIdentityVerif === true,
      consentPhoto: body.consentPhoto === true,
      consentOptionalComms: body.consentOptionalComms === true,
      language: body.language === 'hi' ? 'hi' : 'en',
      ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
      userAgent: request.headers.get('user-agent') || null,
    });

    return NextResponse.json({
      success: true,
      draft,
      message: 'Enrollment submitted for authorized human reviewer verification.',
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json({ success: false, error: 'Unable to submit KYC enrollment.' }, { status: 500 });
  }
}
