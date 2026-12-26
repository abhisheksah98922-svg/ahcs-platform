import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { isOfficerRole, PersistentDatabaseError } from '@/lib/db/mode';
import { verifySignedEvidenceToken } from '@/lib/kyc/object-storage';
import { retrieveAuthorizedEvidence } from '@/lib/kyc/service';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: { objectKey: string } }
) {
  try {
    const objectKey = context.params?.objectKey || '';
    const sig = request.nextUrl.searchParams.get('sig') || '';

    let actorUserId: string | null = null;
    let isReviewer = false;

    if (sig) {
      const verified = verifySignedEvidenceToken(sig, objectKey);
      if (!verified) {
        return NextResponse.json(
          { success: false, error: 'Signed evidence link is invalid or expired.' },
          { status: 403 }
        );
      }
      actorUserId = verified.actorUserId;
      // Short-lived signed URLs are minted exclusively for authorized reviewers
      isReviewer = true;
    } else {
      const auth = await getCurrentUser();
      if (!auth) {
        return NextResponse.json(
          { success: false, error: 'Authentication required to access private evidence.' },
          { status: 401 }
        );
      }
      actorUserId = auth.user.id;
      isReviewer = isOfficerRole(auth.user.role);
    }

    const { buffer, mimeType } = await retrieveAuthorizedEvidence({
      objectKey,
      actorUserId,
      isReviewer,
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
