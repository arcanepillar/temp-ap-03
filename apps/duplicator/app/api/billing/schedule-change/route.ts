import { randomUUID } from 'node:crypto';
import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import {
    abandonBillingChange,
    createBillingChange,
    getOrCreatePlan,
    getPendingBillingChangeForStore,
    updatePlanBillingState,
} from '@/lib/db';
import { createHttpError, errorResponse } from '@/lib/http';
import { normalizeChannelIds } from '@/lib/utils';
import { bigcommerceBillingClient } from '@/lib/services/billing/bigcommerce';
import { classifyBillingChange, quotePlan } from '@/lib/services/billing/billing-logic';
import { selectActiveSubscription, syncPlanFromSubscription } from '@/lib/services/billing/reconcile';
import type { PlanTier, ScheduleChangeRequestBody } from '@/types';

/**
 * Stores an end-of-cycle downgrade or channel-removal intent. The UI can surface the
 * scheduled date immediately, and a later confirmation flow can convert it into a
 * lower-price checkout once the current period ends.
 */
export async function POST(request: NextRequest) {
    try {
        const session = await getSession(request);
        const body = await request.json() as ScheduleChangeRequestBody;
        const tier = String(body?.tier ?? '') as PlanTier;
        const channelIds = normalizeChannelIds(Array.isArray(body?.channelIds) ? body.channelIds : []);

        if (tier === 'free') {
            throw createHttpError(409, 'Use /api/billing/cancel to return to the free plan.');
        }

        if (tier !== 'starter' && tier !== 'pro' && tier !== 'plus') {
            throw createHttpError(400, 'tier must be starter, pro, or plus.');
        }

        if (channelIds.length === 0) {
            throw createHttpError(400, 'channelIds must contain at least one channel.');
        }

        const [plan, pendingChange] = await Promise.all([
            getOrCreatePlan(session.storeHash),
            getPendingBillingChangeForStore(session.storeHash),
        ]);

        if (pendingChange?.status === 'pending_checkout') {
            throw createHttpError(409, 'A billing checkout is already pending. Clear it before scheduling a change.');
        }

        // A pending_effective_date (scheduled downgrade/channel removal) can be replaced
        // by abandoning it atomically here. This lets merchants re-schedule to a different
        // tier without having to cancel first.
        if (pendingChange?.status === 'pending_effective_date') {
            await abandonBillingChange(
                pendingChange.id,
                'Replaced by a new scheduled change.',
            );
        }

        const kind = classifyBillingChange(plan, tier, channelIds);

        if (kind !== 'downgrade' && kind !== 'remove_channels') {
            throw createHttpError(409, 'Only downgrades and channel removals can be scheduled.');
        }

        const subscriptions = await bigcommerceBillingClient.listSubscriptionsByStore(session.storeHash);
        const activeSubscription = selectActiveSubscription(subscriptions);

        if (!activeSubscription || activeSubscription.status !== 'ACTIVE') {
            throw createHttpError(409, 'No active paid subscription was found for this store.');
        }

        // Refresh local billing dates from the live subscription before we persist the
        // scheduled change. Webhooks can lag, and period-end scheduling depends on the
        // current subscription's actual billing boundary.
        await syncPlanFromSubscription(session.storeHash, activeSubscription);

        if (!activeSubscription.currentPeriodEnd) {
            throw createHttpError(409, 'The current billing period end is unavailable for this subscription.');
        }

        const effectiveAt = new Date(activeSubscription.currentPeriodEnd);
        const quote = quotePlan(tier, channelIds);
        const change = await createBillingChange({
            effectiveAt,
            kind,
            quotedAmount: quote.monthlyTotal,
            redirectNonce: randomUUID(),
            status: 'pending_effective_date',
            storeHash: session.storeHash,
            targetChannelIds: quote.channelIds,
            targetSubscriptionId: activeSubscription.id,
            targetTier: tier,
        });

        await updatePlanBillingState(session.storeHash, {
            currentPeriodEnd: effectiveAt,
        });

        return NextResponse.json({
            changeId: change.id,
            effectiveAt: effectiveAt.toISOString(),
            kind,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
