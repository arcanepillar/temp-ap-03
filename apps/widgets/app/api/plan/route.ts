import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { getOrCreatePlan } from '@/lib/db';

export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        const plan = await getOrCreatePlan(session.storeHash);

        return NextResponse.json({
            storeHash: session.storeHash,
            isAdmin: Boolean(process.env.ADMIN_STORE_HASH && session.storeHash === process.env.ADMIN_STORE_HASH),
            tier: plan.tier,
            channelCount: plan.channelCount,
            lockedChannelId: plan.lockedChannelId ?? null,
            activatedChannelIds: plan.activatedChannelIds,
            billingStatus: plan.billingStatus,
            cancelScheduledAt: plan.cancelScheduledAt,
            currentPeriodEnd: plan.currentPeriodEnd,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
