import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { abandonBillingChange, getPendingBillingChangeForStore } from '@/lib/db';
import { createHttpError, errorResponse } from '@/lib/http';

/**
 * Allows the merchant to clear a stalled hosted checkout so a new billing change can start.
 * Scheduled period-end changes use a different lifecycle and are intentionally not cleared here.
 */
export async function POST(request: NextRequest) {
    try {
        const session = await getSession(request);
        const pendingChange = await getPendingBillingChangeForStore(session.storeHash);

        if (!pendingChange || pendingChange.status !== 'pending_checkout') {
            throw createHttpError(409, 'There is no pending checkout to clear.');
        }

        await abandonBillingChange(
            pendingChange.id,
            'Cleared manually by merchant after a stalled checkout.',
        );

        return NextResponse.json({
            changeId: pendingChange.id,
            cleared: true,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
