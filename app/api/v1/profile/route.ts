import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth/sessions';
import { db } from '@/lib/db/store';
import { isPersistentDbMode, PersistentDatabaseError } from '@/lib/db/mode';
import { pgGetFullMemberState, pgUpsertProfile } from '@/lib/db/pg-workflow';

export async function POST(request: Request) {
  try {
    const auth = await getCurrentUser();
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Authentication required to update profile.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const {
      fullName,
      dateOfBirth,
      gender,
      bloodGroup,
      addressLine1,
      district,
      stateProvince,
      pinCode,
      emergencyContactName,
      emergencyContactPhone,
      emergencyContactRelation,
    } = body;

    if (!fullName || !dateOfBirth || !district || !emergencyContactName || !emergencyContactPhone) {
      return NextResponse.json(
        { success: false, error: 'Required profile fields are missing' },
        { status: 400 }
      );
    }

    const ipAddress = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    const userAgent = request.headers.get('user-agent') || null;

    if (isPersistentDbMode()) {
      await pgUpsertProfile(auth.user.id, {
        fullName,
        dateOfBirth,
        gender: gender || 'PREFER_NOT_TO_SAY',
        bloodGroup: bloodGroup || null,
        addressLine1: addressLine1 || '',
        district,
        stateProvince: stateProvince || 'Karnataka',
        pinCode: pinCode || '',
        emergencyContactName,
        emergencyContactPhone,
        emergencyContactRelation: emergencyContactRelation || null,
        ipAddress,
        userAgent,
      });

      const state = await pgGetFullMemberState(auth.user.id);
      return NextResponse.json({
        success: true,
        profile: state?.profile || null,
        accountState: state?.account.state || 'PROFILE_COMPLETED',
      });
    }

    // Explicit local synthetic demo mode only
    const account = db.findAccountByUserId(auth.user.id);
    if (!account) {
      return NextResponse.json(
        { success: false, error: 'Account not found for authenticated user' },
        { status: 404 }
      );
    }

    const profile = db.upsertProfile({
      accountId: account.id,
      fullName: fullName.trim(),
      dateOfBirth,
      gender: gender || 'PREFER_NOT_TO_SAY',
      bloodGroup: bloodGroup || 'UNKNOWN',
      bloodGroupSource: 'USER_DECLARED',
      addressLine1: addressLine1 || '',
      district: district.trim(),
      stateProvince: stateProvince || 'Karnataka',
      pinCode: pinCode || '',
      countryCode: 'IN',
      emergencyContactName: emergencyContactName.trim(),
      emergencyContactPhone: emergencyContactPhone.trim(),
      emergencyContactRelation: emergencyContactRelation || 'Contact',
    });

    if (account.state === 'REGISTERED') {
      db.updateAccountState(account.id, 'PROFILE_COMPLETED');
    }

    db.upsertEmergencyProfile({
      accountId: account.id,
      isActive: true,
      allergies: body.allergies || ['None declared'],
      criticalConditions: body.criticalConditions || [],
      currentMedications: body.currentMedications || [],
      organDonor: Boolean(body.organDonor),
      preferredHospital: body.preferredHospital || null,
    });

    db.logAudit({
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: 'PROFILE_UPDATED',
      targetResource: 'PROFILE',
      targetId: profile.id,
      ipAddress,
      userAgent,
      metadata: { bloodGroupSource: 'USER_DECLARED' },
    });

    return NextResponse.json({
      success: true,
      profile,
      accountState: account.state,
    });
  } catch (err: any) {
    if (err instanceof PersistentDatabaseError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    console.error('[PROFILE_UPDATE_ERROR]', err?.message || 'Unexpected error');
    return NextResponse.json(
      { success: false, error: 'Unable to update profile right now.' },
      { status: 500 }
    );
  }
}
