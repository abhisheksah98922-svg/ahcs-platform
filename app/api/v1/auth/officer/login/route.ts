import { NextResponse } from 'next/server';
import { verifyOtpAsync } from '@/lib/auth/otp';
import { db } from '@/lib/db/store';
import {
  isOfficerRole,
  isPersistentDbMode,
  mapRoleFromDb,
  PersistentDatabaseError,
} from '@/lib/db/mode';
import { pgFindUserByIdentifier, pgLogAudit } from '@/lib/db/pg-workflow';
import { createSessionForUserAsync, SESSION_COOKIE_NAME } from '@/lib/auth/sessions';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { mobileNumber, code, badgeId } = body;

    if (!mobileNumber || !code) {
      return NextResponse.json(
        { success: false, error: 'Officer registered mobile number and 6-digit OTP code are required' },
        { status: 400 }
      );
    }

    const cleanMobile = mobileNumber.replace(/[^0-9+]/g, '');
    const otpResult = await verifyOtpAsync(cleanMobile, code);
    if (!otpResult.success) {
      return NextResponse.json(
        { success: false, error: otpResult.error || 'Invalid or expired OTP code' },
        { status: 400 }
      );
    }

    const userAgent = request.headers.get('user-agent') || 'Officer Workstation';
    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;

    if (isPersistentDbMode()) {
      const user = await pgFindUserByIdentifier(cleanMobile, null);
      if (!user) {
        return NextResponse.json(
          { success: false, error: 'ACCESS DENIED: No authorized AHCS Verification Officer account found.' },
          { status: 403 }
        );
      }

      const role = mapRoleFromDb(user.userRoles);
      if (!isOfficerRole(role)) {
        return NextResponse.json(
          { success: false, error: 'ACCESS DENIED: This portal is restricted to designated Verification Officers.' },
          { status: 403 }
        );
      }

      if (!user.isActive) {
        return NextResponse.json({ success: false, error: 'Account suspended or locked.' }, { status: 403 });
      }

      const session = await createSessionForUserAsync(user.id, userAgent, ipAddress || undefined);

      await pgLogAudit({
        actorId: user.id,
        action: 'OFFICER_PORTAL_LOGIN',
        entityType: 'User',
        entityId: user.id,
        ipAddress,
        userAgent,
        metadata: { badgeId: badgeId || 'VO-DUTY-OFFICER' },
      });

      const response = NextResponse.json({
        success: true,
        message: 'Officer authentication successful.',
        user: {
          id: user.id,
          mobileNumber: user.phone,
          email: user.email,
          role,
          badgeId: badgeId || 'VO-DUTY-OFFICER',
        },
        redirectTo: '/officer',
      });

      response.cookies.set({
        name: SESSION_COOKIE_NAME,
        value: session.rawToken,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 14 * 24 * 60 * 60,
      });

      return response;
    }

    // Explicit local synthetic demo mode only
    const user = db.findUserByMobile(cleanMobile);
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'ACCESS DENIED: No authorized AHCS Verification Officer account found matching this mobile number.' },
        { status: 403 }
      );
    }

    if (!isOfficerRole(user.role)) {
      return NextResponse.json(
        { success: false, error: 'ACCESS DENIED: This portal is strictly restricted to designated Verification Officers.' },
        { status: 403 }
      );
    }

    if (user.status !== 'ACTIVE') {
      return NextResponse.json(
        { success: false, error: `Account suspended or locked (Status: ${user.status})` },
        { status: 403 }
      );
    }

    const session = await createSessionForUserAsync(user.id, userAgent, ipAddress || undefined);

    db.logAudit({
      actorId: user.id,
      actorRole: user.role,
      action: 'OFFICER_PORTAL_LOGIN',
      targetResource: 'OFFICER_PORTAL',
      targetId: user.id,
      ipAddress,
      userAgent,
      metadata: { badgeId: badgeId || 'VO-DUTY-OFFICER' },
    });

    const response = NextResponse.json({
      success: true,
      message: 'Officer authentication successful. Redirecting to verification operations...',
      user: {
        id: user.id,
        mobileNumber: user.mobileNumber,
        email: user.email,
        role: user.role,
        badgeId: badgeId || 'VO-DUTY-OFFICER',
      },
      redirectTo: '/officer',
    });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: session.rawToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 14 * 24 * 60 * 60,
    });

    return response;
  } catch (error: any) {
    if (error instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.statusCode });
    }
    console.error('[OFFICER_LOGIN_ERROR]', error?.message || 'Unexpected error');
    return NextResponse.json(
      { success: false, error: 'Unable to authenticate officer right now.' },
      { status: 500 }
    );
  }
}
