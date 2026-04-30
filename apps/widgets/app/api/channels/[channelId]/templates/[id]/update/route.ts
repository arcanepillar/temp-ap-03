import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError, parsePositiveInteger } from '@/lib/http';
import { updateStoreWidgetTemplate } from '@/lib/services/channel-templates';

type Params = { params: Promise<{ channelId: string; id: string }> };

export async function POST(request: NextRequest, { params }: Params) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const { channelId, id } = await params;
        const body = await request.json().catch(() => ({})) as { createNewVersion?: unknown };
        const storeTemplate = await updateStoreWidgetTemplate(
            session.storeHash,
            parsePositiveInteger(channelId, 'channelId'),
            parsePositiveInteger(id, 'id'),
            session.accessToken,
            { createNewVersion: body.createNewVersion === true },
        );

        return NextResponse.json(storeTemplate);
    } catch (error) {
        return errorResponse(error);
    }
}
