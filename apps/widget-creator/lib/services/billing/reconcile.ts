/**
 * @module services/billing/reconcile
 *
 * Core billing reconciliation layer — the single place that translates BigCommerce subscription
 * data into Widget Creator's local plan/entitlement state. Called from two entry points:
 *
 * 1. `syncPlanFromSubscription` — driven by a live BC Unified Billing API response (e.g. on
 *    initial checkout or after a plan-change API call). Uses the full subscription object.
 *
 * 2. `syncPlanFromWebhookPayload` — driven by a BC billing webhook event (e.g.
 *    `store/app/subscription/activated`). Uses a flattened `WebhookBillingState` shape because
 *    webhooks carry less data than the subscription API response.
 *
 * Both paths update the local Plan record, enqueue a subscription snapshot to the Platform API
 * outbox, and fire-and-forget billing lifecycle notifications (email + CRM).
 *
 * Channel state handling:
 * - BC webhooks do NOT carry the merchant's channel selection from our checkout UI.
 * - When a webhook matches a pending BillingChange record (same tier + subscription ID),
 *   the saved target channel IDs from that record are promoted into the Plan.
 * - Otherwise the existing activatedChannelIds are retained (clipped to the new channel count).
 */
import {
    completeBillingChange,
    getOrCreatePlan,
    getPendingBillingChangeForStore,
    updatePlanBillingState,
} from '@/lib/db';
import {
    dollarsToCents,
    getPlan,
    getPlanEntitlements,
    resolveBillingProductLevel,
} from '@arcane/billing';
import type { BillingStatus, BillingSubscription, PlanTier } from '@/types';
import {
    mapSubscriptionStatus,
} from './subscription';
import { sendBillingLifecycleNotification } from './notifications';
import { enqueuePlatformSyncEvent, schedulePlatformSyncFlush } from '@/lib/platform-sync';
import {
    WIDGETS_CATALOG_VERSION,
    widgetsBillingCatalog,
} from '@/lib/billing/catalog';

export {
    mapBillingProductLevelToTier,
    mapSubscriptionStatus,
    selectActiveSubscription,
} from './subscription';

/** Flattened billing state shape carried by BC billing webhook payloads. */
export interface WebhookBillingState {
    billingStatus: BillingStatus;
    channelCount: number;
    currentPeriodEnd?: Date | null;
    subscriptionId: string | null;
    tier: PlanTier;
    trialEndsAt?: Date | null;
}

const APP_SLUG = 'widget-creator';
const APP_NAME = 'Widget Creator';

/**
 * Ensures channelCount is always at least 1. BC webhooks can send 0 or null for newly
 * activated plans before the merchant has configured channels.
 */
const normalizeChannelCount = (channelCount: number | null | undefined) =>
    Math.max(1, Number.isFinite(channelCount) ? Number(channelCount) : 1);

/**
 * Trims the existing activatedChannelIds list to fit within a new (lower) channel count.
 * Used when a downgrade webhook reduces the allowed channel count before the merchant
 * has explicitly deselected channels.
 */
const clipActivatedChannels = (channelIds: number[], channelCount: number) =>
    channelIds.slice(0, Math.max(0, channelCount));

/**
 * Converts plan entitlements into a JSON-serializable record for Platform API snapshots.
 * `Infinity` entitlement values (unlimited) are mapped to `null` because JSON has no
 * representation for infinity and the Platform API schema uses null to mean "unlimited".
 */
const toSnapshotEntitlements = (tier: string): Record<string, boolean | null | number | string> =>
    Object.fromEntries(
        Object.entries(getPlanEntitlements(widgetsBillingCatalog, tier))
            .map(([key, value]) => [
                key,
                typeof value === 'number' && !Number.isFinite(value) ? null : value as boolean | number | string,
            ]),
    );

/**
 * Resolves the plan price in cents for Platform API snapshots. Prefers the live subscription
 * price when available (which may differ from the catalog if the merchant locked in an older
 * price), falling back to the current catalog price for the tier.
 */
const getPlanPriceCents = (tier: string, subscription?: BillingSubscription | null) => {
    if (subscription?.pricePerInterval?.value !== undefined) {
        return dollarsToCents(subscription.pricePerInterval.value);
    }

    return getPlan(widgetsBillingCatalog, tier)?.prices.MONTH?.amountCents ?? 0;
};

/**
 * Resolves the BC marketplace product level string for a subscription. The subscription's
 * `productLevel` from the live API is preferred; the catalog's `providerProductLevel` is used
 * when the subscription carries no product level (e.g. webhook-only paths without API call).
 */
const getProviderProductLevel = (tier: string, subscription?: BillingSubscription | null) =>
    subscription?.productLevel
    || getPlan(widgetsBillingCatalog, tier)?.providerProductLevel
    || tier;

