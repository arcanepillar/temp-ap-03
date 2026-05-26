import { randomUUID } from 'node:crypto';
import type { Hono } from 'hono';
import { PAID_PLAN_KEYS, parsePaidPlanKey } from '@/lib/billing/catalog';
import { normalizeChannelIds } from '@/lib/utils';
import type { BillingStatus, CheckoutRequestBody, PlanTier, ScheduleChangeRequestBody } from '@/types';
import { createHttpError, errorResponse, jsonResponse, redirectResponse } from './http';

const getSession = async (request: Request) => {
    const { getSessionFromRequest } = await import('@/lib/auth');
    return getSessionFromRequest(request);
};

const buildAppRedirect = async (storeHash: string, status: 'success' | 'abandoned') => {
    const { getAppOrigin } = await import('@/lib/auth');
    const url = new URL('/', getAppOrigin());
    url.searchParams.set('billing', status);
    url.searchParams.set('context', `store/${storeHash}`);
    return url;
};

const normalizeBillingStatus = (status?: string): BillingStatus => {
    switch ((status ?? 'active').toLowerCase()) {
        case 'cancelled':
            return 'cancelled';
        case 'past_due':
            return 'past_due';
        case 'trialing':
            return 'trialing';
        case 'suspended':
            return 'suspended';
        case 'active':
        default:
            return 'active';
    }
};

const parseDate = (value?: string | null) => (value ? new Date(value) : null);

/**
 * Rewrites a billing server checkout URL so the browser navigates to the app
 * itself rather than directly to localhost. Chrome's Private Network Access
 * policy blocks public→localhost navigation when the app is served from a
 * public origin (e.g. Railway), so we proxy the checkout page through the app.
 *
 * Only rewrites when `BC_UNIFIED_BILLING_API_URL` is set to a localhost/127.x
 * address — production BC checkout URLs are left untouched.
 */
function rewriteCheckoutUrl(checkoutUrl: string, appOrigin: string): string {
    const billingApiUrl = process.env.BC_UNIFIED_BILLING_API_URL ?? '';
    if (!billingApiUrl || !/localhost|127\./.test(billingApiUrl)) {
        return checkoutUrl;
    }
    // Extract checkoutId from the billing server URL and redirect through app proxy.
    const parsed = new URL(checkoutUrl);
    const checkoutId = parsed.searchParams.get('checkoutId') ?? parsed.pathname.split('/').pop() ?? '';
    const proxyUrl = new URL('/api/billing/checkout-page', appOrigin);
    proxyUrl.searchParams.set('checkoutId', checkoutId);
    return proxyUrl.toString();
}

