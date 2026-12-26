import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { db } from '@/lib/db/store';
import { isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { pgSubmitVerificationCase } from '@/lib/db/pg-workflow';
import { hashDocumentNumber, evaluateDuplicateProbability } from '@/lib/duplicate-detector';
import { sendApplicationReceivedEmail } from '@/lib/email/mailer';

export async function POST(request: Request) {
  try {
    // Eliminate legacy bypass of the Phase 2 consent-first KYC gate in production
    if (
      process.env.VERCEL_ENV === 'production' ||
      process.env.AHCS_DISABLE_LEGACY_KYC_BYPASS === 'true'
    ) {
      return NextResponse.json(
        {
          success: false,
          code: 'LEGACY_KYC_DISABLED',
          error: 'Legacy document submission is disabled. Use the Phase 2 KYC enrollment workflow once live private storage and scanning are active.',
        },
        { status: 503 }
      );
    }

    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Authentication required before submitting verification documents.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const docType = body.docType || body.documentType;
    const docNumber = body.docNumber || body.documentNumber;
    const fileName = body.fileName || body.s3ObjectKey;
    const fileSizeBytes = body.fileSizeBytes;

    if (!docType || !docNumber) {
      return NextResponse.json(
        { success: false, error: 'Document type and document reference number are required' },
        { status: 400 }
      );
    }

    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    const userAgent = request.headers.get('user-agent') || null;

    if (isPersistentDbMode()) {
      const result = await pgSubmitVerificationCase({
        userId: auth.user.id,
        docType,
        docNumber,
        fileName,
        fileSizeBytes,
        ipAddress,
        userAgent,
      });

      if (auth.user.email) {
        sendApplicationReceivedEmail(auth.user.email, {
          fullName: auth.profile?.fullName || 'Applicant',
          requestId: result.verificationRequestId,
          docType,
        }).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        ...result,
      });
    }

    // Explicit local synthetic demo mode only
    const account = db.findAccountByUserId(auth.user.id);
    const profile = account ? db.findProfileByAccountId(account.id) : null;

    if (!account || !profile) {
      return NextResponse.json(
        { success: false, error: 'Please complete your profile before submitting verification documents' },
        { status: 400 }
      );
    }

    const existingReq = db.findVerificationRequestByAccountId(account.id);
    if (account.state === 'CLIENT_ID_ACTIVE' || existingReq?.status === 'VERIFIED') {
      return NextResponse.json(
        { success: false, error: 'Your identity is already verified and an AHCS Client ID has been issued.' },
        { status: 409 }
      );
    }
    if (existingReq && (existingReq.status === 'SUBMITTED' || existingReq.status === 'UNDER_REVIEW')) {
      return NextResponse.json(
        { success: false, error: 'An application is already under review. Duplicate submissions are blocked.' },
        { status: 409 }
      );
    }

    const docHash = hashDocumentNumber(docType, docNumber);
    const maskedNumber =
      docNumber.length > 4 ? `XXXX-XXXX-${docNumber.slice(-4)}` : `XXXX-${docNumber}`;

    const allProfiles = db.getAllProfiles().filter((p) => p.accountId !== account.id);
    const allDocs = db.getAllVerificationDocuments();

    const candidates = allProfiles.map((p) => {
      const pDoc = allDocs.find((d) => d.documentNumberHash === docHash);
      const pUser = db.findUserById(db.findAccountById(p.accountId)?.userId || '');
      return {
        id: p.id,
        accountId: p.accountId,
        fullName: p.fullName,
        dateOfBirth: p.dateOfBirth,
        mobileNumber: pUser?.mobileNumber || '',
        email: pUser?.email || undefined,
        documentNumberHash: pDoc?.documentNumberHash || '',
        district: p.district,
      };
    });

    const dupCheck = evaluateDuplicateProbability(
      {
        fullName: profile.fullName,
        dateOfBirth: profile.dateOfBirth,
        mobileNumber: auth.user.mobileNumber,
        email: auth.user.email || undefined,
        documentType: docType,
        documentNumber: docNumber,
        district: profile.district,
      },
      candidates
    );

    const verifRequest = db.createOrUpdateVerificationRequest(account.id, {
      status: 'SUBMITTED',
      duplicateCheckResult: dupCheck.status,
      duplicateScore: dupCheck.score,
      duplicateMatchDetails: {
        matchedFields: dupCheck.matchedFields,
        candidateId: dupCheck.candidateId,
      },
      assignedOfficerId: 'usr_officer_ananya_01',
    });

    const verifDoc = db.addVerificationDocument({
      verificationRequestId: verifRequest.id,
      documentType: docType,
      documentNumberHash: docHash,
      documentNumberMasked: maskedNumber,
      s3ObjectKey: `vault/documents/${account.id}/${Date.now()}_${fileName || 'doc.pdf'}`,
      fileMimeType: 'application/pdf',
      fileSizeBytes: fileSizeBytes || 1024 * 500,
      status: 'PENDING',
      verificationNotes: null,
      verifiedBy: null,
      verifiedAt: null,
    });

    db.updateAccountState(account.id, 'VERIFICATION_PENDING');

    db.logAudit({
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'DOCUMENT_UPLOADED',
      targetResource: 'VERIFICATION_DOCUMENT',
      targetId: verifDoc.id,
      ipAddress,
      userAgent,
      metadata: {
        docType,
        duplicateResult: dupCheck.status,
        duplicateScore: dupCheck.score,
      },
    });

    if (auth.user.email) {
      sendApplicationReceivedEmail(auth.user.email, {
        fullName: profile.fullName,
        requestId: verifRequest.id,
        docType,
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      verificationRequestId: verifRequest.id,
      duplicateCheck: dupCheck,
      documentId: verifDoc.id,
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    console.error('[VERIFICATION_SUBMIT_ERROR]', err?.message || 'Unexpected error');
    return NextResponse.json(
      { success: false, error: 'Unable to submit verification documents right now.' },
      { status: 500 }
    );
  }
}
