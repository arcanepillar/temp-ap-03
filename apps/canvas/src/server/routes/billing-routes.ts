/**
 * @module server/routes/billing-routes
 * Registers BigCommerce Unified Billing routes for Canvas by delegating to
 * the shared `@arcane/billing-routes` package. App-specific DB, auth, catalog,
 * and reconciliation functions are injected via the BillingRouteDeps interface.
 *
 * Canvas has no per-channel add-ons so targetChannelIds is always [1] (the
 * default BC channel). The checkout proxy routes for localhost dev are
 * included to mirror the duplicator pattern for local billing-server testing.
 */
import type { Hono } from 'hono';
import { registerBillingRoutes as registerSharedBillingRoutes } from '@arcane/billing-routes';
import { bigcommerceBillingClient } from '@/lib/services/billing/bigcommerce';
import { PAID_PLAN_KEYS, parsePaidPlanKey } from '@/lib/billing/catalog';
import { getAppOrigin, getBCVerify, getSessionFromRequest } from '@/lib/auth';
import {
    abandonBillingChange,
    completeBillingChange,
    createBillingChange,
    failBillingChange,
    getBillingChangeByNonce,
    getOrCreatePlan,
    getPendingBillingChangeForStore,
    getStoreBillingIdentity,
    markBillingChangeCheckout,
    updatePlanBillingState,
} from '@/lib/db';
import {
    getBasePlanPrice,
    getAddonPricePerChannel,
    classifyBillingChange,
    getCheckoutDescription,
    quotePlan,
} from '@/lib/services/billing/billing-logic';
import { mapPlanIdToTier } from '@/lib/services/plan-enforcer';
import { ensureMerchantAccountUuid } from '@/lib/services/billing/store-info';
import {
    selectActiveSubscription,
    syncPlanFromSubscription,
    syncPlanFromWebhookPayload,
} from '@/lib/services/billing/reconcile';

/**
 * Rewrites localhost billing-server checkout URLs through the app proxy.
 * Chrome's Private Network Access policy blocks public→localhost navigation,
 * so checkout pages are tunnelled server-side in local dev.
 * Production BC checkout URLs are returned unchanged.
 */
function rewriteLocalCheckoutUrl(checkoutUrl: string): string {
    const billingApiUrl = process.env.BC_UNIFIED_BILLING_API_URL ?? '';
    if (!billingApiUrl || !/localhost|127\./.test(billingApiUrl)) return checkoutUrl;

    const parsed = new URL(checkoutUrl);
    const checkoutId = parsed.searchParams.get('checkoutId') ?? parsed.pathname.split('/').pop() ?? '';
    const proxyUrl = new URL('/api/billing/checkout-page', getAppOrigin());
    proxyUrl.searchParams.set('checkoutId', checkoutId);
    return proxyUrl.toString();
}

/** Registers all billing lifecycle routes on the Hono app instance. */
export function registerBillingRoutes(app: Hono) {
    registerSharedBillingRoutes(app, {
        // ── Auth ────────────────────────────────────────────────────────────
        getSession: (request) => getSessionFromRequest(request),
        getBCVerify: (body) => getBCVerify(body),
        getAppOrigin,

        // ── DB ──────────────────────────────────────────────────────────────
        getOrCreatePlan,
        getPendingBillingChangeForStore,
        getStoreBillingIdentity,
        getBillingChangeByNonce,
        createBillingChange,
        markBillingChangeCheckout,
        completeBillingChange,
        abandonBillingChange,
        failBillingChange,
        updatePlanBillingState,
        // Canvas has no free-tier channel locking — no-op.
        async lockFreeChannel(_storeHash, _channelId) {},

        // ── Billing logic ──────────────────────────────────────────────────
        parsePaidPlanKey,
        getPaidPlanKeys: () => PAID_PLAN_KEYS,
        quotePlan,
        classifyBillingChange,
        getCheckoutDescription,
        getBasePlanPrice,
        getAddonPricePerChannel,

        // ── Reconciliation ──────────────────────────────────────────────────
        ensureMerchantAccountUuid: (accessToken, storeHash) => ensureMerchantAccountUuid(accessToken ?? null, storeHash),
        mapPlanIdToTier,
        selectActiveSubscription,
        syncPlanFromSubscription,
        syncPlanFromWebhookPayload: (storeHash, payload) =>
            syncPlanFromWebhookPayload(storeHash, payload as Parameters<typeof syncPlanFromWebhookPayload>[1]),

        // ── BC client ──────────────────────────────────────────────────────
        billingClient: bigcommerceBillingClient,

        // ── Utilities ──────────────────────────────────────────────────────
        normalizeChannelIds: (ids) => ids,
        rewriteLocalCheckoutUrl,
    });

    // Local dev: proxy the billing-server checkout page through the app.
    app.get('/api/billing/checkout-page', async (context) => {
        const billingApiUrl = process.env.BC_UNIFIED_BILLING_API_URL;
        if (!billingApiUrl) return new Response('Not found', { status: 404 });

        const checkoutId = new URL(context.req.url).searchParams.get('checkoutId');
        if (!checkoutId) return new Response('checkoutId is required', { status: 400 });

        const upstream = new URL('/checkout', billingApiUrl);
        upstream.searchParams.set('checkoutId', checkoutId);
        const upstreamResponse = await fetch(upstream.toString());
        const html = await upstreamResponse.text();
        const appOrigin = getAppOrigin();
        const rewritten = html
            .replace(/action="\/checkout\/approve/g, `action="${appOrigin}/api/billing/checkout-page/approve`)
            .replace(/action="\/checkout\/abandon/g, `action="${appOrigin}/api/billing/checkout-page/abandon`);
        return new Response(rewritten, {
            status: upstreamResponse.status,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
    });

    app.post('/api/billing/checkout-page/approve', async (context) => {
        const billingApiUrl = process.env.BC_UNIFIED_BILLING_API_URL;
        if (!billingApiUrl) return new Response('Not found', { status: 404 });
        const checkoutId = new URL(context.req.url).searchParams.get('checkoutId');
        const upstream = new URL('/checkout/approve', billingApiUrl);
        if (checkoutId) upstream.searchParams.set('checkoutId', checkoutId);
        const upstreamResponse = await fetch(upstream.toString(), { method: 'POST', redirect: 'manual' });
        const location = upstreamResponse.headers.get('location');
        if (location) return new Response(null, { status: 302, headers: { Location: location } });
        return new Response(await upstreamResponse.text(), { status: upstreamResponse.status });
    });

    app.post('/api/billing/checkout-page/abandon', async (context) => {
        const billingApiUrl = process.env.BC_UNIFIED_BILLING_API_URL;
        if (!billingApiUrl) return new Response('Not found', { status: 404 });
        const checkoutId = new URL(context.req.url).searchParams.get('checkoutId');
        const upstream = new URL('/checkout/abandon', billingApiUrl);
        if (checkoutId) upstream.searchParams.set('checkoutId', checkoutId);
        const upstreamResponse = await fetch(upstream.toString(), { method: 'POST', redirect: 'manual' });
        const location = upstreamResponse.headers.get('location');
        if (location) return new Response(null, { status: 302, headers: { Location: location } });
        return new Response(await upstreamResponse.text(), { status: upstreamResponse.status });
    });
}