export function registerBillingRoutes(app: Hono) {
    app.get('/api/billing/status', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const { getOrCreatePlan, getPendingBillingChangeForStore } = await import('@/lib/db');
            const { getAddonPricePerChannel, getBasePlanPrice } = await import('@/lib/services/billing/billing-logic');
            const { getAppOrigin } = await import('@/lib/auth');
            const [plan, pendingChange] = await Promise.all([
                getOrCreatePlan(session.storeHash),
                getPendingBillingChangeForStore(session.storeHash),
            ]);

            const tier = plan.tier as PlanTier;
            const paidTier = parsePaidPlanKey(tier);
            const basePrice = paidTier ? getBasePlanPrice(paidTier) : 0;
            const addonPrice = paidTier ? getAddonPricePerChannel(paidTier) : 0;
            const extraChannels = Math.max(0, plan.channelCount - 1);
            const appOrigin = getAppOrigin();

            return jsonResponse({
                tier: plan.tier,
                billingStatus: plan.billingStatus,
                subscriptionId: plan.subscriptionId,
                channelCount: plan.channelCount,
                activatedChannelIds: plan.activatedChannelIds,
                trialEndsAt: plan.trialEndsAt,
                currentPeriodEnd: plan.currentPeriodEnd,
                cancelScheduledAt: plan.cancelScheduledAt,
                pendingChange: pendingChange ? {
                    checkoutUrl: pendingChange.checkoutUrl
                        ? rewriteCheckoutUrl(pendingChange.checkoutUrl, appOrigin)
                        : pendingChange.checkoutUrl,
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
                    monthlyTotal: basePrice + extraChannels * addonPrice,
                },
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/billing/upgrade', async (context) => {
        const { getAppOrigin } = await import('@/lib/auth');
        const requestUrl = new URL(context.req.url);
        const redirect = new URL('/', getAppOrigin());
        const appContext = requestUrl.searchParams.get('context');
        const tab = requestUrl.searchParams.get('tab');

        if (appContext) redirect.searchParams.set('context', appContext);
        if (tab) redirect.searchParams.set('tab', tab);
        redirect.searchParams.set('billing', 'legacy-upgrade');

        return redirectResponse(redirect);
    });

    app.post('/api/billing/webhook', async (context) => {
        try {
            const body = await context.req.json() as { signed_payload_jwt?: string };

            if (!body.signed_payload_jwt) {
                throw createHttpError(400, 'signed_payload_jwt is required.');
            }

            const { getBCVerify } = await import('@/lib/auth');
            const { syncPlanFromWebhookPayload } = await import('@/lib/services/billing/reconcile');
            const { mapPlanIdToTier } = await import('@/lib/services/plan-enforcer');
            const payload = getBCVerify({ signed_payload_jwt: body.signed_payload_jwt }) as {
                store_hash?: string;
                data?: {
                    subscription?: {
                        current_period_end?: string | null;
                        id?: string;
                        plan_id?: string;
                        status?: string;
                        channel_count?: number;
                        trial_ends_at?: string | null;
                    };
                };
            };

            const storeHash = payload.store_hash;
            const subscription = payload.data?.subscription;

            if (!storeHash) {
                throw createHttpError(400, 'Invalid webhook payload: missing store_hash.');
            }

            await syncPlanFromWebhookPayload(storeHash, {
                billingStatus: normalizeBillingStatus(subscription?.status),
                channelCount: subscription?.channel_count ?? 1,
                currentPeriodEnd: parseDate(subscription?.current_period_end),
                subscriptionId: subscription?.id ?? null,
                tier: mapPlanIdToTier(subscription?.plan_id ?? ''),
                trialEndsAt: parseDate(subscription?.trial_ends_at),
            });

            return jsonResponse({ received: true });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.get('/api/billing/return', async (context) => {
        try {
            const nonce = new URL(context.req.url).searchParams.get('nonce');
            if (!nonce) throw createHttpError(400, 'nonce is required.');

            const { abandonBillingChange, completeBillingChange, getBillingChangeByNonce } = await import('@/lib/db');
            const { bigcommerceBillingClient } = await import('@/lib/services/billing/bigcommerce');
            const { selectActiveSubscription, syncPlanFromSubscription } = await import('@/lib/services/billing/reconcile');
            const change = await getBillingChangeByNonce(nonce);

            if (!change) throw createHttpError(404, 'Unknown billing checkout.');
            if (change.status === 'completed') {
                return redirectResponse(await buildAppRedirect(change.storeHash, 'success'));
            }
            if (change.status !== 'pending_checkout') {
                return redirectResponse(await buildAppRedirect(change.storeHash, 'abandoned'));
            }

            const subscriptions = await bigcommerceBillingClient.listSubscriptionsByStore(change.storeHash);
            const activeSubscription = selectActiveSubscription(subscriptions);
            const hasPaidAccess =
                activeSubscription?.status === 'ACTIVE' || activeSubscription?.status === 'TRIALING';

            if (!activeSubscription || !hasPaidAccess) {
                await abandonBillingChange(change.id, 'No active subscription was found when checkout returned.');
                return redirectResponse(await buildAppRedirect(change.storeHash, 'abandoned'));
            }

            await syncPlanFromSubscription(change.storeHash, activeSubscription, {
                activatedChannelIds: change.targetChannelIds,
            });
            await completeBillingChange(change.id);

            return redirectResponse(await buildAppRedirect(change.storeHash, 'success'));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/billing/checkout', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const body = await context.req.json() as CheckoutRequestBody;
            const tier = parsePaidPlanKey(body?.planKey ?? body?.tier);
            if (!tier) throw createHttpError(400, `planKey must be one of: ${PAID_PLAN_KEYS.join(', ')}.`);

            const channelIds = normalizeChannelIds(Array.isArray(body?.channelIds) ? body.channelIds : []);
            if (channelIds.length === 0) throw createHttpError(400, 'channelIds must contain at least one channel.');

            const {
                createBillingChange,
                failBillingChange,
                getOrCreatePlan,
                getPendingBillingChangeForStore,
                getStoreBillingIdentity,
                markBillingChangeCheckout,
            } = await import('@/lib/db');
            const { getAppOrigin } = await import('@/lib/auth');
            const { recordEvent } = await import('@/lib/events');
            const { bigcommerceBillingClient } = await import('@/lib/services/billing/bigcommerce');
            const { classifyBillingChange, getCheckoutDescription, quotePlan } = await import('@/lib/services/billing/billing-logic');
            const { ensureMerchantAccountUuid } = await import('@/lib/services/billing/store-info');
            const [plan, pendingChange, identity] = await Promise.all([
                getOrCreatePlan(session.storeHash),
                getPendingBillingChangeForStore(session.storeHash),
                getStoreBillingIdentity(session.storeHash),
            ]);

            if (pendingChange?.status === 'pending_checkout') {
                throw createHttpError(409, 'A billing checkout is already pending for this store.');
            }

            const kind = classifyBillingChange(plan, tier, channelIds);
            if (!kind) throw createHttpError(409, 'No billable plan change is required.');
            if (kind === 'downgrade' || kind === 'remove_channels') {
                throw createHttpError(409, 'Use /api/billing/schedule-change for downgrades or channel removals.');
            }

            const merchantAccountUuid = await ensureMerchantAccountUuid(session.accessToken ?? null, session.storeHash);
            const quote = quotePlan(tier, channelIds);
            const redirectNonce = randomUUID();
            const change = await createBillingChange({
                billingInterval: quote.interval,
                currencyCode: quote.currencyCode,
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
                    description: getCheckoutDescription(quote),
                    interval: quote.interval,
                    price: quote.monthlyTotal,
                    productLevel: quote.providerProductLevel ?? tier,
                    redirectUrl: `${getAppOrigin()}/api/billing/return?nonce=${encodeURIComponent(redirectNonce)}`,
                    scopeId: session.storeHash,
                    scopeType: 'STORE',
                    subscriptionId: identity.subscriptionId ?? undefined,
                    ...(!identity.subscriptionId && quote.trialDays !== undefined ? { trialDays: quote.trialDays } : {}),
                });

                await markBillingChangeCheckout(change.id, checkout);
                recordEvent(session.storeHash, 'billing.checkout', {
                    channelCount: quote.channelIds.length,
                    kind,
                    tier,
                });

                return jsonResponse({
                    changeId: change.id,
                    checkoutId: checkout.checkoutId,
                    checkoutUrl: rewriteCheckoutUrl(checkout.checkoutUrl, getAppOrigin()),
                    kind,
                });
            } catch (error) {
                await failBillingChange(
                    change.id,
                    error instanceof Error ? error.message : 'Billing checkout failed before redirect.',
                ).catch(() => undefined);
                throw error;
            }
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/billing/schedule-change', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const body = await context.req.json() as ScheduleChangeRequestBody;
            const tier = String(body?.planKey ?? body?.tier ?? '') as PlanTier;
            const channelIds = normalizeChannelIds(Array.isArray(body?.channelIds) ? body.channelIds : []);

            if (tier === 'free') throw createHttpError(409, 'Use /api/billing/cancel to return to the free plan.');
            const paidTier = parsePaidPlanKey(tier);
            if (!paidTier) throw createHttpError(400, `planKey must be one of: ${PAID_PLAN_KEYS.join(', ')}.`);
            if (channelIds.length === 0) throw createHttpError(400, 'channelIds must contain at least one channel.');

            const {
                abandonBillingChange,
                createBillingChange,
                getOrCreatePlan,
                getPendingBillingChangeForStore,
                updatePlanBillingState,
            } = await import('@/lib/db');
            const { bigcommerceBillingClient } = await import('@/lib/services/billing/bigcommerce');
            const { classifyBillingChange, quotePlan } = await import('@/lib/services/billing/billing-logic');
            const { selectActiveSubscription, syncPlanFromSubscription } = await import('@/lib/services/billing/reconcile');
            const [plan, pendingChange] = await Promise.all([
                getOrCreatePlan(session.storeHash),
                getPendingBillingChangeForStore(session.storeHash),
            ]);

            if (pendingChange?.status === 'pending_checkout') {
                throw createHttpError(409, 'A billing checkout is already pending. Clear it before scheduling a change.');
            }
            if (pendingChange?.status === 'pending_effective_date') {
                await abandonBillingChange(pendingChange.id, 'Replaced by a new scheduled change.');
            }

            const kind = classifyBillingChange(plan, paidTier, channelIds);
            if (kind !== 'downgrade' && kind !== 'remove_channels') {
                throw createHttpError(409, 'Only downgrades and channel removals can be scheduled.');
            }

            const subscriptions = await bigcommerceBillingClient.listSubscriptionsByStore(session.storeHash);
            const activeSubscription = selectActiveSubscription(subscriptions);
            if (!activeSubscription || activeSubscription.status !== 'ACTIVE') {
                throw createHttpError(409, 'No active paid subscription was found for this store.');
            }

            await syncPlanFromSubscription(session.storeHash, activeSubscription);
            if (!activeSubscription.currentPeriodEnd) {
                throw createHttpError(409, 'The current billing period end is unavailable for this subscription.');
            }

            const effectiveAt = new Date(activeSubscription.currentPeriodEnd);
            const quote = quotePlan(paidTier, channelIds);
            const change = await createBillingChange({
                billingInterval: quote.interval,
                currencyCode: quote.currencyCode,
                effectiveAt,
                kind,
                quotedAmount: quote.monthlyTotal,
                redirectNonce: randomUUID(),
                status: 'pending_effective_date',
                storeHash: session.storeHash,
                targetChannelIds: quote.channelIds,
                targetSubscriptionId: activeSubscription.id,
                targetTier: paidTier,
            });

            await updatePlanBillingState(session.storeHash, { currentPeriodEnd: effectiveAt });

            return jsonResponse({
                changeId: change.id,
                effectiveAt: effectiveAt.toISOString(),
                kind,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/billing/apply-scheduled-change', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const { getAppOrigin } = await import('@/lib/auth');
            const { getPendingBillingChangeForStore, getStoreBillingIdentity, markBillingChangeCheckout } = await import('@/lib/db');
            const { bigcommerceBillingClient } = await import('@/lib/services/billing/bigcommerce');
            const { getCheckoutDescription, quotePlan } = await import('@/lib/services/billing/billing-logic');
            const { ensureMerchantAccountUuid } = await import('@/lib/services/billing/store-info');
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

            const subscriptionId = change.targetSubscriptionId ?? identity.subscriptionId;
            if (!subscriptionId) {
                throw createHttpError(409, 'No active subscription was found for the scheduled billing change.');
            }

            const merchantAccountUuid = await ensureMerchantAccountUuid(session.accessToken ?? null, session.storeHash);
            const targetPlanKey = parsePaidPlanKey(change.targetTier);
            if (!targetPlanKey) {
                throw createHttpError(409, 'Scheduled billing change target plan is no longer valid.');
            }

            const quote = quotePlan(targetPlanKey, change.targetChannelIds);
            const checkout = await bigcommerceBillingClient.createCheckout({
                accountId: merchantAccountUuid,
                currencyCode: quote.currencyCode,
                description: getCheckoutDescription(quote),
                interval: quote.interval,
                price: quote.monthlyTotal,
                productLevel: quote.providerProductLevel ?? targetPlanKey,
                redirectUrl: `${getAppOrigin()}/api/billing/return?nonce=${encodeURIComponent(change.redirectNonce)}`,
                scopeId: session.storeHash,
                scopeType: 'STORE',
                subscriptionId,
            });

            await markBillingChangeCheckout(change.id, checkout);

            return jsonResponse({
                changeId: change.id,
                checkoutId: checkout.checkoutId,
                checkoutUrl: rewriteCheckoutUrl(checkout.checkoutUrl, getAppOrigin()),
                kind: change.kind,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/billing/cancel-scheduled-change', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const { abandonBillingChange, getPendingBillingChangeForStore, updatePlanBillingState } = await import('@/lib/db');
            const pendingChange = await getPendingBillingChangeForStore(session.storeHash);

            if (!pendingChange || pendingChange.status !== 'pending_effective_date') {
                throw createHttpError(409, 'There is no scheduled change to cancel.');
            }

            await abandonBillingChange(pendingChange.id, 'Cancelled by merchant before the scheduled effective date.');
            await updatePlanBillingState(session.storeHash, { cancelScheduledAt: null });

            return jsonResponse({ cancelled: true, changeId: pendingChange.id });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/billing/cancel', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const {
                completeBillingChange,
                createBillingChange,
                getOrCreatePlan,
                getPendingBillingChangeForStore,
                updatePlanBillingState,
            } = await import('@/lib/db');
            const { bigcommerceBillingClient } = await import('@/lib/services/billing/bigcommerce');
            const [plan, pendingChange] = await Promise.all([
                getOrCreatePlan(session.storeHash),
                getPendingBillingChangeForStore(session.storeHash),
            ]);

            if (pendingChange) throw createHttpError(409, 'A billing change is already pending for this store.');
            if (!plan.subscriptionId) {
                if (plan.tier === 'free') {
                    return jsonResponse({ alreadyFree: true, cancelled: false, subscriptionId: null });
                }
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

            return jsonResponse({
                cancelledAt: cancelledAt.toISOString(),
                subscriptionId: result.subscriptionId,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/billing/free-channel', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const body = await context.req.json() as { channelId?: unknown };
            const channelId = Number(body?.channelId);
            if (!Number.isInteger(channelId) || channelId <= 0) {
                throw createHttpError(400, 'channelId must be a positive integer.');
            }

            const { getOrCreatePlan, lockFreeChannel } = await import('@/lib/db');
            const plan = await getOrCreatePlan(session.storeHash);

            if (plan.tier !== 'free') {
                throw createHttpError(409, 'Free channel selection is only available on the free plan.');
            }
            if (plan.lockedChannelId !== null) {
                throw createHttpError(409, 'A free channel is already locked for this store.');
            }

            await lockFreeChannel(session.storeHash, channelId);

            return jsonResponse({ lockedChannelId: channelId });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/billing/clear-pending-checkout', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const { abandonBillingChange, getPendingBillingChangeForStore } = await import('@/lib/db');
            const pendingChange = await getPendingBillingChangeForStore(session.storeHash);

            if (!pendingChange || pendingChange.status !== 'pending_checkout') {
                throw createHttpError(409, 'There is no pending checkout to clear.');
            }

            await abandonBillingChange(pendingChange.id, 'Cleared manually by merchant after a stalled checkout.');

            return jsonResponse({
                changeId: pendingChange.id,
                cleared: true,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    /**
     * Proxies the local billing server's checkout page through the app so the
     * browser never navigates directly to localhost. Chrome's Private Network
     * Access policy blocks public-origin pages from loading localhost URLs, so
     * we tunnel the checkout HTML (and its approve/abandon form actions)
     * server-side instead.
     *
     * Only active when BC_UNIFIED_BILLING_API_URL points at localhost — in
     * production the real BC checkout URL is used directly.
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

        // Rewrite form action URLs so approve/abandon posts come back through
        // this proxy rather than going directly to localhost.
        const { getAppOrigin } = await import('@/lib/auth');
        const appOrigin = getAppOrigin();
        const rewritten = html
            .replace(
                /action="\/checkout\/approve/g,
                `action="${appOrigin}/api/billing/checkout-page/approve`,
            )
            .replace(
                /action="\/checkout\/abandon/g,
                `action="${appOrigin}/api/billing/checkout-page/abandon`,
            );

        return new Response(rewritten, {
            status: upstreamResponse.status,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
    });

    /** Proxies the approve form POST to the local billing server. */
    app.post('/api/billing/checkout-page/approve', async (context) => {
        const billingApiUrl = process.env.BC_UNIFIED_BILLING_API_URL;
        if (!billingApiUrl) return new Response('Not found', { status: 404 });

        // checkoutId arrives as a query param embedded in the rewritten form action.
        const checkoutId = new URL(context.req.url).searchParams.get('checkoutId');
        const upstream = new URL('/checkout/approve', billingApiUrl);
        if (checkoutId) upstream.searchParams.set('checkoutId', checkoutId);

        const upstreamResponse = await fetch(upstream.toString(), {
            method: 'POST',
            redirect: 'manual',
        });

        // The billing server redirects to the app's /api/billing/return after approve.
        const location = upstreamResponse.headers.get('location');
        if (location) {
            return new Response(null, { status: 302, headers: { Location: location } });
        }
        return new Response(await upstreamResponse.text(), { status: upstreamResponse.status });
    });

    /** Proxies the abandon form POST to the local billing server. */
    app.post('/api/billing/checkout-page/abandon', async (context) => {
        const billingApiUrl = process.env.BC_UNIFIED_BILLING_API_URL;
        if (!billingApiUrl) return new Response('Not found', { status: 404 });

        const checkoutId = new URL(context.req.url).searchParams.get('checkoutId');
        const upstream = new URL('/checkout/abandon', billingApiUrl);
        if (checkoutId) upstream.searchParams.set('checkoutId', checkoutId);

        const upstreamResponse = await fetch(upstream.toString(), {
            method: 'POST',
            redirect: 'manual',
        });

        const location = upstreamResponse.headers.get('location');
        if (location) {
            return new Response(null, { status: 302, headers: { Location: location } });
        }
        return new Response(await upstreamResponse.text(), { status: upstreamResponse.status });
    });
}
