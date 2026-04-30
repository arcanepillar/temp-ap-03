import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { abandonBillingChange, getPendingBillingChangeForStore, updatePlanBillingState } from '@/lib/db';
import { createHttpError, errorResponse } from '@/lib/http';

/**
 * Abandons a scheduled downgrade or channel-removal so the merchant can re-schedule
 * to a different tier or keep the current plan. Only affects pending_effective_date
 * changes — pending_checkout rows must be cleared via /api/billing/clear-pending-checkout.
 */
export async function POST(request: NextRequest) {
    try {
        const session = await getSession(request);
        const pendingChange = await getPendingBillingChangeForStore(session.storeHash);

        if (!pendingChange || pendingChange.status !== 'pending_effective_date') {
            throw createHttpError(409, 'There is no scheduled change to cancel.');
        }

        await abandonBillingChange(
            pendingChange.id,
            'Cancelled by merchant before the scheduled effective date.',
        );

        // Clear the scheduled period-end date so the plan no longer shows a pending change
        // date. The subscription's actual currentPeriodEnd is not affected.
        await updatePlanBillingState(session.storeHash, {
            cancelScheduledAt: null,
        });

        return NextResponse.json({
            cancelled: true,
            changeId: pendingChange.id,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
