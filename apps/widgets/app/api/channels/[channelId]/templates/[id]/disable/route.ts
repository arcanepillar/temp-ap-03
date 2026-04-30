import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError } from '@/lib/http';
import { disableTemplate } from '@/lib/services/channel-templates';

type Params = { params: Promise<{ channelId: string; id: string }> };

export async function POST(request: NextRequest, { params }: Params) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const { channelId, id } = await params;
        const channelTemplate = await disableTemplate(
            session.storeHash,
            Number(channelId),
            Number(id),
            session.accessToken,
        );
        return NextResponse.json(channelTemplate);
    } catch (error) {
        return errorResponse(error);
    }
}
