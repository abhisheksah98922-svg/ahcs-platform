import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { PersistentDatabaseError } from '@/lib/db/mode';
import { assertUploadAllowedInEnvironment, ObjectPurpose } from '@/lib/kyc/object-storage';
import { uploadKycEncryptedFile } from '@/lib/kyc/service';

export const dynamic = 'force-dynamic';

// Strict multipart payload envelope cap (6 MB) checked BEFORE calling request.formData()
const MAX_REQUEST_BYTES = 6 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    // 1. Authenticate FIRST
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    // 2. Enforce environment/fixture/allowlist BEFORE reading multipart body!
    const identifier = auth.user.mobileNumber || auth.user.email || null;
    assertUploadAllowedInEnvironment(identifier);

    // 3. Enforce Content-Length ceiling BEFORE calling request.formData()
    const contentLength = Number(request.headers.get('content-length') || '0');
    if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Upload request exceeds maximum allowed size of 6 MB.' },
        { status: 413 }
      );
    }

    const formData = await request.formData();
    const purposeRaw = String(formData.get('purpose') || '');
    if (purposeRaw !== 'IDENTITY_DOC' && purposeRaw !== 'PORTRAIT_PHOTO') {
      return NextResponse.json(
        { success: false, error: 'Invalid upload purpose. Expected IDENTITY_DOC or PORTRAIT_PHOTO.' },
        { status: 400 }
      );
    }

    const file = formData.get('file');
    if (!file || typeof file === 'string' || typeof (file as Blob).arrayBuffer !== 'function') {
      return NextResponse.json({ success: false, error: 'A file upload is required.' }, { status: 400 });
    }

    const blob = file as Blob;
    const buffer = Buffer.from(await blob.arrayBuffer());
    const captureSource = formData.get('captureSource') === 'CAMERA' ? 'CAMERA' : 'UPLOAD';

    const draft = await uploadKycEncryptedFile({
      userId: auth.user.id,
      accountIdentifier: identifier,
      purpose: purposeRaw as ObjectPurpose,
      buffer,
      declaredMime: blob.type || undefined,
      captureSource,
    });

    return NextResponse.json({
      success: true,
      draft,
      message:
        purposeRaw === 'PORTRAIT_PHOTO'
          ? 'Portrait encrypted and saved for manual human reviewer check (not biometric liveness).'
          : 'Identity proof encrypted and saved privately.',
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json({ success: false, error: 'Unable to process encrypted upload.' }, { status: 500 });
  }
}
