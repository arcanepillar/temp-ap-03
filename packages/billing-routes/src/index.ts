/**
 * @module @arcane/billing-routes
 *
 * Shared BigCommerce Unified Billing route handlers for Arcane & Pillar embedded apps.
 *
 * All three apps (duplicator, widgets, widget-creator) implement the same 11 billing
 * lifecycle routes against the same BC Unified Billing API. This package extracts that
 * shared logic into a single `registerBillingRoutes` factory so fixes and improvements
 * apply to all apps at once.
 *
 * App-specific dependencies (DB access, auth, plan catalog lookups, reconciliation) are
 * injected via `BillingRouteDeps` so this package has no `@/` path alias imports and
 * can be consumed by any Hono app in the monorepo.
 *
 * Usage:
 * ```ts
 * import { registerBillingRoutes } from '@arcane/billing-routes';
 * registerBillingRoutes(app, deps);
 * ```
 */
import { randomUUID } from 'node:crypto';
import type { Hono } from 'hono';
import type { BillingClient, BillingSubscription } from '@arcane/bigcommerce-billing';

// ─── Types injected by each app ─────────────────────────────────────────────

/** Normalised plan row as stored in each app's DB. */
export interface PlanRow {
    tier: string;
    billingStatus: string;
    subscriptionId: string | null;
    channelCount: number;
    activatedChannelIds: number[];
    trialEndsAt: Date | null;
    currentPeriodEnd: Date | null;
    cancelScheduledAt: Date | null;
    lockedChannelId: number | null;
}

/** Billing change record as stored in each app's DB. */
export interface BillingChangeRow {
    id: number;
    storeHash: string;
    status: string;
    kind: string;
    checkoutUrl: string | null;
    effectiveAt: Date | null;
    redirectNonce: string;
    targetChannelIds: number[];
    targetTier: string | null;
    targetSubscriptionId: string | null;
}

/** Pricing quote computed by the app's billing logic. */
export interface BillingQuote {
    channelIds: number[];
    currencyCode: 'USD';
    interval: 'MONTH' | 'ANNUAL' | 'QUARTER' | 'SEMIANNUAL' | 'ONCE';
    monthlyTotal: number;
    providerProductLevel?: string | null;
    trialDays?: number;
}

/** Minimal session shape — apps provide a getter that returns this. */
export interface BillingSession {
    storeHash: string;
    accessToken?: string | null;
}

/** Billing change input for DB creation — required fields only. */
export interface CreateBillingChangeInput {
    billingInterval?: string;
    currencyCode?: 'USD';
    effectiveAt?: Date;
    kind: string;
    quotedAmount: number;
    redirectNonce: string;
    status: string;
    storeHash: string;
    targetChannelIds: number[];
    targetSubscriptionId?: string | null;
    targetTier?: string;
}

/**
 * All app-specific dependencies injected into the shared billing router.
 * Each app provides concrete implementations backed by its own Prisma client
 * and catalog, keeping the shared routes decoupled from any specific DB schema.
 */
export interface BillingRouteDeps {
    // ── Auth ────────────────────────────────────────────────────────────────
    /** Returns the authenticated session for the incoming request. */
    getSession(request: Request): Promise<BillingSession>;
    /** Returns the JWT verifier for incoming BC webhook payloads. */
    getBCVerify(body: { signed_payload_jwt: string }): unknown | Promise<unknown>;
    /** Returns the origin URL of this app (used to build redirect URLs). */
    getAppOrigin(): string | Promise<string>;

    // ── DB ──────────────────────────────────────────────────────────────────
    getOrCreatePlan(storeHash: string): Promise<PlanRow>;
    getPendingBillingChangeForStore(storeHash: string): Promise<BillingChangeRow | null>;
    getStoreBillingIdentity(storeHash: string): Promise<{ merchantAccountUuid: string | null; subscriptionId: string | null }>;
    getBillingChangeByNonce(nonce: string): Promise<BillingChangeRow | null>;
    createBillingChange(input: CreateBillingChangeInput): Promise<BillingChangeRow>;
    markBillingChangeCheckout(id: number, checkout: { checkoutId: string; checkoutUrl: string; subscriptionId: string | null }): Promise<unknown>;
    completeBillingChange(id: number): Promise<unknown>;
    abandonBillingChange(id: number, reason: string): Promise<unknown>;
    failBillingChange(id: number, reason: string): Promise<unknown>;
    updatePlanBillingState(storeHash: string, update: Partial<PlanRow>): Promise<unknown>;
    lockFreeChannel(storeHash: string, channelId: number): Promise<unknown>;

