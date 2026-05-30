/**
 * @module server/billing-routes
 *
 * Registers BigCommerce Unified Billing routes for the Duplicator app by
 * delegating to the shared `@arcane/billing-routes` package. App-specific
 * dependencies (DB, auth, plan catalog, reconciliation) are injected via the
 * `BillingRouteDeps` interface so the shared router stays decoupled from any
 * particular app's Prisma schema or catalog shape.
 *
 * The only duplicator-specific addition is the `rewriteLocalCheckoutUrl` hook,
 * which tunnels localhost billing-server checkout URLs through the app to work
 * around Chrome's Private Network Access policy in local dev.
 *
 * The checkout-page proxy routes (/api/billing/checkout-page/*) remain here
 * because they are specific to the duplicator's local dev setup and have no
 * equivalent in widgets or widget-creator.
 */
import type { Hono } from 'hono';
import { registerBillingRoutes as registerSharedBillingRoutes } from '@arcane/billing-routes';
import { bigcommerceBillingClient } from '@/lib/services/billing/bigcommerce';
import { PAID_PLAN_KEYS, parsePaidPlanKey } from '@/lib/billing/catalog';
import { normalizeChannelIds } from '@/lib/utils';
import { getAppOrigin, getBCVerify, getSessionFromRequest } from '@/lib/auth';
import { recordEvent } from '@/lib/events';
import {
    getBasePlanPrice,
    getAddonPricePerChannel,
    classifyBillingChange,
    getCheckoutDescription,
    quotePlan,
} from '@/lib/services/billing/billing-logic';
import { mapPlanIdToTier } from '@/lib/services/plan-enforcer';
import { selectActiveSubscription } from '@/lib/services/billing/reconcile';

/**
 * Rewrites a billing server checkout URL so the browser navigates through the
 * app proxy rather than directly to localhost. Chrome's Private Network Access
 * policy blocks public→localhost navigation when the app is served from a
 * public origin (e.g. Railway), so we route the checkout page via the app.
 *
 * Only active when `BC_UNIFIED_BILLING_API_URL` points to a localhost/127.x
 * address — production BC checkout URLs are returned unchanged.
 */
function rewriteLocalCheckoutUrl(checkoutUrl: string): string {
    const billingApiUrl = process.env.BC_UNIFIED_BILLING_API_URL ?? '';
    if (!billingApiUrl || !/localhost|127\./.test(billingApiUrl)) {
        return checkoutUrl;
    }
    // Extract checkoutId and route through the app's /api/billing/checkout-page proxy.
    const parsed = new URL(checkoutUrl);
    const checkoutId = parsed.searchParams.get('checkoutId') ?? parsed.pathname.split('/').pop() ?? '';
    const proxyUrl = new URL('/api/billing/checkout-page', getAppOrigin());
    proxyUrl.searchParams.set('checkoutId', checkoutId);
    return proxyUrl.toString();
}

