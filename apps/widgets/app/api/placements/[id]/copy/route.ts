import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { createHttpError, handleApiError } from '@/lib/http';
import { assertPlanCoversChannel } from '@/lib/services/channel-access';
import { copyPlacementToChannel } from '@/lib/services/placements';

interface Params { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, { params }: Params) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Missing access token.');

        const { id } = await params;
        const placementId = Number(id);
        if (!placementId) throw createHttpError(400, 'Invalid placement id.');

        const { targetChannelId } = await request.json();
        if (!targetChannelId) throw createHttpError(400, 'targetChannelId is required.');

        await assertPlanCoversChannel(session.accessToken, session.storeHash, targetChannelId);

        const placement = await copyPlacementToChannel(
            session.storeHash,
            placementId,
            targetChannelId,
            session.accessToken,
        );

        return NextResponse.json(placement, { status: 201 });
    } catch (err) {
        return handleApiError(err);
    }
}
