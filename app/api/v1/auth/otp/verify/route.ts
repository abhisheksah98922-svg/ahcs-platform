import { NextResponse } from 'next/server';
import { verifyOtpAsync } from '@/lib/auth/otp';
import { db } from '@/lib/db/store';
import { isPersistentDbMode, mapRoleFromDb, PersistentDatabaseError } from '@/lib/db/mode';
import { pgFindOrCreateUserForOtp, pgGetFullMemberState } from '@/lib/db/pg-workflow';
import { createSessionForUserAsync, SESSION_COOKIE_NAME } from '@/lib/auth/sessions';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const mobileNumber = body.mobileNumber;
    const email = body.email?.trim().toLowerCase();
    const code = body.code || body.otp;

    const identifier = email || mobileNumber;

    if (!identifier || !code) {
      return NextResponse.json(
        { success: false, error: 'Mobile number or email, and 6-digit OTP code are required' },
        { status: 400 }
      );
    }

    const otpResult = await verifyOtpAsync(identifier, code);
    if (!otpResult.success) {
      return NextResponse.json(
        { success: false, error: otpResult.error },
        { status: 400 }
      );
    }

    const userAgent = request.headers.get('user-agent') || undefined;
    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || undefined;
    const cleanMobile = mobileNumber ? mobileNumber.replace(/[^0-9+]/g, '') : '';

    if (isPersistentDbMode()) {
      const { user, isNewUser } = await pgFindOrCreateUserForOtp({
        mobileNumber: cleanMobile || null,
        email: email || null,
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
      });

      const { rawToken, expiresAt } = await createSessionForUserAsync(user.id, userAgent, ipAddress);
      const state = await pgGetFullMemberState(user.id);

      const response = NextResponse.json({
        success: true,
        isNewUser,
        user: {
          id: user.id,
          mobileNumber: user.phone,
          email: user.email,
          role: mapRoleFromDb(user.userRoles),
          status: user.isActive ? 'ACTIVE' : 'SUSPENDED',
        },
        account: state?.account || null,
        profile: state?.profile || null,
        clientId: state?.clientId || null,
        card: state?.card || null,
        sessionExpiresAt: expiresAt,
      });

      response.cookies.set({
        name: SESSION_COOKIE_NAME,
        value: rawToken,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 14 * 24 * 60 * 60,
      });

      return response;
    }

    // Explicit local synthetic demo mode only
    let user = cleanMobile ? db.findUserByMobile(cleanMobile) : null;
    if (!user && email) {
      user = db.findUserByEmail(email);
    }

    let isNewUser = false;

    if (!user) {
      user = db.createUser({
        mobileNumber: cleanMobile || `+9100000${Date.now().toString().slice(-5)}`,
        mobileVerifiedAt: cleanMobile ? new Date().toISOString() : null,
        email: email || null,
        emailVerifiedAt: email ? new Date().toISOString() : null,
        role: 'PATIENT',
        status: 'ACTIVE',
        authProvider: email ? 'HYBRID' : 'MOBILE_OTP',
        googleSub: null,
      });
      isNewUser = true;
      db.createAccount(user.id);

      db.logAudit({
        actorId: user.id,
        actorRole: user.role,
        action: 'ACCOUNT_CREATED',
        targetResource: 'USER',
        targetId: user.id,
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
        metadata: { method: email ? 'EMAIL_OTP' : 'MOBILE_OTP' },
      });
    } else {
      if (email && !user.email) {
        db.updateUser(user.id, {
          email,
          emailVerifiedAt: new Date().toISOString(),
        });
      }

      db.logAudit({
        actorId: user.id,
        actorRole: user.role,
        action: 'LOGIN',
        targetResource: 'USER',
        targetId: user.id,
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
        metadata: { method: email ? 'EMAIL_OTP' : 'MOBILE_OTP' },
      });
    }

    const { rawToken, expiresAt } = await createSessionForUserAsync(user.id, userAgent, ipAddress);
    const account = db.findAccountByUserId(user.id);
    const profile = account ? db.findProfileByAccountId(account.id) : null;
    const clientId = account ? db.findClientIdByAccountId(account.id) : null;
    const card = account ? db.findCardByAccountId(account.id) : null;

    const response = NextResponse.json({
      success: true,
      isNewUser,
      user: {
        id: user.id,
        mobileNumber: user.mobileNumber,
        email: user.email,
        role: user.role,
        status: user.status,
      },
      account,
      profile,
      clientId,
      card,
      sessionExpiresAt: expiresAt,
    });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: rawToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 14 * 24 * 60 * 60,
    });

    return response;
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    console.error('[OTP_VERIFY_ERROR]', err?.message || 'Unexpected error');
    return NextResponse.json(
      { success: false, error: 'Unable to verify OTP right now.' },
      { status: 500 }
    );
  }
}
