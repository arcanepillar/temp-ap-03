import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, parsePositiveInteger } from '@/lib/http';
import { getOrCreatePlan } from '@/lib/db';
import { listTemplatesForChannel } from '@/lib/services/channel-templates';

/**
 * Returns all active admin templates visible to this store's plan tier, annotated
 * with enabled state for the requested channel.
 */
export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        const channelIdParam = request.nextUrl.searchParams.get('channel_id');
        const channelId = channelIdParam
            ? parsePositiveInteger(channelIdParam, 'channel_id')
            : 1;

        const plan = await getOrCreatePlan(session.storeHash);
        const templates = await listTemplatesForChannel(session.storeHash, channelId, plan.tier);

        return NextResponse.json(templates);
    } catch (error) {
        return errorResponse(error);
    }
}
