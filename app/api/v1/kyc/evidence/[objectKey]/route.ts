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
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Authentication required to access private evidence.' },
        { status: 401 }
      );
    }

    const objectKey = context.params?.objectKey || '';
    const sig = request.nextUrl.searchParams.get('sig') || '';
    const isReviewer = isOfficerRole(auth.user.role);

    if (sig) {
      // Token is strictly bound to current user + current session; role AND assignment
      // are ALSO re-verified inside retrieveAuthorizedEvidence on every request.
      const sessionId = auth.session?.id || auth.user.id;
      const verified = verifySignedEvidenceToken(sig, objectKey, sessionId);
      if (!verified || verified.actorUserId !== auth.user.id) {
        return NextResponse.json(
          { success: false, error: 'Signed evidence link is invalid, expired, or bound to another session.' },
          { status: 403 }
        );
      }
    }

    const { buffer, mimeType } = await retrieveAuthorizedEvidence({
      objectKey,
      actorUserId: auth.user.id,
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
