import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';

/**
 * Idempotent PostgreSQL Staging Seed Script
 * Strictly refuses to run against production or unconfirmed databases.
 */
function assertSafeStagingEnvironment() {
  if (process.env.VERCEL_ENV === 'production') {
    throw new Error('REFUSED: Staging seed script must NEVER run in Vercel production.');
  }

  if (process.env.NODE_ENV === 'production' && process.env.AHCS_STAGING_MODE !== 'true') {
    throw new Error('REFUSED: NODE_ENV=production requires explicit AHCS_STAGING_MODE=true.');
  }

  const dbUrl = process.env.DATABASE_URL?.trim();
  if (!dbUrl) {
    throw new Error('ERROR: DATABASE_URL is required to seed the isolated staging PostgreSQL database.');
  }

  // Heuristic guard against accidentally pointing at a live/prod DB URL
  let parsed;
  try {
    parsed = new URL(dbUrl);
  } catch {
    throw new Error('ERROR: DATABASE_URL is not a valid URL.');
  }

  const dbName = (parsed.pathname || '').replace(/^\//, '').toLowerCase();
  const host = parsed.hostname.toLowerCase();
  const looksProduction =
    dbName.includes('prod') ||
    host.includes('prod') ||
    host === 'ahcs.in' ||
    dbName === 'ahcs_production';

  if (looksProduction) {
    throw new Error(`REFUSED: DATABASE_URL target (${host}/${dbName}) looks like a production database.`);
  }

  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (!isLocal && process.env.AHCS_CONFIRM_STAGING_DB !== 'YES_ISOLATED_STAGING') {
    throw new Error(
      'REFUSED: Remote DATABASE_URL requires explicit AHCS_CONFIRM_STAGING_DB=YES_ISOLATED_STAGING confirmation.'
    );
  }
}

assertSafeStagingEnvironment();

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding isolated AHCS staging PostgreSQL database...');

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

  // Synthetic Verification Officer A (+919000000901)
  const officer = await prisma.user.upsert({
    where: { phone: '+919000000901' },
    update: { isActive: true, phoneVerifiedAt: new Date() },
    create: {
      phone: '+919000000901',
      email: 'officer.staging@ahcs.invalid',
      emailVerifiedAt: new Date(),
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

  // Synthetic Verification Officer B (+919000000902) for reviewer-isolation testing
  const officerB = await prisma.user.upsert({
    where: { phone: '+919000000902' },
    update: { isActive: true, phoneVerifiedAt: new Date() },
    create: {
      phone: '+919000000902',
      email: 'officer2.staging@ahcs.invalid',
      emailVerifiedAt: new Date(),
      phoneVerifiedAt: new Date(),
      isActive: true,
    },
  });

  const existingOfficerBRole = await prisma.userRole.findFirst({
    where: { userId: officerB.id, role: 'VERIFICATION_OFFICER', revokedAt: null },
  });
  if (!existingOfficerBRole) {
    await prisma.userRole.create({
      data: {
        userId: officerB.id,
        role: 'VERIFICATION_OFFICER',
        organizationId: org.id,
      },
    });
  }

  // Synthetic Applicant (+919000000101)
  const applicant = await prisma.user.upsert({
    where: { phone: '+919000000101' },
    update: { isActive: true, phoneVerifiedAt: new Date() },
    create: {
      phone: '+919000000101',
      email: 'applicant.staging@ahcs.invalid',
      emailVerifiedAt: new Date(),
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
      emergencyContactRelation: 'Sister',
    },
  });

  const existingDoc = await prisma.identityDocument.findFirst({
    where: { profileId: profile.id },
  });
  if (!existingDoc) {
    const docHash = crypto
      .createHash('sha256')
      .update('staging-synthetic-doc-0001')
      .digest('hex');
    await prisma.identityDocument.create({
      data: {
        profileId: profile.id,
        docType: 'PAN_CARD',
        documentNumberMasked: 'XXXX-XXXX-0101',
        documentNumberHash: docHash,
        storagePath: 'staging-synthetic/applicant-demo-doc.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 0,
        status: 'PENDING',
      },
    });
  }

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
    console.error('Staging seed failed:', err?.message || err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
