import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError, parsePositiveInteger } from '@/lib/http';
import { getOrCreatePlan, getRestorePoints } from '@/lib/db';
import { assertPlanCoversChannel } from '@/lib/services/channel-access';

/**
 * Lists restore points for the current store scoped to a channel. Excludes
 * regionsJson from the payload — the apply route fetches that on demand.
 * Gated to Starter and above; free plan merchants cannot access history.
 */
export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) {
            throw createHttpError(401, 'Store has no access token.');
        }

        const plan = await getOrCreatePlan(session.storeHash);
        if (plan.tier === 'free') {
            throw createHttpError(403, 'Restore points require the Starter plan or above.');
        }

        const channelId = parsePositiveInteger(
            request.nextUrl.searchParams.get('channelId') ?? '1',
            'channelId',
        );

        await assertPlanCoversChannel(session.accessToken, session.storeHash, channelId, plan);
        const points = await getRestorePoints(session.storeHash, channelId);
        return NextResponse.json({ data: points });
    } catch (error) {
        return errorResponse(error);
    }
}
