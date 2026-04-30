import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { createHttpError, handleApiError } from '@/lib/http';
import { updatePlacement, deletePlacement } from '@/lib/services/placements';

interface Params { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, { params }: Params) {
    try {
        const session = await getSession(request);
        const { id } = await params;
        const placementId = Number(id);
        if (!placementId) throw createHttpError(400, 'Invalid placement id.');

        const body = await request.json();
        const placement = await updatePlacement(session.storeHash, placementId, body);
        return NextResponse.json(placement);
    } catch (err) {
        return handleApiError(err);
    }
}

export async function DELETE(request: NextRequest, { params }: Params) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Missing access token.');

        const { id } = await params;
        const placementId = Number(id);
        if (!placementId) throw createHttpError(400, 'Invalid placement id.');

        await deletePlacement(session.storeHash, placementId, session.accessToken);
        return new NextResponse(null, { status: 204 });
    } catch (err) {
        return handleApiError(err);
    }
}
