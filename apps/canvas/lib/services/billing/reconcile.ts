/**
 * @module services/billing/reconcile
 * Reconciles Canvas plan state from BigCommerce Unified Billing subscriptions
 * and webhook payloads.
 *
 * Two entry points:
 * - `syncPlanFromSubscription` — called on checkout return when we have a full
 *   BillingSubscription object from a BC API query.
 * - `syncPlanFromWebhookPayload` — called from the webhook handler when BC
 *   pushes a state change; uses a lightweight WebhookBillingState shape.
 *
 * Canvas does not have per-channel add-ons, so the channelCount/activatedChannelIds
 * complexity from Duplicator is absent here.
 */
import {
    completeBillingChange,
    getOrCreatePlan,
    getPendingBillingChangeForStore,
    updatePlanBillingState,
} from '@/lib/db';
import { dollarsToCents, getPlan, getPlanEntitlements, resolveBillingProductLevel } from '@arcane/billing';
import type { BillingStatus, BillingSubscription, PlanTier } from '@/types';
import { mapSubscriptionStatus } from './subscription';
import { enqueuePlatformSyncEvent, schedulePlatformSyncFlush } from '@/lib/platform-sync';
import { CANVAS_CATALOG_VERSION, canvasBillingCatalog } from '@/lib/billing/catalog';

export {
    mapBillingProductLevelToTier,
    mapSubscriptionStatus,
    selectActiveSubscription,
} from './subscription';

export interface WebhookBillingState {
    billingStatus: BillingStatus;
    currentPeriodEnd?: Date | null;
    subscriptionId: string | null;
    tier: PlanTier;
    trialEndsAt?: Date | null;
}

const APP_SLUG = 'canvas';
const APP_NAME = 'Canvas';

const toSnapshotEntitlements = (tier: string): Record<string, boolean | null | number | string> =>
    Object.fromEntries(
        Object.entries(getPlanEntitlements(canvasBillingCatalog, tier))
            .map(([key, value]) => [
                key,
                typeof value === 'number' && !Number.isFinite(value) ? null : value as boolean | number | string,
            ]),
    );

const getPlanPriceCents = (tier: string, subscription?: BillingSubscription | null) => {
    if (subscription?.pricePerInterval?.value !== undefined) {
        return dollarsToCents(subscription.pricePerInterval.value);
    }
    return getPlan(canvasBillingCatalog, tier)?.prices.MONTH?.amountCents ?? 0;
};

const getProviderProductLevel = (tier: string, subscription?: BillingSubscription | null) =>
    subscription?.productLevel
    || getPlan(canvasBillingCatalog, tier)?.providerProductLevel
    || tier;

async function enqueueSubscriptionSnapshot(
    storeHash: string,
    plan: {
        billingInterval?: string | null;
        billingStatus: string;
        catalogVersion?: string | null;
        currencyCode?: string | null;
        currentPeriodEnd?: Date | null;
        entitlementsJson?: unknown;
        priceCents?: number | null;
        providerProductLevel?: string | null;
        reconciliationStatus?: string | null;
        subscriptionId?: string | null;
        tier: string;
        trialEndsAt?: Date | null;
    },
) {
    if (!process.env.PLATFORM_API_URL || !process.env.PLATFORM_API_TOKEN) return;

    await enqueuePlatformSyncEvent('subscription', {
        appName: APP_NAME,
        appSlug: APP_SLUG,
        billingInterval: plan.billingInterval ?? undefined,
        catalogVersion: plan.catalogVersion ?? CANVAS_CATALOG_VERSION,
        currentPeriodEnd: plan.currentPeriodEnd?.toISOString(),
        currencyCode: plan.currencyCode ?? 'USD',
        entitlements: plan.entitlementsJson ?? toSnapshotEntitlements(plan.tier),
        externalId: plan.subscriptionId ?? undefined,
        planId: plan.tier,
        planKey: plan.tier,
        priceCents: plan.priceCents ?? 0,
        productLevel: plan.providerProductLevel ?? plan.tier,
        reconciliationStatus: plan.reconciliationStatus ?? 'ok',
        source: 'bigcommerce-unified-billing',
        status: plan.billingStatus,
        storeHash,
        trialEndsAt: plan.trialEndsAt?.toISOString(),
    });
    schedulePlatformSyncFlush();
}

/**
 * Reconciles plan state from a fresh BillingSubscription fetched from BC API.
 * Called on checkout return to confirm and apply the merchant's purchase.
 */
