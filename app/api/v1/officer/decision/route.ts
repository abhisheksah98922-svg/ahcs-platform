import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Public-safe release gate: legacy officer approval route is disabled on the
 * public site until the hardened Phase 2 reviewer-assigned KYC workflow is live.
 */
export async function POST() {
  return NextResponse.json(
    {
      success: false,
      code: 'LEGACY_APPROVAL_DISABLED',
      error:
        'Legacy verification approval is paused until the assigned reviewer KYC workflow and persistent database are active.',
    },
    { status: 503 }
  );
}
