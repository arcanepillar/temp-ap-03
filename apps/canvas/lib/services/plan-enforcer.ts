/**
 * @module services/plan-enforcer
 * Server-side feature gating for Canvas plan tiers.
 *
 * All entitlement checks must go through this module — never hard-code tier
 * names in route handlers or inline conditionals. This ensures billing catalog
 * changes propagate consistently across all enforcement points.
 */
import { canUseFeature, resolveBillingProductLevel } from '@arcane/billing';
import type { PlanFeatures, PlanTier } from '@/types';
import { CANVAS_PLAN_FEATURES, canvasBillingCatalog, mapProductLevelToPlanTier } from '@/lib/billing/catalog';

/** Re-exported for use in billing route wiring. */
export const mapPlanIdToTier = mapProductLevelToPlanTier;

/**
 * Returns the full feature entitlement set for a tier.
 * Unknown tiers fall back to 'free' so enforcement always fails closed.
 */
export function getPlanFeatures(tier: string): PlanFeatures {
    return CANVAS_PLAN_FEATURES[tier as PlanTier] ?? CANVAS_PLAN_FEATURES.free;
}

/**
 * Checks whether a store on the given tier may use a specific Canvas feature.
 * Centralised here so feature gates are consistent between API routes and UI.
 */
export function canUseCanvasFeature(
    tier: string,
    feature: keyof PlanFeatures,
): boolean {
    return canUseFeature(canvasBillingCatalog, tier, feature as string);
}

/**
 * Returns true if the store may manage the given number of pages.
 * Free: 1, Starter: 5, Growth: 25, Pro/Agency: unlimited (null).
 */
export function canManagePages(tier: string, currentPageCount: number): boolean {
    const features = getPlanFeatures(tier);
    if (features.maxPages === null) return true;
    return currentPageCount < features.maxPages;
}

/**
 * Returns true if the store may upload media on their current plan.
 */
export function canUploadMedia(tier: string): boolean {
    return getPlanFeatures(tier).mediaUploads;
}

/**
 * Returns the revision retention limit for a tier.
 * This is passed to `appendPageRevision` to control R2 snapshot pruning.
 */
export function getRevisionRetentionLimit(tier: string): number {
    return getPlanFeatures(tier).maxRevisions;
}

/**
 * Resolves a BC Unified Billing productLevel to a Canvas plan tier.
 * Used by webhook handler and checkout return reconciliation.
 */
export function resolvePlanFromProductLevel(productLevel: string): PlanTier {
    return resolveBillingProductLevel(canvasBillingCatalog, productLevel).planKey as PlanTier;
}
