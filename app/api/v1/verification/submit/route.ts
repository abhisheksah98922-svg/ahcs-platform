import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Public-safe release gate: legacy document submission is disabled until
 * live private encrypted object storage, malware scanning, SMS OTP, and
 * reviewed retention policy are active.
 */
export async function POST() {
  return NextResponse.json(
    {
      success: false,
      code: 'ENROLLMENT_PAUSED',
      error:
        'Identity document submissions are currently paused while private encrypted storage, malware scanning, and live verification integrations are finalized.',
    },
    { status: 503 }
  );
}
