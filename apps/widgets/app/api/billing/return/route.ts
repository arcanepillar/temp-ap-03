import { type NextRequest, NextResponse } from 'next/server';
import { getAppOrigin } from '@/lib/auth';
import {
    abandonBillingChange,
    completeBillingChange,
    getBillingChangeByNonce,
} from '@/lib/db';
import { createHttpError, errorResponse } from '@/lib/http';
import { bigcommerceBillingClient } from '@/lib/services/billing/bigcommerce';
import { selectActiveSubscription, syncPlanFromSubscription } from '@/lib/services/billing/reconcile';

const buildAppRedirect = (storeHash: string, status: 'success' | 'abandoned') => {
    const url = new URL('/', getAppOrigin());
    url.searchParams.set('billing', status);
    url.searchParams.set('context', `store/${storeHash}`);
    return url;
};

/**
 * BigCommerce redirects the merchant here after checkout. We treat the live
 * subscriptions query as the source of truth, then promote the pending change into
 * the active Plan state for the store.
 */
export async function GET(request: NextRequest) {
    try {
        const nonce = request.nextUrl.searchParams.get('nonce');

        if (!nonce) {
            throw createHttpError(400, 'nonce is required.');
        }

        const change = await getBillingChangeByNonce(nonce);

        if (!change) {
            throw createHttpError(404, 'Unknown billing checkout.');
        }

        // Replayed return URLs must not re-apply stale channel or tier selections.
        // Completed checkouts redirect back into the app idempotently; anything else
        // that is no longer pending is treated as abandoned.
        if (change.status === 'completed') {
            return NextResponse.redirect(buildAppRedirect(change.storeHash, 'success'));
        }

        if (change.status !== 'pending_checkout') {
            return NextResponse.redirect(buildAppRedirect(change.storeHash, 'abandoned'));
        }

        const subscriptions = await bigcommerceBillingClient.listSubscriptionsByStore(change.storeHash);
        const activeSubscription = selectActiveSubscription(subscriptions);
        const hasPaidAccess =
            activeSubscription?.status === 'ACTIVE' || activeSubscription?.status === 'TRIALING';

        if (!activeSubscription || !hasPaidAccess) {
            await abandonBillingChange(change.id, 'No active subscription was found when checkout returned.');
            return NextResponse.redirect(buildAppRedirect(change.storeHash, 'abandoned'));
        }

        await syncPlanFromSubscription(change.storeHash, activeSubscription, {
            activatedChannelIds: change.targetChannelIds,
        });
        await completeBillingChange(change.id);

        return NextResponse.redirect(buildAppRedirect(change.storeHash, 'success'));
    } catch (error) {
        return errorResponse(error);
    }
}
