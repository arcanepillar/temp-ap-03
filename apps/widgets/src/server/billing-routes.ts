/**
 * @module server/billing-routes
 *
 * Registers BigCommerce Unified Billing routes for the Widgets app by delegating
 * to the shared `@arcane/billing-routes` package. App-specific dependencies
 * (DB, auth, plan catalog, reconciliation) are injected via `BillingRouteDeps`.
 *
 * Static imports are used intentionally: Vitest's `vi.mock` hoisting replaces
 * each module before this file is evaluated, ensuring test mocks are active.
 * Dynamic imports inside dep-object methods are NOT intercepted by Vitest when
 * invoked from the shared billing-routes package — static imports avoid this.
 */
import type { Hono } from 'hono';
import { registerBillingRoutes as registerSharedBillingRoutes } from '@arcane/billing-routes';
import { bigcommerceBillingClient } from '@/lib/services/billing/bigcommerce';
import { PAID_PLAN_KEYS, parsePaidPlanKey } from '@/lib/billing/catalog';
import { normalizeChannelIds } from '@/lib/utils';
import {
    getBasePlanPrice,
    getAddonPricePerChannel,
    classifyBillingChange,
    getCheckoutDescription,
    quotePlan,
} from '@/lib/services/billing/billing-logic';
import { mapPlanIdToTier } from '@/lib/services/plan-enforcer';
import { getSessionFromRequest, getBCVerify, getAppOrigin } from '@/lib/auth';
import {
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
} from '@/lib/db';
import { ensureMerchantAccountUuid } from '@/lib/services/billing/store-info';
import { selectActiveSubscription, syncPlanFromSubscription, syncPlanFromWebhookPayload } from '@/lib/services/billing/reconcile';
import { recordEvent } from '@/lib/events';

/** Registers all billing lifecycle routes on the Hono application instance. */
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
        lockFreeChannel,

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
            return ensureMerchantAccountUuid(accessToken ?? null, storeHash);
        },
        mapPlanIdToTier,
        selectActiveSubscription,
        async syncPlanFromSubscription(storeHash, subscription, opts) {
            return opts !== undefined
                ? syncPlanFromSubscription(storeHash, subscription, opts)
                : syncPlanFromSubscription(storeHash, subscription);
        },
        async syncPlanFromWebhookPayload(storeHash, payload) {
            return syncPlanFromWebhookPayload(storeHash, payload as Parameters<typeof syncPlanFromWebhookPayload>[1]);
        },

        // ── BC client ──────────────────────────────────────────────────────
        billingClient: bigcommerceBillingClient,

        // ── Events ────────────────────────────────────────────────────────
        // Cast the event type to string — the shared package's BillingRouteDeps interface
        // accepts string, but our local recordEvent is narrowed to the app's event union.
        async recordEvent(storeHash, event, data) {
            return recordEvent(storeHash, event as Parameters<typeof recordEvent>[1], data);
        },

        // ── Utilities ─────────────────────────────────────────────────────
        normalizeChannelIds,
    });
}
