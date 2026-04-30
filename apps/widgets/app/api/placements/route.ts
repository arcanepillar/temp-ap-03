import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { createHttpError, handleApiError } from '@/lib/http';
import { assertPlanCoversChannel } from '@/lib/services/channel-access';
import { listPlacements, createPlacement } from '@/lib/services/placements';

export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        const { searchParams } = new URL(request.url);
        const channelId = Number(searchParams.get('channel_id'));
        const pageTemplate = searchParams.get('page_template') ?? undefined;

        if (!channelId) throw createHttpError(400, 'channel_id is required.');

        if (!session.accessToken) throw createHttpError(401, 'Missing access token.');
        await assertPlanCoversChannel(session.accessToken, session.storeHash, channelId);

        const placements = await listPlacements(session.storeHash, channelId, pageTemplate);
        return NextResponse.json(placements);
    } catch (err) {
        return handleApiError(err);
    }
}

export async function POST(request: NextRequest) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Missing access token.');

        const body = await request.json();
        const { channelId, pageTemplate, entityId, regionName, sortOrder, label, overrideJson, widgetConfigId, merchantWidgetTemplateId } = body;

        if (!channelId || !pageTemplate || !regionName) {
            throw createHttpError(400, 'channelId, pageTemplate, and regionName are required.');
        }

        await assertPlanCoversChannel(session.accessToken, session.storeHash, channelId);

        const placement = await createPlacement(session.storeHash, session.accessToken, {
            channelId,
            pageTemplate,
            entityId,
            regionName,
            sortOrder,
            label,
            overrideJson,
            widgetConfigId,
            merchantWidgetTemplateId,
        });

        return NextResponse.json(placement, { status: 201 });
    } catch (err) {
        return handleApiError(err);
    }
}