/**
 * Enqueues a subscription snapshot event to the Platform API outbox. This snapshot gives
 * the Platform API a current view of this store's plan tier, entitlements, and billing state
 * so cross-app features (e.g. campaign eligibility, companion app upsells) stay in sync.
 *
 * A no-op when PLATFORM_API_URL/TOKEN are not configured — safe for local dev and test environments.
 */
async function enqueueSubscriptionSnapshot(
    storeHash: string,
    plan: {
        activatedChannelIds?: number[];
        billingInterval?: string | null;
        billingStatus: string;
        catalogVersion?: string | null;
        currencyCode?: string | null;
        currentPeriodEnd?: Date | null;
        entitlementsJson?: unknown;
        priceCents?: number | null;
        providerProductLevel?: string | null;
        reconciliationStatus?: string | null;
        selectedChannelIds?: number[];
        subscriptionId?: string | null;
        tier: string;
        trialEndsAt?: Date | null;
    },
) {
    if (!process.env.PLATFORM_API_URL || !process.env.PLATFORM_API_TOKEN) {
        return;
    }

    await enqueuePlatformSyncEvent('subscription', {
        appName: APP_NAME,
        appSlug: APP_SLUG,
        billingInterval: plan.billingInterval ?? undefined,
        catalogVersion: plan.catalogVersion ?? WIDGETS_CATALOG_VERSION,
        currentPeriodEnd: plan.currentPeriodEnd?.toISOString(),
        currencyCode: plan.currencyCode ?? 'USD',
        entitlements: plan.entitlementsJson ?? toSnapshotEntitlements(plan.tier),
        externalId: plan.subscriptionId ?? undefined,
        planId: plan.tier,
        planKey: plan.tier,
        priceCents: plan.priceCents ?? 0,
        productLevel: plan.providerProductLevel ?? plan.tier,
        reconciliationStatus: plan.reconciliationStatus ?? 'ok',
        selectedChannelIds: plan.selectedChannelIds ?? plan.activatedChannelIds ?? [],
        source: 'bigcommerce-unified-billing',
        status: plan.billingStatus,
        storeHash,
        trialEndsAt: plan.trialEndsAt?.toISOString(),
    });
    schedulePlatformSyncFlush();
}

/**
 * Reconciles local plan state against a live BigCommerce subscription API response.
 * Called after a checkout completes or a plan-change API call is made — situations where
 * we have the full subscription object from the BC Billing API.
 *
 * Non-ACTIVE/TRIALING subscriptions are always collapsed back to free-plan state.
 * `activatedChannelIds` from options overrides the existing DB value when the caller knows
 * which channels the merchant just selected (e.g. after checkout confirmation).
 */
