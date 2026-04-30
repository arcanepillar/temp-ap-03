import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError, parsePositiveInteger } from '@/lib/http';
import { assertPlanCoversChannel } from '@/lib/services/channel-access';
import { getPageSnapshot } from '@/lib/services/bigcommerce-content';
import { filterGlobalRegions } from '@/lib/services/duplication';

/**
 * Returns a page-widgets snapshot with `--global` regions removed from the editable
 * payload and reported separately for display-only badges.
 */
export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const sp = request.nextUrl.searchParams;
        const templateFile = sp.get('template_file');
        const channelId = sp.get('channel_id');
        const entityId = sp.get('entity_id');

        if (!templateFile) throw createHttpError(400, 'template_file is required.');
        if (!channelId)    throw createHttpError(400, 'channel_id is required.');
        const parsedChannelId = parsePositiveInteger(channelId, 'channel_id');

        await assertPlanCoversChannel(session.accessToken, session.storeHash, parsedChannelId);
        const snapshot = await getPageSnapshot(session.accessToken, session.storeHash, {
            channelId: parsedChannelId,
            templateFile,
            entityId: entityId ?? null,
        });

        const filtered = filterGlobalRegions(snapshot);
        return NextResponse.json(filtered);
    } catch (error) {
        return errorResponse(error);
    }
}
