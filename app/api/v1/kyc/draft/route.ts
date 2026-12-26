import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { PersistentDatabaseError } from '@/lib/db/mode';
import {
  ALLOWED_DOC_OPTIONS,
  BILINGUAL_CONSENT_NOTICES,
  getKycCapabilityFlags,
} from '@/lib/kyc/policy';
import {
  getKycDraftForUser,
  recordKycConsentStep,
  saveKycDocumentMetaStep,
  saveKycProfileStep,
} from '@/lib/kyc/service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json(
        {
          success: true,
          authenticated: false,
          capabilities: getKycCapabilityFlags(),
          docOptions: ALLOWED_DOC_OPTIONS,
          notices: BILINGUAL_CONSENT_NOTICES,
        },
        { status: 200 }
      );
    }

    const draft = await getKycDraftForUser(auth.user.id);
    return NextResponse.json({
      success: true,
      authenticated: true,
      user: {
        id: auth.user.id,
        mobileNumber: auth.user.mobileNumber,
        email: auth.user.email,
        role: auth.user.role,
      },
      draft,
      capabilities: getKycCapabilityFlags(),
      docOptions: ALLOWED_DOC_OPTIONS,
      notices: BILINGUAL_CONSENT_NOTICES,
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json({ success: false, error: 'Unable to load enrollment draft.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const body = await request.json();
    const step = body?.step;

    if (step === 'PROFILE') {
      const draft = await saveKycProfileStep(auth.user.id, {
        fullName: body.fullName,
        dateOfBirth: body.dateOfBirth,
        displayCardName: body.displayCardName,
        city: body.city,
        state: body.state,
        pinCode: body.pinCode,
        optionalEmail: body.optionalEmail,
      });
      return NextResponse.json({ success: true, draft });
    }

    if (step === 'CONSENT') {
      const draft = await recordKycConsentStep(auth.user.id, {
        consentIdentityVerif: body.consentIdentityVerif === true,
        consentPhoto: body.consentPhoto === true,
        consentOptionalComms: body.consentOptionalComms === true,
        language: body.language === 'hi' ? 'hi' : 'en',
        ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null,
        userAgent: request.headers.get('user-agent') || null,
      });
      return NextResponse.json({ success: true, draft });
    }

    if (step === 'DOCUMENT_META') {
      const draft = await saveKycDocumentMetaStep(auth.user.id, {
        category: body.category,
        docNumber: body.docNumber,
        purposeNote: body.purposeNote,
      });
      return NextResponse.json({ success: true, draft });
    }

    return NextResponse.json(
      { success: false, error: 'Invalid step. Expected PROFILE or DOCUMENT_META.' },
      { status: 400 }
    );
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json({ success: false, error: 'Unable to save enrollment step.' }, { status: 500 });
  }
}
