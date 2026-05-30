/**
 * @module server/billing-routes
 *
 * Registers BigCommerce Unified Billing routes for the Widget Creator app by
 * delegating to the shared `@arcane/billing-routes` package. App-specific
 * dependencies (DB, auth, plan catalog, reconciliation) are injected via
 * `BillingRouteDeps` so the shared router stays decoupled from any particular
 * app's Prisma schema or catalog shape.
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
            return syncPlanFromWebhookPayload(storeHash, payload as Parameters<typeof syncPlanFromWebhookPayload>[1]);
        },

        // ── BC client ──────────────────────────────────────────────────────
        billingClient: bigcommerceBillingClient,

        // ── Events ────────────────────────────────────────────────────────
        recordEvent,

        // ── Utilities ─────────────────────────────────────────────────────
        normalizeChannelIds,
    });
}
