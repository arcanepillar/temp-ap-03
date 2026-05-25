import {
    canUseFeature,
    centsToDollars,
    getChannelAddonPriceCents,
    getPlan,
} from '@arcane/billing';
import type { PlanTier, PlanFeatures } from '../../types';
import {
    WIDGETS_PLAN_FEATURES,
    mapProductLevelToPlanTier,
    widgetsBillingCatalog,
} from '@/lib/billing/catalog';

/**
 * Canonical plan feature matrix. API route handlers and client gates both
 * derive their entitlement checks from this single source.
 */
export const PLAN_LIMITS: Record<PlanTier, PlanFeatures> = WIDGETS_PLAN_FEATURES;

export const PLAN_BASE_PRICES: Record<Exclude<PlanTier, 'free'>, number> = {
    starter: centsToDollars(getPlan(widgetsBillingCatalog, 'starter')?.prices.MONTH?.amountCents ?? 0),
    pro: centsToDollars(getPlan(widgetsBillingCatalog, 'pro')?.prices.MONTH?.amountCents ?? 0),
    plus: centsToDollars(getPlan(widgetsBillingCatalog, 'plus')?.prices.MONTH?.amountCents ?? 0),
};

export const CHANNEL_ADDON_RATE = 0.5;

export function getChannelAddonPrice(tier: PlanTier): number {
    if (tier === 'free') return 0;
    const plan = getPlan(widgetsBillingCatalog, tier);
    return plan ? centsToDollars(getChannelAddonPriceCents(plan, 'MONTH')) : 0;
}

/** Unknown or missing tiers default to free so callers fail closed. */
export function getPlanFeatures(tier: string): PlanFeatures {
    return PLAN_LIMITS[tier as PlanTier] ?? PLAN_LIMITS.free;
}

export function canPerformAction(
    tier: string,
    action: 'placementHistory' | 'premiumTemplates' | 'pageTemplates',
): boolean {
    return canUseFeature(widgetsBillingCatalog, tier, action);
}

/**
 * Returns the maximum number of concurrently enabled templates for a tier.
 * Returns null for unlimited (Plus). Free-tier stores failing closed return 2.
 */
export function getMaxEnabledTemplates(tier: string): number | null {
    return getPlanFeatures(tier).maxEnabledTemplates;
}

/**
 * Billing webhook payloads carry marketplace plan ids; the app stores only its own
 * normalized tier names.
 */
export function mapPlanIdToTier(planId: string): PlanTier {
    if (planId && process.env.BC_PLAN_ID_STARTER === planId) return 'starter';
    if (planId && process.env.BC_PLAN_ID_PRO === planId) return 'pro';
    if (planId && process.env.BC_PLAN_ID_PLUS === planId) return 'plus';
    return mapProductLevelToPlanTier(planId);
}
