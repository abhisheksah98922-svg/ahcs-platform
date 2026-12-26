import { NextResponse } from 'next/server';
import { requestOtp } from '@/lib/auth/otp';
import { isStagingTestOtpAllowed } from '@/lib/staging';
import { PersistentDatabaseError } from '@/lib/db/mode';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { mobileNumber, email } = body;

    const identifier = mobileNumber || email;

    if (!identifier || typeof identifier !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Valid mobile number or email address is required' },
        { status: 400 }
      );
    }

    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    const result = await requestOtp(identifier, email, ipAddress);

    if (!result.success) {
      const status = result.cooldownRemaining ? 429 : result.gatewayActive === false ? 503 : 400;
      return NextResponse.json(
        {
          success: false,
          error: result.error,
          cooldownRemaining: result.cooldownRemaining,
          gatewayActive: result.gatewayActive,
        },
        { status }
      );
    }

    const stagingTestMode =
      isStagingTestOtpAllowed(identifier) || (typeof email === 'string' && isStagingTestOtpAllowed(email));

    return NextResponse.json({
      success: true,
      message: stagingTestMode
        ? 'STAGING TEST OTP generated below (allowlisted synthetic account only — disabled in production).'
        : result.channel === 'EMAIL'
          ? `Security OTP dispatched to ${result.recipient}. Please check your inbox.`
          : 'OTP dispatched successfully via SMS.',
      expiresAt: result.expiresAt,
      devCode: stagingTestMode ? result.devCode : undefined,
      stagingTestMode,
      gatewayActive: result.gatewayActive,
      channel: result.channel,
      recipient: result.recipient,
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json(
        { success: false, error: err.message },
        { status: err.statusCode }
      );
    }
    console.error('OTP Send Error:', err);
    return NextResponse.json(
      { success: false, error: 'Internal server error processing OTP request' },
      { status: 500 }
    );
  }
}
