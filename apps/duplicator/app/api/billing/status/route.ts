import { type NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { errorResponse } from '@/lib/http';
import { getOrCreatePlan, getPendingBillingChangeForStore } from '@/lib/db';
import { getBasePlanPrice, getAddonPricePerChannel } from '@/lib/services/billing/billing-logic';
import type { PlanTier } from '@/types';

/**
 * Returns the current plan plus a UI-friendly pricing breakdown derived from the
 * persisted billing webhook state.
 */
export async function GET(request: NextRequest) {
    try {
        const session = await getSession(request);
        const [plan, pendingChange] = await Promise.all([
            getOrCreatePlan(session.storeHash),
            getPendingBillingChangeForStore(session.storeHash),
        ]);

        const tier = plan.tier as PlanTier;
        const basePrice = tier === 'free' ? 0 : getBasePlanPrice(tier);
        const addonPrice = tier === 'free' ? 0 : getAddonPricePerChannel(tier);
        const extraChannels = Math.max(0, plan.channelCount - 1);
        const monthlyTotal = basePrice + extraChannels * addonPrice;

        return NextResponse.json({
            tier: plan.tier,
            billingStatus: plan.billingStatus,
            subscriptionId: plan.subscriptionId,
            channelCount: plan.channelCount,
            activatedChannelIds: plan.activatedChannelIds,
            trialEndsAt: plan.trialEndsAt,
            currentPeriodEnd: plan.currentPeriodEnd,
            cancelScheduledAt: plan.cancelScheduledAt,
            pendingChange: pendingChange ? {
                checkoutUrl: pendingChange.checkoutUrl,
                effectiveAt: pendingChange.effectiveAt,
                kind: pendingChange.kind,
                status: pendingChange.status,
                targetChannelIds: pendingChange.targetChannelIds,
                targetTier: pendingChange.targetTier,
            } : null,
            pricing: {
                basePrice,
                addonPricePerChannel: addonPrice,
                extraChannels,
                monthlyTotal,
            },
        });
    } catch (error) {
        return errorResponse(error);
    }
}