    // ── Billing logic (app-specific catalog) ────────────────────────────────
    /** Validates and returns the plan key, or null if invalid. */
    parsePaidPlanKey(key: string | undefined): string | null;
    /** Returns all valid paid plan keys (for error messages). */
    getPaidPlanKeys(): string[];
    /** Quotes the cost of a plan for the given channel set. */
    quotePlan(tier: string, channelIds: number[]): BillingQuote;
    /** Classifies the kind of billing change being requested. */
    classifyBillingChange(plan: PlanRow, tier: string, channelIds: number[]): string | null;
    /** Builds the human-readable checkout description shown on the BC payment page. */
    getCheckoutDescription(quote: BillingQuote): string;
    /** Returns the base monthly price for the given tier. */
    getBasePlanPrice(tier: string): number;
    /** Returns the per-channel add-on price for the given tier. */
    getAddonPricePerChannel(tier: string): number;

    // ── Reconciliation (app-specific plan mapping) ───────────────────────────
    /** Resolves or creates the merchant's BC account UUID. */
    ensureMerchantAccountUuid(accessToken: string | null | undefined, storeHash: string): Promise<string>;
    /** Maps a BC plan_id to an app tier string. */
    mapPlanIdToTier(planId: string): string;
    /** Selects the most relevant active subscription from a list. */
    selectActiveSubscription(subscriptions: BillingSubscription[]): BillingSubscription | undefined | null | Promise<BillingSubscription | undefined | null>;
    /** Reconciles the app DB plan from a live BC subscription object. */
    syncPlanFromSubscription(storeHash: string, subscription: BillingSubscription, opts?: { activatedChannelIds?: number[] }): Promise<unknown>;
    /** Reconciles the app DB plan from an incoming BC billing webhook payload. */
    syncPlanFromWebhookPayload(storeHash: string, payload: WebhookSyncPayload): Promise<unknown>;

    // ── BC billing API client ────────────────────────────────────────────────
    billingClient: BillingClient;

    // ── Optional events ──────────────────────────────────────────────────────
    /** Fire-and-forget analytics/event recording. No-op if not provided. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recordEvent?(storeHash: string, event: string, data: any): void;

    // ── Utility ─────────────────────────────────────────────────────────────
    /** Normalises a raw channelIds array, filtering invalid entries. */
    normalizeChannelIds(ids: number[]): number[];

    // ── Optional: Duplicator-only checkout URL rewriting ─────────────────────
    /**
     * When set, checkout URLs pointing to localhost/127.x are rewritten to this
     * base URL. Only the duplicator needs this for Chrome Private Network Access
     * workarounds in local dev.
     */
    rewriteLocalCheckoutUrl?: (checkoutUrl: string) => string;
}

/** Normalised billing status used when reconciling from webhook payloads. */
export type BillingStatus = 'active' | 'cancelled' | 'past_due' | 'trialing' | 'suspended';

/** Payload shape passed to syncPlanFromWebhookPayload. */
export interface WebhookSyncPayload {
    billingStatus: BillingStatus;
    channelCount: number;
    currentPeriodEnd: Date | null;
    subscriptionId: string | null;
    tier: string;
    trialEndsAt: Date | null;
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/** HTTP error for use inside route handlers. */
class HttpError extends Error {
    constructor(public readonly status: number, message: string) {
        super(message);
        this.name = 'HttpError';
    }
}

const createHttpError = (status: number, message: string) => new HttpError(status, message);

const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' },
        status,
    });

const redirectResponse = (url: URL, status = 302) =>
    new Response(null, { headers: { location: url.toString() }, status });

const errorResponse = (_ctx: unknown, error: unknown) => {
    // Check for HttpError (package-internal) or any error with a status property (cross-package errors).
    const httpError = error instanceof HttpError ? error : null;
    const statusFromProp = (error && typeof error === 'object' && 'status' in error && typeof (error as { status: unknown }).status === 'number')
        ? (error as { status: number }).status
        : null;
    const status = httpError?.status ?? statusFromProp ?? 500;
    const message = error instanceof Error ? error.message : 'An unexpected error occurred.';
    return jsonResponse({ message }, status);
};

/**
 * Maps raw BC billing status strings (case-insensitive) to the canonical union.
 * Defaults to 'active' for unknown values so a new BC status string doesn't
 * silently break anything — it degrades to the most permissive state.
 */
const normalizeBillingStatus = (status?: string): BillingStatus => {
    switch ((status ?? 'active').toLowerCase()) {
        case 'cancelled': return 'cancelled';
        case 'past_due': return 'past_due';
        case 'trialing': return 'trialing';
        case 'suspended': return 'suspended';
        default: return 'active';
    }
};

