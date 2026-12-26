import { PrismaClient } from '@prisma/client';

/**
 * Idempotent PostgreSQL Staging Seed Script
 * Populates ONLY synthetic, clearly labeled [STAGING DEMO] records.
 * Strictly refuses to run in production (`VERCEL_ENV === 'production'`).
 */
if (process.env.VERCEL_ENV === 'production') {
  console.error('REFUSED: Staging seed script must NEVER run in production.');
  process.exit(1);
}

if (!process.env.DATABASE_URL) {
  console.error('ERROR: DATABASE_URL is required to seed the staging PostgreSQL database.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding isolated AHCS staging PostgreSQL database...');

  // 1. Organization (Verification Center)
  const org = await prisma.organization.upsert({
    where: { code: 'AHCS-STG-VC01' },
    update: {},
    create: {
      name: '[STAGING DEMO] AHCS Verification Center',
      code: 'AHCS-STG-VC01',
      facilityType: 'VerificationCenter',
      address: 'Synthetic Test Address, Sector 0',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
      isActive: true,
    },
  });

  // 2. Synthetic Verification Officer (+919000000901)
  const officer = await prisma.user.upsert({
    where: { phone: '+919000000901' },
    update: { isActive: true, phoneVerifiedAt: new Date() },
    create: {
      phone: '+919000000901',
      phoneVerifiedAt: new Date(),
      isActive: true,
    },
  });

  const existingOfficerRole = await prisma.userRole.findFirst({
    where: { userId: officer.id, role: 'VERIFICATION_OFFICER', revokedAt: null },
  });
  if (!existingOfficerRole) {
    await prisma.userRole.create({
      data: {
        userId: officer.id,
        role: 'VERIFICATION_OFFICER',
        organizationId: org.id,
      },
    });
  }

  // 3. Synthetic Applicant (+919000000101)
  const applicant = await prisma.user.upsert({
    where: { phone: '+919000000101' },
    update: { isActive: true, phoneVerifiedAt: new Date() },
    create: {
      phone: '+919000000101',
      phoneVerifiedAt: new Date(),
      isActive: true,
    },
  });

  const existingCitizenRole = await prisma.userRole.findFirst({
    where: { userId: applicant.id, role: 'CITIZEN', revokedAt: null },
  });
  if (!existingCitizenRole) {
    await prisma.userRole.create({
      data: {
        userId: applicant.id,
        role: 'CITIZEN',
      },
    });
  }

  const profile = await prisma.profile.upsert({
    where: { userId: applicant.id },
    update: {},
    create: {
      userId: applicant.id,
      fullName: 'Aarav Demo Applicant',
      dateOfBirth: new Date('1994-06-15'),
      gender: 'MALE',
      bloodGroup: 'O_POS',
      bloodGroupVerified: false,
      addressLine1: '101 Synthetic Test Lane (DEMO)',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
      emergencyContactName: 'Priya Demo Contact',
      emergencyContactPhone: '+919000000102',
    },
  });

  await prisma.verificationCase.upsert({
    where: { profileId: profile.id },
    update: {},
    create: {
      profileId: profile.id,
      assignedOfficerId: officer.id,
      status: 'UNASSIGNED',
      notes: '[STAGING DEMO] Synthetic verification case ready for QA review.',
    },
  });

  // 4. Two distinct [STAGING DEMO] Healthcare Facilities (no duplicates)
  await prisma.provider.upsert({
    where: { registrationNumber: 'STG-KA-CLN-0001' },
    update: {},
    create: {
      name: '[STAGING DEMO] Northgate Primary Clinic',
      category: 'CLINIC',
      registrationNumber: 'STG-KA-CLN-0001',
      medicalCouncil: 'Karnataka Medical Council (Synthetic)',
      address: '12 Demo Boulevard',
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560001',
      phone: '+910000000201',
      email: 'clinic.staging@ahcs.invalid',
      services: ['Primary Consultation', 'Preventive Screening'],
      partnerTier: 'STANDARD',
      status: 'VERIFIED',
      verifiedAt: new Date(),
    },
  });

  await prisma.provider.upsert({
    where: { registrationNumber: 'STG-MH-LAB-0002' },
    update: {},
    create: {
      name: '[STAGING DEMO] Harborview Diagnostic Lab',
      category: 'LAB',
      registrationNumber: 'STG-MH-LAB-0002',
      medicalCouncil: 'Maharashtra Council (Synthetic)',
      address: '45 Demo Harbor Road',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400001',
      phone: '+910000000202',
      email: 'lab.staging@ahcs.invalid',
      services: ['Blood Panel', 'Preventive Diagnostics'],
      partnerTier: 'STANDARD',
      status: 'VERIFIED',
      verifiedAt: new Date(),
    },
  });

  // 5. Draft Membership Plans (unpriced pending owner approval)
  const plans = [
    { code: 'AHCS-PLAN-ESSENTIAL', name: 'Essential (Draft)', tier: 'INDIVIDUAL', pricePaise: 0, durationMonths: 12 },
    { code: 'AHCS-PLAN-FAMILY', name: 'Family (Draft)', tier: 'FAMILY', pricePaise: 0, durationMonths: 12 },
    { code: 'AHCS-PLAN-CORPORATE', name: 'Corporate (Draft)', tier: 'CORPORATE', pricePaise: 0, durationMonths: 12 },
  ];
  for (const plan of plans) {
    await prisma.membershipPlan.upsert({
      where: { code: plan.code },
      update: {},
      create: {
        ...plan,
        description: 'Pricing and benefits pending owner approval. Not active for live billing.',
        isActive: false,
      },
    });
  }

  console.log('Staging PostgreSQL seed completed cleanly (idempotent).');
}

main()
  .catch((err) => {
    console.error('Staging seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
