import { NextRequest, NextResponse } from 'next/server';
import { prisma as basePrisma } from '@/lib/db/prisma';
import { getCurrentUser } from '@/lib/auth/sessions';
import { db } from '@/lib/db/store';

const prisma = basePrisma as any;

export const dynamic = 'force-dynamic';

export async function GET(_req: NextRequest) {
  try {
    const auth = await getCurrentUser();
    const sessionUser = auth?.user;
    if (
      !sessionUser ||
      (sessionUser.role !== 'VERIFICATION_OFFICER' &&
        sessionUser.role !== 'ADMIN' &&
        sessionUser.role !== 'SUPER_ADMIN')
    ) {
      return NextResponse.json(
        { error: 'Unauthorized: Admin or Officer access required' },
        { status: 403 }
      );
    }

    // Use real PostgreSQL counts when DATABASE_URL is configured (aligned to prisma/schema.prisma)
    if (process.env.DATABASE_URL) {
      try {
        const [
          totalUsers,
          verifiedClientIds,
          totalProviders,
          verifiedProviders,
          mobileMedicalRequests,
          homeCareRequests,
          appointmentsCount,
          recentMobile,
          recentHomeCare,
        ] = await Promise.all([
          prisma.user.count(),
          prisma.clientId.count({ where: { status: { in: ['ACTIVE', 'VERIFIED'] } } }),
          prisma.provider.count(),
          prisma.provider.count({ where: { status: 'VERIFIED' } }),
          prisma.mobileMedicalRequest.count(),
          prisma.homeCareRequest.count(),
          prisma.appointment.count(),
          prisma.mobileMedicalRequest.findMany({ take: 10, orderBy: { createdAt: 'desc' } }),
          prisma.homeCareRequest.findMany({ take: 10, orderBy: { createdAt: 'desc' } }),
        ]);

        const activeCards = await prisma.cardToken.count({ where: { isRevoked: false } });

        return NextResponse.json({
          success: true,
          source: 'postgresql',
          stats: {
            totalUsers,
            totalAccounts: totalUsers,
            verifiedClientIds,
            activeCards,
            activeEmergencyProfiles: 0,
            totalProviders,
            verifiedProviders,
            mobileMedicalRequests,
            homeCareRequests,
            openSupportTickets: 0,
            appointmentsCount,
          },
          recentMobile,
          recentHomeCare,
          recentTickets: [],
        });
      } catch (pgErr: any) {
        console.warn('[ADMIN_STATS_PG_FALLBACK]', pgErr?.message || 'DB query failed');
      }
    }

    // Fallback to isolated store counts (staging preview / local dev)
    const pendingQueue = db.getPendingVerificationQueue();
    const allProviders = db.listProviders({ status: undefined });
    const verifiedProviders = allProviders.filter((p) => p.status === 'VERIFIED').length;

    return NextResponse.json({
      success: true,
      source: 'staging_store',
      notice: process.env.DATABASE_URL
        ? 'Live PostgreSQL query unavailable; showing fallback counts.'
        : 'PostgreSQL DATABASE_URL is not configured in this environment. Counts reflect isolated staging data only.',
      stats: {
        totalUsers: db.getAllProfiles().length,
        totalAccounts: db.getAllProfiles().length,
        verifiedClientIds: 0,
        activeCards: 0,
        activeEmergencyProfiles: 0,
        totalProviders: allProviders.length,
        verifiedProviders,
        pendingVerifications: pendingQueue.length,
        mobileMedicalRequests: 0,
        homeCareRequests: 0,
        openSupportTickets: 0,
        appointmentsCount: 0,
      },
      recentMobile: [],
      recentHomeCare: [],
      recentTickets: [],
    });
  } catch (error: any) {
    console.error('[ADMIN_STATS_ERROR]', error?.message || 'Unknown error');
    return NextResponse.json(
      { error: 'Failed to load administrative statistics' },
      { status: 500 }
    );
  }
}
