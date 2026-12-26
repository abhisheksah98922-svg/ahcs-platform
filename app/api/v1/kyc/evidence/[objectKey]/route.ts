import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { isOfficerRole, PersistentDatabaseError } from '@/lib/db/mode';
import { retrieveAuthorizedEvidence } from '@/lib/kyc/service';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: { objectKey: string } }
) {
  try {
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Authentication required to access private evidence.' },
        { status: 401 }
      );
    }

    const objectKey = context.params?.objectKey || '';
    const sig = request.nextUrl.searchParams.get('sig') || null;
    const isReviewer = isOfficerRole(auth.user.role);
    const sessionId = auth.session?.id || auth.user.id;

    // Signed token is REQUIRED for reviewers and verified against (objectKey, actorUserId,
    // sessionId, assignmentEpoch) + live role + live assignedReviewerId inside service layer.
    const { buffer, mimeType } = await retrieveAuthorizedEvidence({
      objectKey,
      actorUserId: auth.user.id,
      isReviewer,
      sessionId,
      signedToken: sig,
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
      },
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json({ success: false, error: 'Unable to retrieve evidence.' }, { status: 500 });
  }
}
