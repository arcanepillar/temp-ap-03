import {
    canUseFeature,
    centsToDollars,
    getChannelAddonPriceCents,
    getPlan,
} from '@arcane/billing';
import type { PlanTier, PlanFeatures } from '../../types';
import {
    DUPLICATOR_PLAN_FEATURES,
    duplicatorBillingCatalog,
    mapProductLevelToPlanTier,
} from '@/lib/billing/catalog';

/**
 * Canonical plan feature matrix shared by API enforcement and UI affordances.
 */
export const PLAN_LIMITS: Record<PlanTier, PlanFeatures> = DUPLICATOR_PLAN_FEATURES;

// Additional channel pricing: 50% of the base plan rate.
export const PLAN_BASE_PRICES: Record<Exclude<PlanTier, 'free'>, number> = {
    starter: centsToDollars(getPlan(duplicatorBillingCatalog, 'starter')?.prices.MONTH?.amountCents ?? 0),
    pro: centsToDollars(getPlan(duplicatorBillingCatalog, 'pro')?.prices.MONTH?.amountCents ?? 0),
    plus: centsToDollars(getPlan(duplicatorBillingCatalog, 'plus')?.prices.MONTH?.amountCents ?? 0),
};

export const CHANNEL_ADDON_RATE = 0.5;

/**
 * Mirrors the marketplace pricing rule so the UI can show the merchant the same
 * add-on math that billing webhooks later persist.
 */
export function getChannelAddonPrice(tier: PlanTier): number {
    if (tier === 'free') return 0;
    const plan = getPlan(duplicatorBillingCatalog, tier);
    return plan ? centsToDollars(getChannelAddonPriceCents(plan, 'MONTH')) : 0;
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
    switch (action) {
        case 'selective':         return canUseFeature(duplicatorBillingCatalog, tier, 'selectiveWidgets');
        case 'dragDrop':          return canUseFeature(duplicatorBillingCatalog, tier, 'dragDrop');
        case 'rearrange':         return canUseFeature(duplicatorBillingCatalog, tier, 'rearrange');
        case 'multiDestination':  return canUseFeature(duplicatorBillingCatalog, tier, 'multiDestination');
        case 'history':           return getPlanFeatures(tier).maxDuplications === Infinity;
        default:                  return false;
    }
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