const parseDate = (value?: string | null) => (value ? new Date(value) : null);

/**
 * Builds the post-checkout redirect URL back to the app home page with a `?billing=` param.
 * Includes `?context=store/<storeHash>` so the SPA can restore session context on the
 * return URL without triggering a new BC OAuth callback.
 */
const buildAppRedirect = (appOrigin: string, storeHash: string, status: 'success' | 'abandoned') => {
    const url = new URL('/', appOrigin);
    url.searchParams.set('billing', status);
    url.searchParams.set('context', `store/${storeHash}`);
    return url;
};

// ─── Route registration ───────────────────────────────────────────────────────

/**
 * Registers all 11 BigCommerce Unified Billing lifecycle routes on the Hono app.
 *
 * Routes registered:
 * - GET  /api/billing/status               — current plan + pricing snapshot
 * - GET  /api/billing/upgrade              — legacy redirect for old upgrade link format
 * - POST /api/billing/webhook              — BC billing webhook receiver (verifies JWT)
 * - GET  /api/billing/return               — BC checkout return URL handler
 * - POST /api/billing/checkout             — creates a new BC Unified Billing checkout
 * - POST /api/billing/schedule-change      — schedules a deferred downgrade/channel reduction
 * - POST /api/billing/apply-scheduled-change — converts pending scheduled change to checkout
 * - POST /api/billing/cancel-scheduled-change — voids a pending scheduled change
 * - POST /api/billing/cancel               — cancels the active BC subscription
 * - POST /api/billing/free-channel         — locks the free plan to a specific channel
 * - POST /api/billing/clear-pending-checkout — abandons a stalled pending checkout
 */
