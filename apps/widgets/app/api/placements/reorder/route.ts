import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { createHttpError, handleApiError } from '@/lib/http';
import { reorderPlacements } from '@/lib/services/placements';

export async function PATCH(request: NextRequest) {
    try {
        const session = await getSession(request);
        const { orderedIds } = await request.json();

        if (!Array.isArray(orderedIds) || orderedIds.some((id) => typeof id !== 'number')) {
            throw createHttpError(400, 'orderedIds must be an array of numbers.');
        }

        await reorderPlacements(session.storeHash, orderedIds);
        return new NextResponse(null, { status: 204 });
    } catch (err) {
        return handleApiError(err);
    }
}
