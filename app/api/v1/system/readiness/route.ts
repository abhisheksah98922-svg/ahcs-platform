import { NextRequest, NextResponse } from 'next/server';
import { getSystemReadinessReport } from '@/lib/config/capabilities';

export const dynamic = 'force-dynamic';

/**
 * Status-only readiness endpoint for operations & deployment verification.
 * Returns strictly booleans and safe enums — ZERO secret values, hosts,
 * bucket names, database URLs, or internal stack traces.
 */
export async function GET(request: NextRequest) {
  const report = getSystemReadinessReport();
  const strict = request.nextUrl.searchParams.get('strict') === '1';
  const httpStatus = strict && report.overallStatus !== 'READY' ? 503 : 200;

  return NextResponse.json(report, {
    status: httpStatus,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
