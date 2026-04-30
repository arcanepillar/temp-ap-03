import { type NextRequest, NextResponse } from 'next/server';
import { getAppOrigin, getSession } from '@/lib/auth';
import {
    getPendingBillingChangeForStore,
    getStoreBillingIdentity,
    markBillingChangeCheckout,
} from '@/lib/db';
import { createHttpError, errorResponse } from '@/lib/http';
import { bigcommerceBillingClient } from '@/lib/services/billing/bigcommerce';
import { quotePlan } from '@/lib/services/billing/billing-logic';
import { ensureMerchantAccountUuid } from '@/lib/services/billing/store-info';

/**
 * When a scheduled downgrade or channel reduction reaches its effective date, the app
 * uses the saved BillingChange to start the lower-price checkout.
 */
export async function POST(request: NextRequest) {
    try {
        const session = await getSession(request);
        const [change, identity] = await Promise.all([
            getPendingBillingChangeForStore(session.storeHash),
            getStoreBillingIdentity(session.storeHash),
        ]);

        if (!change || change.status !== 'pending_effective_date') {
            throw createHttpError(409, 'There is no scheduled billing change ready to apply.');
        }

        if (change.kind !== 'downgrade' && change.kind !== 'remove_channels') {
            throw createHttpError(409, 'Only scheduled downgrades and channel reductions can be applied.');
        }

        if (!change.effectiveAt || change.effectiveAt.getTime() > Date.now()) {
            throw createHttpError(409, 'This scheduled billing change is not due yet.');
        }

        if (!change.targetTier || change.targetTier === 'free') {
            throw createHttpError(409, 'Scheduled free-plan transitions must use cancellation instead.');
        }

        // Prefer the subscription id captured when the change was scheduled, but fall back to
        // the latest store billing identity in case the local record was backfilled later.
        const subscriptionId = change.targetSubscriptionId ?? identity.subscriptionId;

        if (!subscriptionId) {
            throw createHttpError(409, 'No active subscription was found for the scheduled billing change.');
        }

        const merchantAccountUuid = await ensureMerchantAccountUuid(session.accessToken, session.storeHash);
        const quote = quotePlan(change.targetTier as 'starter' | 'pro' | 'plus', change.targetChannelIds);
        const checkout = await bigcommerceBillingClient.createCheckout({
            accountId: merchantAccountUuid,
            currencyCode: quote.currencyCode,
            description: `${change.targetTier} plan for ${quote.channelIds.length} channel${quote.channelIds.length === 1 ? '' : 's'}`,
            interval: quote.interval,
            price: quote.monthlyTotal,
            productLevel: change.targetTier,
            redirectUrl: `${getAppOrigin()}/api/billing/return?nonce=${encodeURIComponent(change.redirectNonce)}`,
            scopeId: session.storeHash,
            scopeType: 'STORE',
            subscriptionId,
        });

        await markBillingChangeCheckout(change.id, checkout);

        return NextResponse.json({
            changeId: change.id,
            checkoutId: checkout.checkoutId,
            checkoutUrl: checkout.checkoutUrl,
            kind: change.kind,
        });
    } catch (error) {
        return errorResponse(error);
    }
}
