import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { getOrCreatePlan } from '@/lib/db';

/**
 * Returns the normalized plan payload consumed throughout the client. The route always
 * goes through `getSession()` so plan visibility stays scoped to the current store user.
 */
export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        const plan = await getOrCreatePlan(session.storeHash);

        const limit = plan.tier === 'free' ? 5 : Infinity;
        const remaining = plan.tier === 'free'
            ? Math.max(0, limit - plan.duplicateCount)
            : Infinity;

        return NextResponse.json({
            tier: plan.tier,
            duplicateCount: plan.duplicateCount,
            limit,
            remaining,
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
