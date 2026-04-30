import type { PlanTier, PlanFeatures } from '../../types';

/**
 * Canonical plan feature matrix. API route handlers and client gates both
 * derive their entitlement checks from this single source.
 */
export const PLAN_LIMITS: Record<PlanTier, PlanFeatures> = {
    free: {
        maxChannels: 1,
        merchantTemplates: false,
        placementHistory: false,
    },
    starter: {
        maxChannels: null,
        merchantTemplates: false,
        placementHistory: true,
    },
    pro: {
        maxChannels: null,
        merchantTemplates: false,
        placementHistory: true,
    },
    plus: {
        maxChannels: null,
        merchantTemplates: true,
        placementHistory: true,
    },
};

export const PLAN_BASE_PRICES: Record<Exclude<PlanTier, 'free'>, number> = {
    starter: 19,
    pro: 49,
    plus: 79,
};

export const CHANNEL_ADDON_RATE = 0.5;

export function getChannelAddonPrice(tier: PlanTier): number {
    if (tier === 'free') return 0;
    return PLAN_BASE_PRICES[tier] * CHANNEL_ADDON_RATE;
}

/** Unknown or missing tiers default to free so callers fail closed. */
export function getPlanFeatures(tier: string): PlanFeatures {
    return PLAN_LIMITS[tier as PlanTier] ?? PLAN_LIMITS.free;
}

export function canPerformAction(
    tier: string,
    action: 'merchantTemplates' | 'placementHistory',
): boolean {
    const features = getPlanFeatures(tier);
    return features[action] ?? false;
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
