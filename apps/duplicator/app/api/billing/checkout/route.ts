import { randomUUID } from 'node:crypto';
import { type NextRequest, NextResponse } from 'next/server';
import { getAppOrigin, getSession } from '@/lib/auth';
import {
    createBillingChange,
    failBillingChange,
    getOrCreatePlan,
    getPendingBillingChangeForStore,
    getStoreBillingIdentity,
    markBillingChangeCheckout,
} from '@/lib/db';
import { createHttpError, errorResponse } from '@/lib/http';
import { normalizeChannelIds } from '@/lib/utils';
import { bigcommerceBillingClient } from '@/lib/services/billing/bigcommerce';
import { classifyBillingChange, quotePlan } from '@/lib/services/billing/billing-logic';
import { ensureMerchantAccountUuid } from '@/lib/services/billing/store-info';
import type { CheckoutRequestBody, PlanTier } from '@/types';

const parsePaidTier = (tier: string): Exclude<PlanTier, 'free'> => {
    if (tier === 'starter' || tier === 'pro' || tier === 'plus') {
        return tier;
    }

    throw createHttpError(400, 'tier must be starter, pro, or plus.');
};

/**
 * Creates an immediate Unified Billing checkout for initial purchase, tier upgrades,
 * or channel additions. Downgrades/removals are scheduled separately.
 */
export async function POST(request: NextRequest) {
    try {
        const session = await getSession(request);
        const body = await request.json() as CheckoutRequestBody;
        const tier = parsePaidTier(String(body?.tier ?? ''));
        const channelIds = normalizeChannelIds(Array.isArray(body?.channelIds) ? body.channelIds : []);

        if (channelIds.length === 0) {
            throw createHttpError(400, 'channelIds must contain at least one channel.');
        }

        const [plan, pendingChange, identity] = await Promise.all([
            getOrCreatePlan(session.storeHash),
            getPendingBillingChangeForStore(session.storeHash),
            getStoreBillingIdentity(session.storeHash),
        ]);

        if (pendingChange?.status === 'pending_checkout') {
            throw createHttpError(409, 'A billing checkout is already pending for this store.');
        }

        const kind = classifyBillingChange(plan, tier, channelIds);

        if (!kind) {
            throw createHttpError(409, 'No billable plan change is required.');
        }

        // Immediate checkouts are only for purchases, upgrades, and added channels. Lower-cost
        // changes stay on the current subscription until period end and use schedule-change.
        if (kind === 'downgrade' || kind === 'remove_channels') {
            throw createHttpError(409, 'Use /api/billing/schedule-change for downgrades or channel removals.');
        }

        const merchantAccountUuid = await ensureMerchantAccountUuid(session.accessToken, session.storeHash);
        const quote = quotePlan(tier, channelIds);
        const redirectNonce = randomUUID();
        const change = await createBillingChange({
            kind,
            quotedAmount: quote.monthlyTotal,
            redirectNonce,
            status: 'pending_checkout',
            storeHash: session.storeHash,
            targetChannelIds: quote.channelIds,
            targetSubscriptionId: identity.subscriptionId,
            targetTier: tier,
        });
        try {
            const checkout = await bigcommerceBillingClient.createCheckout({
                accountId: merchantAccountUuid,
                currencyCode: quote.currencyCode,
                description: `${tier} plan for ${quote.channelIds.length} channel${quote.channelIds.length === 1 ? '' : 's'}`,
                interval: quote.interval,
                price: quote.monthlyTotal,
                productLevel: tier,
                redirectUrl: `${getAppOrigin()}/api/billing/return?nonce=${encodeURIComponent(redirectNonce)}`,
                scopeId: session.storeHash,
                scopeType: 'STORE',
                subscriptionId: identity.subscriptionId ?? undefined,
            });

            await markBillingChangeCheckout(change.id, checkout);

            return NextResponse.json({
                changeId: change.id,
                checkoutId: checkout.checkoutId,
                checkoutUrl: checkout.checkoutUrl,
                kind,
            });
        } catch (error) {
            // Persist the failure so an upstream checkout error does not leave the store
            // permanently blocked by a stale pending_checkout row.
            await failBillingChange(
                change.id,
                error instanceof Error ? error.message : 'Billing checkout failed before redirect.',
            ).catch(() => undefined);
            throw error;
        }
    } catch (error) {
        return errorResponse(error);
    }
}
