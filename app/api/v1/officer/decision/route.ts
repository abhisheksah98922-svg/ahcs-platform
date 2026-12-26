import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getCurrentUser } from '@/lib/auth/sessions';
import { db } from '@/lib/db/store';
import { isOfficerRole, isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { pgOfficerDecision } from '@/lib/db/pg-workflow';
import { generateAhcsClientId } from '@/lib/client-id';
import { generateSecureAccessToken, generateCardActivationCode } from '@/lib/tokens';
import { sendApplicationApprovedEmail, sendApplicationRejectedEmail } from '@/lib/email/mailer';
import { isStagingMode } from '@/lib/staging';

export async function POST(request: Request) {
  try {
    // Eliminate legacy bypass of reviewer assignment, consent, and scan gates in production
    if (
      process.env.VERCEL_ENV === 'production' ||
      process.env.AHCS_DISABLE_LEGACY_KYC_BYPASS === 'true'
    ) {
      return NextResponse.json(
        {
          success: false,
          code: 'LEGACY_KYC_DISABLED',
          error: 'Legacy officer approval route is disabled in production. Use the assigned Phase 2 KYC reviewer workflow.',
        },
        { status: 503 }
      );
    }

    const auth = await getCurrentUser();

    if (!auth || !isOfficerRole(auth.user.role)) {
      return NextResponse.json(
        { success: false, error: 'FORBIDDEN: Only authorized verification officers can approve or reject profiles' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { verificationRequestId, decision, notes } = body;

    if (!verificationRequestId || !['APPROVE', 'REJECT', 'REQUEST_CORRECTION'].includes(decision)) {
      return NextResponse.json(
        { success: false, error: 'Invalid decision payload. Expected APPROVE, REJECT, or REQUEST_CORRECTION' },
        { status: 400 }
      );
    }

    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    const userAgent = request.headers.get('user-agent') || null;

    if (isPersistentDbMode()) {
      const result = await pgOfficerDecision({
        officerUserId: auth.user.id,
        verificationRequestId,
        decision,
        notes,
        rejectionReason: body.rejectionReason,
        ipAddress,
        userAgent,
      });

      if (result.status === 'APPROVED') {
        return NextResponse.json({
          success: true,
          ...result,
          activationCode:
            isStagingMode() || process.env.NODE_ENV !== 'production'
              ? result.activationCode
              : undefined,
        });
      }

      return NextResponse.json({
        success: true,
        ...result,
      });
    }

    // Explicit local synthetic demo mode only
    const verifReq = db.findVerificationRequestById(verificationRequestId);
    if (!verifReq) {
      return NextResponse.json(
        { success: false, error: 'Verification request ticket not found' },
        { status: 404 }
      );
    }

    const account = db.findAccountById(verifReq.accountId);
    if (!account) {
      return NextResponse.json(
        { success: false, error: 'Target account not found' },
        { status: 404 }
      );
    }

    if (account.userId === auth.user.id) {
      return NextResponse.json(
        {
          success: false,
          error: 'CONFLICT OF INTEREST: Verification Officers are strictly prohibited from reviewing or approving their own identity application.',
        },
        { status: 403 }
      );
    }

    if (decision === 'REJECT') {
      const finalReason = (body.rejectionReason || body.notes || notes || '').trim();
      if (!finalReason) {
        return NextResponse.json(
          { success: false, error: 'Mandatory rejection reason required. Please specify why the application cannot be approved.' },
          { status: 400 }
        );
      }

      verifReq.status = 'REJECTED';
      verifReq.reviewNotes = finalReason;
      verifReq.reviewedAt = new Date().toISOString();
      db.updateAccountState(account.id, 'REGISTERED');

      db.createNotification({
        userId: account.userId,
        title: 'KYC Verification Application Rejected',
        message: `Your AHCS KYC verification was not approved. Reason: "${finalReason}". Please update your details and re-submit valid documentation.`,
        category: 'SYSTEM',
        channel: 'IN_APP',
      });

      const targetUser = db.findUserById(account.userId);
      const citizenProfile = db.findProfileByAccountId(account.id);
      if (targetUser?.email) {
        sendApplicationRejectedEmail(targetUser.email, {
          fullName: citizenProfile?.fullName || 'Applicant',
          reason: finalReason,
        }).catch(() => {});
      }

      db.logAudit({
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'DOCUMENT_REJECTED',
        targetResource: 'VERIFICATION_REQUEST',
        targetId: verifReq.id,
        ipAddress,
        userAgent,
        metadata: { rejectionReason: finalReason },
      });

      return NextResponse.json({
        success: true,
        status: 'REJECTED',
        message: 'Application rejected. Detailed rejection notice dispatched to applicant.',
        rejectionReason: finalReason,
      });
    }

    if (decision === 'REQUEST_CORRECTION') {
      verifReq.status = 'RE_VERIFICATION_REQUIRED';
      verifReq.reviewNotes = notes || 'Correction required on submitted documents';
      verifReq.reviewedAt = new Date().toISOString();
      db.updateAccountState(account.id, 'CORRECTION_REQUIRED');

      db.logAudit({
        actorId: auth.user.id,
        actorRole: auth.user.role,
        action: 'CORRECTION_REQUESTED',
        targetResource: 'VERIFICATION_REQUEST',
        targetId: verifReq.id,
        ipAddress,
        userAgent,
        metadata: { notes },
      });

      return NextResponse.json({ success: true, status: 'CORRECTION_REQUIRED' });
    }

    if (verifReq.status === 'VERIFIED') {
      return NextResponse.json(
        { success: false, error: 'This verification request has already been approved. Duplicate issuance is blocked.' },
        { status: 409 }
      );
    }

    if (decision === 'APPROVE' && verifReq.status === 'REJECTED') {
      return NextResponse.json(
        { success: false, error: 'Rejected applications cannot be approved directly. Applicant must resubmit.' },
        { status: 409 }
      );
    }

    if (verifReq.duplicateCheckResult === 'CONFIRMED_DUPLICATE') {
      return NextResponse.json(
        { success: false, error: 'Cannot approve profile: Confirmed duplicate account detected' },
        { status: 409 }
      );
    }

    verifReq.status = 'VERIFIED';
    verifReq.reviewNotes = notes || 'Approved by verification officer';
    verifReq.reviewedAt = new Date().toISOString();

    const docs = db.getDocumentsByRequestId(verifReq.id);
    docs.forEach((doc) => {
      doc.status = 'VERIFIED';
      doc.verifiedBy = auth.user.id;
      doc.verifiedAt = new Date().toISOString();
    });

    const profile = db.findProfileByAccountId(account.id);
    if (profile) profile.bloodGroupSource = 'DOCUMENT_VERIFIED';

    db.updateAccountState(account.id, 'APPROVED_FOR_ID_GENERATION');

    let clientIdRecord = db.findClientIdByAccountId(account.id);
    if (!clientIdRecord) {
      let attempts = 0;
      while (attempts < 5) {
        attempts++;
        const { clientId, checksum } = generateAhcsClientId('IN');
        try {
          clientIdRecord = db.createClientId(account.id, clientId, checksum);
          break;
        } catch {
          // retry
        }
      }
      if (!clientIdRecord) throw new Error('Failed to mint unique Client ID after multiple attempts');
    }

    let card = db.findCardByAccountId(account.id);
    let rawActivationCode = '';
    let tokenRaw = '';

    if (!card) {
      const { code, codeHash } = generateCardActivationCode();
      rawActivationCode = code;
      const cardNumber = `CRD-${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(1000 + Math.random() * 9000)}`;

      card = db.createCard({
        clientIdFk: clientIdRecord.id,
        accountId: account.id,
        cardNumber,
        version: 1,
        status: 'PENDING_ACTIVATION',
        activationCodeHash: codeHash,
        activatedAt: null,
        activatedByUserId: null,
        expiresAt: new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000).toISOString(),
      });

      tokenRaw = generateSecureAccessToken();
      const tokenHash = crypto.createHash('sha256').update(tokenRaw).digest('hex');

      db.createQrToken({
        cardId: card.id,
        tokenHash,
        tokenRaw,
        tokenType: 'EMERGENCY_QR',
        isRevoked: false,
        scanCount: 0,
        lastScannedAt: null,
        expiresAt: new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000).toISOString(),
      });
    }

    db.logAudit({
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'PROFILE_APPROVED',
      targetResource: 'ACCOUNT',
      targetId: account.id,
      ipAddress,
      userAgent,
      metadata: { clientId: clientIdRecord.clientId, cardNumber: card.cardNumber },
    });

    const targetUser = db.findUserById(account.userId);
    if (targetUser?.email) {
      sendApplicationApprovedEmail(targetUser.email, {
        fullName: profile?.fullName || 'Citizen',
        clientId: clientIdRecord.clientId,
        cardNumber: card.cardNumber,
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      status: 'APPROVED',
      clientId: clientIdRecord.clientId,
      card: {
        id: card.id,
        cardNumber: card.cardNumber,
        status: card.status,
      },
      qrToken: { token: tokenRaw },
      activationCode:
        isStagingMode() || process.env.NODE_ENV !== 'production'
          ? rawActivationCode || undefined
          : undefined,
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    console.error('[OFFICER_DECISION_ERROR]', err?.message || 'Unexpected error');
    return NextResponse.json(
      { success: false, error: 'Unable to process officer decision right now.' },
      { status: 500 }
    );
  }
}
