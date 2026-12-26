import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/store';
import { ProviderCategory } from '@/lib/db/types';
import { deduplicateProviders } from '@/lib/verification/helpers';
import { isStagingMode } from '@/lib/staging';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category') || undefined;
    const query = searchParams.get('query') || searchParams.get('q') || undefined;
    const city = searchParams.get('city') || undefined;
    const status = searchParams.get('status') || 'VERIFIED';
    const emergencyParam = searchParams.get('emergency24x7');
    const emergency24x7 = emergencyParam !== null ? emergencyParam === 'true' : undefined;
    const speciality = searchParams.get('speciality') || undefined;
    const partnerTier = searchParams.get('partnerTier') || undefined;

    // Never expose unverified local seed/demo facilities as verified partners in production
    // unless backed by a live PostgreSQL database or explicit staging opt-in.
    if (
      process.env.NODE_ENV === 'production' &&
      !process.env.DATABASE_URL &&
      !isStagingMode() &&
      process.env.ALLOW_DEMO_DIRECTORY !== 'true' &&
      status === 'VERIFIED'
    ) {
      return NextResponse.json({
        success: true,
        count: 0,
        providers: [],
        notice: 'Network enrollment is in progress. Verified partner facilities will appear here once licensing review is completed.',
      });
    }

    const raw = db.listProviders({ category, query, city, status, emergency24x7, speciality, partnerTier });
    const providers = deduplicateProviders(raw);

    return NextResponse.json({
      success: true,
      count: providers.length,
      providers,
    });
  } catch (error) {
    console.error('[PROVIDERS_GET_ERROR]', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ error: 'Failed to fetch providers' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      name,
      category,
      registrationNumber,
      medicalCouncil,
      address,
      city,
      state,
      pinCode,
      phone,
      email,
      services,
      operatingHours,
    } = body;

    if (!name || !category || !registrationNumber || !medicalCouncil || !phone || !email || !city) {
      return NextResponse.json(
        {
          error:
            'Missing required fields: name, category, registrationNumber, medicalCouncil, phone, email, and city are mandatory',
        },
        { status: 400 }
      );
    }

    const existing = db.findProviderByRegistration(registrationNumber);
    if (existing) {
      return NextResponse.json(
        {
          error: `A healthcare provider is already registered with registration number ${registrationNumber}`,
        },
        { status: 409 }
      );
    }

    const newProvider = db.createProvider({
      name: name.trim(),
      category: category as ProviderCategory,
      registrationNumber: registrationNumber.trim(),
      medicalCouncil: medicalCouncil.trim(),
      address: address || '',
      city: city.trim(),
      state: state || 'Karnataka',
      pinCode: pinCode || '',
      phone: phone.trim(),
      email: email.trim(),
      services: Array.isArray(services) && services.length > 0 ? services : ['General Healthcare Consultation'],
      partnerTier: 'STANDARD',
      operatingHours: operatingHours || '09:00 AM - 08:00 PM',
      status: 'PENDING_VERIFICATION',
      verifiedAt: null,
      verifiedByOfficerId: null,
    });

    try {
      db.logAudit({
        actorId: null,
        actorRole: 'HEALTHCARE_PROVIDER_APPLICANT',
        action: 'PROVIDER_REGISTRATION_SUBMITTED',
        targetResource: 'providers',
        targetId: newProvider.id,
        ipAddress: request.headers.get('x-forwarded-for') || null,
        userAgent: request.headers.get('user-agent') || null,
        metadata: {
          providerId: newProvider.id,
          name: newProvider.name,
          category: newProvider.category,
          registrationNumber: newProvider.registrationNumber,
        },
      });
    } catch {
      // Non-blocking audit log
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Provider registration submitted for verification review.',
        provider: newProvider,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('[PROVIDERS_POST_ERROR]', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ error: 'Failed to submit provider registration' }, { status: 500 });
  }
}