export function registerBillingRoutes(app: Hono, deps: BillingRouteDeps) {
    const {
        getSession,
        getBCVerify,
        getAppOrigin,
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
        lockFreeChannel,
        parsePaidPlanKey,
        getPaidPlanKeys,
        quotePlan,
        classifyBillingChange,
        getCheckoutDescription,
        getBasePlanPrice,
        getAddonPricePerChannel,
        ensureMerchantAccountUuid,
        mapPlanIdToTier,
        selectActiveSubscription,
        syncPlanFromSubscription,
        syncPlanFromWebhookPayload,
        billingClient,
        normalizeChannelIds,
        rewriteLocalCheckoutUrl,
        recordEvent,
    } = deps;

    app.get('/api/billing/status', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const [plan, pendingChange] = await Promise.all([
                getOrCreatePlan(session.storeHash),
                getPendingBillingChangeForStore(session.storeHash),
            ]);

            const tier = plan.tier;
            const paidTier = parsePaidPlanKey(tier) ?? null;
            const basePrice = paidTier ? getBasePlanPrice(paidTier) : 0;
            const addonPrice = paidTier ? getAddonPricePerChannel(paidTier) : 0;
            const extraChannels = Math.max(0, plan.channelCount - 1);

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
                    checkoutUrl: pendingChange.checkoutUrl && rewriteLocalCheckoutUrl
                        ? rewriteLocalCheckoutUrl(pendingChange.checkoutUrl)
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
        const requestUrl = new URL(context.req.url);
        const redirect = new URL('/', await getAppOrigin());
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

            const payload = await getBCVerify({ signed_payload_jwt: body.signed_payload_jwt }) as {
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

            const change = await getBillingChangeByNonce(nonce);

            if (!change) throw createHttpError(404, 'Unknown billing checkout.');
            if (change.status === 'completed') {
                return redirectResponse(buildAppRedirect(await getAppOrigin(), change.storeHash, 'success'));
            }
            if (change.status !== 'pending_checkout') {
                return redirectResponse(buildAppRedirect(await getAppOrigin(), change.storeHash, 'abandoned'));
            }

            const subscriptions = await billingClient.listSubscriptionsByStore(change.storeHash);
            const activeSubscription = await selectActiveSubscription(subscriptions);
            const hasPaidAccess =
                activeSubscription?.status === 'ACTIVE' || activeSubscription?.status === 'TRIALING';

            if (!activeSubscription || !hasPaidAccess) {
                await abandonBillingChange(change.id, 'No active subscription was found when checkout returned.');
                return redirectResponse(buildAppRedirect(await getAppOrigin(), change.storeHash, 'abandoned'));
            }

            await syncPlanFromSubscription(change.storeHash, activeSubscription, {
                activatedChannelIds: change.targetChannelIds,
            });
            await completeBillingChange(change.id);

            return redirectResponse(buildAppRedirect(await getAppOrigin(), change.storeHash, 'success'));
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/billing/checkout', async (context) => {
        try {
            const session = await getSession(context.req.raw);
            const body = await context.req.json() as { planKey?: string; tier?: string; channelIds?: unknown[] };
            const tier = parsePaidPlanKey(body?.planKey ?? body?.tier);
            if (!tier) throw createHttpError(400, `planKey must be one of: ${getPaidPlanKeys().join(', ')}.`);

            const channelIds = normalizeChannelIds(Array.isArray(body?.channelIds) ? body.channelIds as number[] : []);
            if (channelIds.length === 0) throw createHttpError(400, 'channelIds must contain at least one channel.');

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

            const merchantAccountUuid = await ensureMerchantAccountUuid(session.accessToken, session.storeHash);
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
                const returnUrl = `${await getAppOrigin()}/api/billing/return?nonce=${encodeURIComponent(redirectNonce)}`;
                const rawCheckout = await billingClient.createCheckout({
                    accountId: merchantAccountUuid,
                    currencyCode: quote.currencyCode,
                    description: getCheckoutDescription(quote),
                    interval: quote.interval,
                    price: quote.monthlyTotal,
                    productLevel: quote.providerProductLevel ?? tier,
                    redirectUrl: returnUrl,
                    scopeId: session.storeHash,
                    scopeType: 'STORE',
                    subscriptionId: identity.subscriptionId ?? undefined,
                    ...(!identity.subscriptionId && quote.trialDays !== undefined ? { trialDays: quote.trialDays } : {}),
                });

                // Allow apps to rewrite checkout URLs for local dev environments
                // (e.g. duplicator rewrites localhost URLs to bypass Chrome Private Network Access).
                const checkout = rewriteLocalCheckoutUrl
                    ? { ...rawCheckout, checkoutUrl: rewriteLocalCheckoutUrl(rawCheckout.checkoutUrl) }
                    : rawCheckout;

                await markBillingChangeCheckout(change.id, checkout);
                recordEvent?.(session.storeHash, 'billing.checkout', {
                    channelCount: quote.channelIds.length,
                    kind,
                    tier,
                });

                return jsonResponse({
                    changeId: change.id,
                    checkoutId: checkout.checkoutId,
                    checkoutUrl: checkout.checkoutUrl,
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
            const body = await context.req.json() as { planKey?: string; tier?: string; channelIds?: unknown[] };
            const tier = String(body?.planKey ?? body?.tier ?? '');
            const channelIds = normalizeChannelIds(Array.isArray(body?.channelIds) ? body.channelIds as number[] : []);

            if (tier === 'free') throw createHttpError(409, 'Use /api/billing/cancel to return to the free plan.');
            const paidTier = parsePaidPlanKey(tier);
            if (!paidTier) throw createHttpError(400, `planKey must be one of: ${getPaidPlanKeys().join(', ')}.`);
            if (channelIds.length === 0) throw createHttpError(400, 'channelIds must contain at least one channel.');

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

            const subscriptions = await billingClient.listSubscriptionsByStore(session.storeHash);
            const activeSubscription = await selectActiveSubscription(subscriptions);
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

            const merchantAccountUuid = await ensureMerchantAccountUuid(session.accessToken, session.storeHash);
            const targetPlanKey = parsePaidPlanKey(change.targetTier);
            if (!targetPlanKey) {
                throw createHttpError(409, 'Scheduled billing change target plan is no longer valid.');
            }

            const quote = quotePlan(targetPlanKey, change.targetChannelIds);
            const rawCheckout = await billingClient.createCheckout({
                accountId: merchantAccountUuid,
                currencyCode: quote.currencyCode,
                description: getCheckoutDescription(quote),
                interval: quote.interval,
                price: quote.monthlyTotal,
                productLevel: quote.providerProductLevel ?? targetPlanKey,
                redirectUrl: `${await getAppOrigin()}/api/billing/return?nonce=${encodeURIComponent(change.redirectNonce)}`,
                scopeId: session.storeHash,
                scopeType: 'STORE',
                subscriptionId,
            });

            const checkout = rewriteLocalCheckoutUrl
                ? { ...rawCheckout, checkoutUrl: rewriteLocalCheckoutUrl(rawCheckout.checkoutUrl) }
                : rawCheckout;

            await markBillingChangeCheckout(change.id, checkout);

            return jsonResponse({
                changeId: change.id,
                checkoutId: checkout.checkoutId,
                checkoutUrl: checkout.checkoutUrl,
                kind: change.kind,
            });
        } catch (error) {
            return errorResponse(context, error);
        }
    });

    app.post('/api/billing/cancel-scheduled-change', async (context) => {
        try {
            const session = await getSession(context.req.raw);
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

            const result = await billingClient.cancelSubscription(plan.subscriptionId);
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
}
