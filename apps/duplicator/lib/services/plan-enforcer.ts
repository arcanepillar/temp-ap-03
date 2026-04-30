import type { PlanTier, PlanFeatures } from '../../types';

/**
 * Canonical plan feature matrix shared by API enforcement and UI affordances.
 */
export const PLAN_LIMITS: Record<PlanTier, PlanFeatures> = {
    free: {
        maxDuplications: 5,
        selectiveWidgets: false,
        dragDrop: false,
        rearrange: false,
        multiDestination: false,
        maxChannels: 1,
    },
    starter: {
        maxDuplications: Infinity,
        selectiveWidgets: false,
        dragDrop: false,
        rearrange: false,
        multiDestination: false,
        maxChannels: null, // unlimited with add-ons
    },
    pro: {
        maxDuplications: Infinity,
        selectiveWidgets: true,
        dragDrop: true,
        rearrange: true,
        multiDestination: false,
        maxChannels: null,
    },
    plus: {
        maxDuplications: Infinity,
        selectiveWidgets: true,
        dragDrop: true,
        rearrange: true,
        multiDestination: true,
        maxChannels: null,
    },
};

// Additional channel pricing: 50% of the base plan rate.
export const PLAN_BASE_PRICES: Record<Exclude<PlanTier, 'free'>, number> = {
    starter: 19,
    pro: 49,
    plus: 79,
};

export const CHANNEL_ADDON_RATE = 0.5;

/**
 * Mirrors the marketplace pricing rule so the UI can show the merchant the same
 * add-on math that billing webhooks later persist.
 */
export function getChannelAddonPrice(tier: PlanTier): number {
    if (tier === 'free') return 0;
    return PLAN_BASE_PRICES[tier] * CHANNEL_ADDON_RATE;
}

/**
 * Unknown or missing tiers default to the free-plan feature set so callers fail closed.
 */
export function getPlanFeatures(tier: string): PlanFeatures {
    return PLAN_LIMITS[tier as PlanTier] ?? PLAN_LIMITS.free;
}

/**
 * Central feature gate used by both route handlers and client components.
 */
export function canPerformAction(
    tier: string,
    action: 'selective' | 'dragDrop' | 'rearrange' | 'history' | 'multiDestination',
): boolean {
    const features = getPlanFeatures(tier);
    switch (action) {
        case 'selective':         return features.selectiveWidgets;
        case 'dragDrop':          return features.dragDrop;
        case 'rearrange':         return features.rearrange;
        case 'multiDestination':  return features.multiDestination;
        case 'history':           return tier === 'starter' || tier === 'pro' || tier === 'plus';
        default:                  return false;
    }
}

/**
 * Billing webhook payloads carry marketplace plan ids; the app stores only its own
 * normalized tier names.
 */
export function mapPlanIdToTier(planId: string): PlanTier {
    const map: Record<string, PlanTier> = {};
    if (process.env.BC_PLAN_ID_STARTER) map[process.env.BC_PLAN_ID_STARTER] = 'starter';
    if (process.env.BC_PLAN_ID_PRO)     map[process.env.BC_PLAN_ID_PRO]     = 'pro';
    if (process.env.BC_PLAN_ID_PLUS)    map[process.env.BC_PLAN_ID_PLUS]    = 'plus';
    return map[planId] ?? 'free';
}
