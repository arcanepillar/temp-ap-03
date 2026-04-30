import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse, createHttpError } from '@/lib/http';
import { listChannels } from '@/lib/services/bigcommerce-content';

/**
 * Lists the current store's available channels for the client selector.
 */
export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        if (!session.accessToken) throw createHttpError(401, 'Store has no access token.');

        const channels = await listChannels(session.accessToken, session.storeHash);
        return NextResponse.json({ data: channels });
    } catch (error) {
        return errorResponse(error);
    }
}
