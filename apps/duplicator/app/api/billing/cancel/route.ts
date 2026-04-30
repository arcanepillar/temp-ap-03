import { randomUUID } from 'node:crypto';
import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import {
    completeBillingChange,
    createBillingChange,
    getOrCreatePlan,
    getPendingBillingChangeForStore,
    updatePlanBillingState,
} from '@/lib/db';
import { createHttpError, errorResponse } from '@/lib/http';
import { bigcommerceBillingClient } from '@/lib/services/billing/bigcommerce';

/**
 * Cancels the current Unified Billing subscription. BigCommerce keeps paid access until
 * the current period end for regular subscriptions, and cancels trials immediately.
 */
export async function POST(request: NextRequest) {
    try {
        const session = await getSession(request);
        const [plan, pendingChange] = await Promise.all([
            getOrCreatePlan(session.storeHash),
            getPendingBillingChangeForStore(session.storeHash),
        ]);

        if (pendingChange) {
            throw createHttpError(409, 'A billing change is already pending for this store.');
        }

        if (!plan.subscriptionId) {
            throw createHttpError(409, 'This store does not have an active subscription to cancel.');
        }

        const result = await bigcommerceBillingClient.cancelSubscription(plan.subscriptionId);
        const cancelledAt = new Date(result.cancelledAt);
        const change = await createBillingChange({
            effectiveAt: cancelledAt,
            kind: 'cancel',
            quotedAmount: 0,
            redirectNonce: randomUUID(),
            status: cancelledAt.getTime() <= Date.now() ? 'completed' : 'pending_effective_date',
            storeHash: session.storeHash,
            targetChannelIds: [],
            targetSubscriptionId: result.subscriptionId,
            targetTier: 'free',
        });

        // BigCommerce returns the effective cancellation timestamp. Trial/immediate cancels
        // can collapse the plan now; normal paid cancellations stay pending until period end.
        if (cancelledAt.getTime() <= Date.now()) {
            await updatePlanBillingState(session.storeHash, {
                activatedChannelIds: [],
                billingStatus: 'cancelled',
                cancelScheduledAt: null,
                channelCount: 1,
                currentPeriodEnd: cancelledAt,
                subscriptionId: result.subscriptionId,
                tier: 'free',
            });
            await completeBillingChange(change.id);
        } else {
            await updatePlanBillingState(session.storeHash, {
                cancelScheduledAt: cancelledAt,
                currentPeriodEnd: cancelledAt,
            });
        }

        return NextResponse.json({
            cancelledAt: cancelledAt.toISOString(),
            subscriptionId: result.subscriptionId,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
