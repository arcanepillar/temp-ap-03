import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError, parsePositiveInteger } from '@/lib/http';
import { assertPlanCoversChannel } from '@/lib/services/channel-access';
import { listPages, createPage } from '@/lib/services/bigcommerce-content';
import type { CreatePageData } from '@/types';

/**
 * Lists destination/source pages for the active channel.
 */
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

/**
 * Creates a destination page from the client-provided form payload. Validation stays
 * narrow here because BigCommerce owns the deeper page-shape rules.
 */
export async function POST(request: NextRequest) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const body = await request.json() as Partial<CreatePageData>;
        const { type, name, url, is_visible, channel_id } = body;
        const channelId = parsePositiveInteger(channel_id, 'channel_id');

        if (!name)       throw createHttpError(400, 'name is required.');
        if (!url)        throw createHttpError(400, 'url is required.');

        await assertPlanCoversChannel(session.accessToken, session.storeHash, channelId);
        const page = await createPage(session.accessToken, session.storeHash, {
            type: type ?? 'page',
            name,
            url,
            is_visible: is_visible ?? true,
            channel_id: channelId,
        });

        return NextResponse.json({ data: page }, { status: 201 });
    } catch (error) {
        return errorResponse(error);
    }
}