/** Registers all billing lifecycle routes on the Hono application instance. */
export function registerBillingRoutes(app: Hono) {
    registerSharedBillingRoutes(app, {
        // ── Auth ────────────────────────────────────────────────────────────
        getSession: (request) => getSessionFromRequest(request),
        getBCVerify: (body) => getBCVerify(body),
        getAppOrigin,

        // ── DB ──────────────────────────────────────────────────────────────
        async getOrCreatePlan(storeHash) {
            const { getOrCreatePlan } = await import('@/lib/db');
            return getOrCreatePlan(storeHash);
        },
        async getPendingBillingChangeForStore(storeHash) {
            const { getPendingBillingChangeForStore } = await import('@/lib/db');
            return getPendingBillingChangeForStore(storeHash);
        },
        async getStoreBillingIdentity(storeHash) {
            const { getStoreBillingIdentity } = await import('@/lib/db');
            return getStoreBillingIdentity(storeHash);
        },
        async getBillingChangeByNonce(nonce) {
            const { getBillingChangeByNonce } = await import('@/lib/db');
            return getBillingChangeByNonce(nonce);
        },
        async createBillingChange(input) {
            const { createBillingChange } = await import('@/lib/db');
            return createBillingChange(input);
        },
        async markBillingChangeCheckout(id, checkout) {
            const { markBillingChangeCheckout } = await import('@/lib/db');
            return markBillingChangeCheckout(id, checkout);
        },
        async completeBillingChange(id) {
            const { completeBillingChange } = await import('@/lib/db');
            return completeBillingChange(id);
        },
        async abandonBillingChange(id, reason) {
            const { abandonBillingChange } = await import('@/lib/db');
            return abandonBillingChange(id, reason);
        },
        async failBillingChange(id, reason) {
            const { failBillingChange } = await import('@/lib/db');
            return failBillingChange(id, reason);
        },
        async updatePlanBillingState(storeHash, update) {
            const { updatePlanBillingState } = await import('@/lib/db');
            return updatePlanBillingState(storeHash, update);
        },
        async lockFreeChannel(storeHash, channelId) {
            const { lockFreeChannel } = await import('@/lib/db');
            return lockFreeChannel(storeHash, channelId);
        },

        // ── Billing logic (catalog-specific) ─────────────────────────────────
        parsePaidPlanKey,
        getPaidPlanKeys: () => PAID_PLAN_KEYS,
        quotePlan,
        classifyBillingChange,
        getCheckoutDescription,
        getBasePlanPrice,
        getAddonPricePerChannel,

        // ── Reconciliation ────────────────────────────────────────────────────
        async ensureMerchantAccountUuid(accessToken, storeHash) {
            const { ensureMerchantAccountUuid } = await import('@/lib/services/billing/store-info');
            return ensureMerchantAccountUuid(accessToken ?? null, storeHash);
        },
        mapPlanIdToTier,
        selectActiveSubscription,
        async syncPlanFromSubscription(storeHash, subscription, opts) {
            const { syncPlanFromSubscription } = await import('@/lib/services/billing/reconcile');
            return syncPlanFromSubscription(storeHash, subscription, opts);
        },
        async syncPlanFromWebhookPayload(storeHash, payload) {
            const { syncPlanFromWebhookPayload } = await import('@/lib/services/billing/reconcile');
            // tier is already validated via mapPlanIdToTier before this is called.
            return syncPlanFromWebhookPayload(storeHash, payload as Parameters<typeof syncPlanFromWebhookPayload>[1]);
        },

        // ── BC client ──────────────────────────────────────────────────────
        billingClient: bigcommerceBillingClient,

        // ── Events ────────────────────────────────────────────────────────
        recordEvent,

        // ── Utilities ─────────────────────────────────────────────────────
        normalizeChannelIds,

        // ── Duplicator-only: localhost checkout URL rewriting ──────────────
        rewriteLocalCheckoutUrl,
    });

    /**
     * Proxies the local billing server's checkout page through the app so the
     * browser never navigates directly to localhost. Chrome's Private Network
     * Access policy blocks public-origin pages from loading localhost resources,
     * so we tunnel the checkout HTML server-side instead.
     *
     * Only active when BC_UNIFIED_BILLING_API_URL points at localhost — in
     * production the real BC checkout URL is used directly and this route is
     * never called.
     */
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
        // Rewrite form action URLs so approve/abandon posts route back through this proxy.
        const rewritten = html
            .replace(/action="\/checkout\/approve/g, `action="${appOrigin}/api/billing/checkout-page/approve`)
            .replace(/action="\/checkout\/abandon/g, `action="${appOrigin}/api/billing/checkout-page/abandon`);

        return new Response(rewritten, {
            status: upstreamResponse.status,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
    });

    /** Proxies the approve form POST to the local billing server. */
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

    /** Proxies the abandon form POST to the local billing server. */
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