export async function syncPlanFromSubscription(
    storeHash: string,
    subscription: BillingSubscription | null,
    options?: {
        activatedChannelIds?: number[];
        cancelScheduledAt?: Date | null;
    },
) {
    const existingPlan = await getOrCreatePlan(storeHash);
    const hasPaidAccess =
        subscription?.status === 'ACTIVE' || subscription?.status === 'TRIALING';

    // Unified Billing is the source of truth for paid entitlement. Anything that is not
    // currently ACTIVE gets collapsed back to the local free-plan shape.
    if (!subscription || !hasPaidAccess) {
        const updated = await updatePlanBillingState(storeHash, {
            activatedChannelIds: [],
            billingInterval: subscription?.billingInterval ?? null,
            billingStatus: subscription ? mapSubscriptionStatus(subscription.status) : 'cancelled',
            cancelScheduledAt: options?.cancelScheduledAt ?? null,
            catalogVersion: WIDGETS_CATALOG_VERSION,
            channelCount: 1,
            currencyCode: subscription?.pricePerInterval.currencyCode ?? 'USD',
            currentPeriodEnd: subscription?.currentPeriodEnd ? new Date(subscription.currentPeriodEnd) : null,
            entitlementsJson: toSnapshotEntitlements('free'),
            // Clear both reminder flags so a returning merchant starts each new billing period fresh.
            lastTrialReminderSentAt: null,
            cancelReminderSentAt: null,
            priceCents: 0,
            providerProductLevel: subscription?.productLevel || 'free',
            reconciliationStatus: 'ok',
            subscriptionId: subscription?.id ?? null,
            tier: 'free',
        });
        await enqueueSubscriptionSnapshot(storeHash, updated);
        return updated;
    }

    const resolution = resolveBillingProductLevel(widgetsBillingCatalog, subscription.productLevel);
    const tier = resolution.planKey;
    const activatedChannelIds = options?.activatedChannelIds
        ?? existingPlan.activatedChannelIds;
    const channelCount = tier === 'free'
        ? 1
        : Math.max(1, activatedChannelIds.length || existingPlan.channelCount || 1);

    const updated = await updatePlanBillingState(storeHash, {
        activatedChannelIds: tier === 'free' ? [] : activatedChannelIds,
        billingInterval: subscription.billingInterval,
        billingStatus: mapSubscriptionStatus(subscription.status),
        cancelScheduledAt: options?.cancelScheduledAt ?? null,
        catalogVersion: WIDGETS_CATALOG_VERSION,
        channelCount,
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
 * Reconciles local plan state from a BigCommerce billing webhook payload.
 * Webhooks carry less information than the subscription API (no live pricing, no channel
 * selection), so this path reconstructs channel state by matching the event against a
 * pending BillingChange record when available.
 *
 * After reconciliation: completes any matched pending BillingChange, enqueues a Platform API
 * subscription snapshot, and fires lifecycle notifications (email + CRM) fire-and-forget.
 */
export async function syncPlanFromWebhookPayload(
    storeHash: string,
    payload: WebhookBillingState,
) {
    const [existingPlan, pendingChange] = await Promise.all([
        getOrCreatePlan(storeHash),
        getPendingBillingChangeForStore(storeHash),
    ]);

    const billingStatus = payload.billingStatus;
    const currentPeriodEnd = payload.currentPeriodEnd ?? null;
    const trialEndsAt = payload.trialEndsAt ?? null;

    // Snapshot pre-update state for transition detection
    const priorStatus = existingPlan.billingStatus ?? null;
    const priorTier = existingPlan.tier;

    // Cancellation webhooks and missing subscription ids both mean the store no longer has
    // a paid subscription to reconcile against, so clear paid-only local state in one place.
    if (!payload.subscriptionId || billingStatus === 'cancelled') {
        const updated = await updatePlanBillingState(storeHash, {
            activatedChannelIds: [],
            billingInterval: existingPlan.billingInterval,
            billingStatus,
            cancelScheduledAt: null,
            catalogVersion: WIDGETS_CATALOG_VERSION,
            channelCount: 1,
            currencyCode: existingPlan.currencyCode ?? 'USD',
            currentPeriodEnd,
            entitlementsJson: toSnapshotEntitlements('free'),
            // Clear both reminder flags so a returning merchant starts each new billing period fresh.
            lastTrialReminderSentAt: null,
            cancelReminderSentAt: null,
            priceCents: 0,
            providerProductLevel: 'free',
            reconciliationStatus: 'ok',
            subscriptionId: payload.subscriptionId,
            tier: 'free',
            trialEndsAt,
        });

        if (pendingChange) {
            await completeBillingChange(pendingChange.id);
        }

        await enqueueSubscriptionSnapshot(storeHash, updated);

        sendBillingLifecycleNotification({
            storeHash,
            oldStatus: priorStatus,
            newStatus: billingStatus,
            oldTier: priorTier,
            newTier: 'free',
            trialEndsAt,
            currentPeriodEnd,
        }).catch(() => { /* fire-and-forget */ });

        return updated;
    }

    // Webhooks tell us the purchased tier/subscription, but they do not carry the channel
    // selection that the merchant picked in our UI. When the webhook lines up with the most
    // recent pending checkout, promote the saved BillingChange target channels into Plan.
    const matchedPendingCheckout = Boolean(
        pendingChange
        && pendingChange.status === 'pending_checkout'
        && pendingChange.targetTier === payload.tier
        && (pendingChange.targetSubscriptionId === null || pendingChange.targetSubscriptionId === payload.subscriptionId),
    );

    const effectiveChannelCount = payload.tier === 'free'
        ? 1
        : normalizeChannelCount(
            matchedPendingCheckout
                ? pendingChange?.targetChannelIds.length
                : payload.channelCount || existingPlan.channelCount,
        );

    const activatedChannelIds = payload.tier === 'free'
        ? []
        : matchedPendingCheckout
            ? pendingChange?.targetChannelIds ?? []
            : clipActivatedChannels(existingPlan.activatedChannelIds, effectiveChannelCount);

    const updated = await updatePlanBillingState(storeHash, {
        activatedChannelIds,
        billingInterval: existingPlan.billingInterval,
        billingStatus,
        cancelScheduledAt: matchedPendingCheckout ? null : existingPlan.cancelScheduledAt,
        catalogVersion: WIDGETS_CATALOG_VERSION,
        channelCount: effectiveChannelCount,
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

    sendBillingLifecycleNotification({
        storeHash,
        oldStatus: priorStatus,
        newStatus: billingStatus,
        oldTier: priorTier,
        newTier: payload.tier,
        trialEndsAt,
        currentPeriodEnd,
    }).catch(() => { /* fire-and-forget */ });

    return updated;
}
