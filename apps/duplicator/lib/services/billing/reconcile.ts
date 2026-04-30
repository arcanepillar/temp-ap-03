import {
    completeBillingChange,
    getOrCreatePlan,
    getPendingBillingChangeForStore,
    updatePlanBillingState,
} from '@/lib/db';
import type { BillingStatus, BillingSubscription, PlanTier } from '@/types';
import {
    mapBillingProductLevelToTier,
    mapSubscriptionStatus,
} from './subscription';

export {
    mapBillingProductLevelToTier,
    mapSubscriptionStatus,
    selectActiveSubscription,
} from './subscription';

export interface WebhookBillingState {
    billingStatus: BillingStatus;
    channelCount: number;
    currentPeriodEnd?: Date | null;
    subscriptionId: string | null;
    tier: PlanTier;
    trialEndsAt?: Date | null;
}

const normalizeChannelCount = (channelCount: number | null | undefined) =>
    Math.max(1, Number.isFinite(channelCount) ? Number(channelCount) : 1);

const clipActivatedChannels = (channelIds: number[], channelCount: number) =>
    channelIds.slice(0, Math.max(0, channelCount));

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
        return updatePlanBillingState(storeHash, {
            activatedChannelIds: [],
            billingStatus: subscription ? mapSubscriptionStatus(subscription.status) : 'cancelled',
            cancelScheduledAt: options?.cancelScheduledAt ?? null,
            channelCount: 1,
            currentPeriodEnd: subscription?.currentPeriodEnd ? new Date(subscription.currentPeriodEnd) : null,
            subscriptionId: subscription?.id ?? null,
            tier: 'free',
        });
    }

    const tier = mapBillingProductLevelToTier(subscription.productLevel);
    const activatedChannelIds = options?.activatedChannelIds
        ?? existingPlan.activatedChannelIds;
    const channelCount = tier === 'free'
        ? 1
        : Math.max(1, activatedChannelIds.length || existingPlan.channelCount || 1);

    return updatePlanBillingState(storeHash, {
        activatedChannelIds: tier === 'free' ? [] : activatedChannelIds,
        billingStatus: mapSubscriptionStatus(subscription.status),
        cancelScheduledAt: options?.cancelScheduledAt ?? null,
        channelCount,
        currentPeriodEnd: subscription.currentPeriodEnd ? new Date(subscription.currentPeriodEnd) : null,
        subscriptionId: subscription.id,
        tier,
    });
}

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

    // Cancellation webhooks and missing subscription ids both mean the store no longer has
    // a paid subscription to reconcile against, so clear paid-only local state in one place.
    if (!payload.subscriptionId || billingStatus === 'cancelled') {
        const updated = await updatePlanBillingState(storeHash, {
            activatedChannelIds: [],
            billingStatus,
            cancelScheduledAt: null,
            channelCount: 1,
            currentPeriodEnd,
            subscriptionId: payload.subscriptionId,
            tier: 'free',
            trialEndsAt,
        });

        if (pendingChange) {
            await completeBillingChange(pendingChange.id);
        }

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
        billingStatus,
        cancelScheduledAt: matchedPendingCheckout ? null : existingPlan.cancelScheduledAt,
        channelCount: effectiveChannelCount,
        currentPeriodEnd,
        subscriptionId: payload.subscriptionId,
        tier: payload.tier,
        trialEndsAt,
    });

    if (matchedPendingCheckout && pendingChange) {
        await completeBillingChange(pendingChange.id);
    }

    return updated;
}