export async function syncPlanFromSubscription(
    storeHash: string,
    subscription: BillingSubscription | null,
) {
    const hasPaidAccess =
        subscription?.status === 'ACTIVE' || subscription?.status === 'TRIALING';

    if (!subscription || !hasPaidAccess) {
        const updated = await updatePlanBillingState(storeHash, {
            billingInterval: subscription?.billingInterval ?? null,
            billingStatus: subscription ? mapSubscriptionStatus(subscription.status) : 'cancelled',
            catalogVersion: CANVAS_CATALOG_VERSION,
            currencyCode: subscription?.pricePerInterval.currencyCode ?? 'USD',
            currentPeriodEnd: subscription?.currentPeriodEnd ? new Date(subscription.currentPeriodEnd) : null,
            entitlementsJson: toSnapshotEntitlements('free'),
            priceCents: 0,
            providerProductLevel: subscription?.productLevel || 'free',
            reconciliationStatus: 'ok',
            subscriptionId: subscription?.id ?? null,
            tier: 'free',
        });
        await enqueueSubscriptionSnapshot(storeHash, updated);
        return updated;
    }

    const resolution = resolveBillingProductLevel(canvasBillingCatalog, subscription.productLevel);
    const tier = resolution.planKey;

    const updated = await updatePlanBillingState(storeHash, {
        billingInterval: subscription.billingInterval,
        billingStatus: mapSubscriptionStatus(subscription.status),
        catalogVersion: CANVAS_CATALOG_VERSION,
        currencyCode: subscription.pricePerInterval.currencyCode,
        currentPeriodEnd: subscription.currentPeriodEnd ? new Date(subscription.currentPeriodEnd) : null,
        entitlementsJson: toSnapshotEntitlements(tier),
        priceCents: getPlanPriceCents(tier, subscription),
        providerProductLevel: getProviderProductLevel(tier, subscription),
        reconciliationStatus: resolution.reconciliationStatus,
        subscriptionId: subscription.id,
        tier,
    });
    await enqueueSubscriptionSnapshot(storeHash, updated);
    return updated;
}

/**
 * Applies billing state from a BC webhook payload. The webhook is authoritative
 * for status and tier; pending BillingChange rows are used to confirm completion.
 */
export async function syncPlanFromWebhookPayload(
    storeHash: string,
    payload: WebhookBillingState,
) {
    const [existingPlan, pendingChange] = await Promise.all([
        getOrCreatePlan(storeHash),
        getPendingBillingChangeForStore(storeHash),
    ]);

    const { billingStatus, currentPeriodEnd = null, trialEndsAt = null } = payload;

    if (!payload.subscriptionId || billingStatus === 'cancelled') {
        const updated = await updatePlanBillingState(storeHash, {
            billingInterval: existingPlan.billingInterval,
            billingStatus,
            cancelScheduledAt: null,
            catalogVersion: CANVAS_CATALOG_VERSION,
            currencyCode: existingPlan.currencyCode ?? 'USD',
            currentPeriodEnd,
            entitlementsJson: toSnapshotEntitlements('free'),
            priceCents: 0,
            providerProductLevel: 'free',
            reconciliationStatus: 'ok',
            subscriptionId: payload.subscriptionId,
            tier: 'free',
            trialEndsAt,
        });

        if (pendingChange) await completeBillingChange(pendingChange.id);
        await enqueueSubscriptionSnapshot(storeHash, updated);
        return updated;
    }

    const matchedPendingCheckout = Boolean(
        pendingChange
        && pendingChange.status === 'pending_checkout'
        && pendingChange.targetTier === payload.tier
        && (pendingChange.targetSubscriptionId === null || pendingChange.targetSubscriptionId === payload.subscriptionId),
    );

    const updated = await updatePlanBillingState(storeHash, {
        billingInterval: existingPlan.billingInterval,
        billingStatus,
        cancelScheduledAt: matchedPendingCheckout ? null : existingPlan.cancelScheduledAt,
        catalogVersion: CANVAS_CATALOG_VERSION,
        currencyCode: existingPlan.currencyCode ?? 'USD',
        currentPeriodEnd,
        entitlementsJson: toSnapshotEntitlements(payload.tier),
        priceCents: existingPlan.priceCents ?? getPlanPriceCents(payload.tier),
        providerProductLevel: getProviderProductLevel(payload.tier),
        reconciliationStatus: 'ok',
        subscriptionId: payload.subscriptionId,
        tier: payload.tier,
        trialEndsAt,
    });

    if (matchedPendingCheckout && pendingChange) {
        await completeBillingChange(pendingChange.id);
    }

    await enqueueSubscriptionSnapshot(storeHash, updated);
    return updated;
}
