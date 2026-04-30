import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError, parsePositiveInteger } from '@/lib/http';
import { assertPlanCoversChannel } from '@/lib/services/channel-access';
import { listPages } from '@/lib/services/bigcommerce-content';

export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const channelId = request.nextUrl.searchParams.get('channel_id');
        if (!channelId) throw createHttpError(400, 'channel_id is required.');
        const parsedChannelId = parsePositiveInteger(channelId, 'channel_id');

        await assertPlanCoversChannel(session.accessToken, session.storeHash, parsedChannelId);
        const pages = await listPages(session.accessToken, session.storeHash, parsedChannelId);
        return NextResponse.json({ data: pages });
    } catch (error) {
        return errorResponse(error);
    }
}
