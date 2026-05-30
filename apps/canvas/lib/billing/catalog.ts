/**
 * @module billing/catalog
 * Canvas billing catalog: plan tiers, feature entitlements, and pricing.
 *
 * This is the single source of truth for all billing logic in Canvas.
 * Route handlers, service helpers, and UI components read from this module
 * rather than hard-coding plan logic inline.
 *
 * `providerProductLevel` values are sourced from environment variables so the
 * same codebase works against BC sandbox and production without code changes.
 */
import {
    defineBillingCatalog,
    getPaidPlans,
    getPlan,
    resolveBillingProductLevel,
    type BillingCatalog,
} from '@arcane/billing';
import type { PlanFeatures, PlanTier } from '@/types';

/**
 * Bump this string whenever pricing or plan structure changes so audit logs
 * can reference the catalog version active at billing time.
 */
export const CANVAS_CATALOG_VERSION = '2026-05-27';

/** Bytes per GB, used to express media quotas in a human-readable way. */
const GB = 1_073_741_824;

/**
 * Feature entitlement matrix per plan tier.
 * Used server-side to gate actions and client-side for PlanGate components.
 *
 * maxPages: null = unlimited (fair use)
 * mediaQuotaBytes: 0 = no uploads
 * maxRevisions: 0 = no revision history
 */
export const CANVAS_PLAN_FEATURES: Record<PlanTier, PlanFeatures> = {
    free: {
        maxPages: 1,
        mediaUploads: false,
        mediaQuotaBytes: 0,
        bcProductBlocks: false,
        maxRevisions: 0,
        customHtml: false,
        customBlocks: false,
        removeBadge: false,
    },
    starter: {
        maxPages: 5,
        mediaUploads: true,
        mediaQuotaBytes: 0.5 * GB,
        bcProductBlocks: false,
        maxRevisions: 5,
        customHtml: false,
        customBlocks: false,
        removeBadge: false,
    },
    growth: {
        maxPages: 25,
        mediaUploads: true,
        mediaQuotaBytes: 2 * GB,
        bcProductBlocks: true,
        maxRevisions: 10,
        customHtml: false,
        customBlocks: false,
        removeBadge: true,
    },
    pro: {
        maxPages: null,
        mediaUploads: true,
        mediaQuotaBytes: 10 * GB,
        bcProductBlocks: true,
        maxRevisions: 20,
        customHtml: true,
        customBlocks: true,
        removeBadge: true,
    },
    agency: {
        maxPages: null,
        mediaUploads: true,
        mediaQuotaBytes: 20 * GB,
        bcProductBlocks: true,
        maxRevisions: 20,
        customHtml: true,
        customBlocks: true,
        removeBadge: true,
    },
};

export const canvasBillingCatalog = defineBillingCatalog<PlanTier, PlanFeatures>({
    appName: 'Canvas',
    appSlug: 'canvas',
    defaultCurrencyCode: 'USD',
    defaultInterval: 'MONTH',
    version: CANVAS_CATALOG_VERSION,
    plans: [
        {
            // Canvas has no per-channel pricing — all plans cover one store with
            // no channel add-ons. 'none' mode disables all channel logic.
            channelPolicy: { includedChannels: 1, mode: 'none' as const },
            description: 'Try Canvas on one page with basic blocks.',
            entitlements: CANVAS_PLAN_FEATURES.free,
            featureBullets: ['1 page', 'Basic blocks', 'Canvas badge on published pages'],
            isFree: true,
            key: 'free',
            label: 'Free',
            prices: {},
            rank: 0,
        },
        {
            channelPolicy: { includedChannels: 1, mode: 'none' as const },
            description: 'Edit up to 5 pages with media uploads, templates, and revision history.',
            entitlements: CANVAS_PLAN_FEATURES.starter,
            featureBullets: ['5 pages', '500MB media library', '5 revision history per page', 'Starter templates'],
            key: 'starter',
            label: 'Starter',
            prices: { MONTH: { amountCents: 1900, currencyCode: 'USD', interval: 'MONTH' } },
            providerProductLevel: process.env.BC_PLAN_ID_STARTER ?? 'starter',
            rank: 10,
        },
        {
            channelPolicy: { includedChannels: 1, mode: 'none' as const },
            description: 'Up to 25 pages with BC product blocks, countdown timers, and no badge.',
            entitlements: CANVAS_PLAN_FEATURES.growth,
            featureBullets: ['25 pages', 'BC product & category blocks', '2GB media', 'Remove Canvas badge'],
            key: 'growth',
            label: 'Growth',
            prices: { MONTH: { amountCents: 4900, currencyCode: 'USD', interval: 'MONTH' } },
            providerProductLevel: process.env.BC_PLAN_ID_GROWTH ?? 'growth',
            rank: 20,
        },
        {
            channelPolicy: { includedChannels: 1, mode: 'none' as const },
            description: 'Unlimited pages, custom HTML, reusable blocks, and 10GB media.',
            entitlements: CANVAS_PLAN_FEATURES.pro,
            featureBullets: ['Unlimited pages', 'Custom HTML block', 'Reusable custom blocks', '10GB media', '20 revisions per page'],
            key: 'pro',
            label: 'Pro',
            prices: { MONTH: { amountCents: 9900, currencyCode: 'USD', interval: 'MONTH' } },
            providerProductLevel: process.env.BC_PLAN_ID_PRO ?? 'pro',
            rank: 30,
        },
        {
            channelPolicy: { includedChannels: 1, mode: 'none' as const },
            description: 'Everything in Pro plus 20GB media and priority support for agencies.',
            entitlements: CANVAS_PLAN_FEATURES.agency,
            featureBullets: ['Everything in Pro', '20GB media', 'Priority support', 'Template export/import (coming soon)'],
            key: 'agency',
            label: 'Agency',
            prices: { MONTH: { amountCents: 19900, currencyCode: 'USD', interval: 'MONTH' } },
            providerProductLevel: process.env.BC_PLAN_ID_AGENCY ?? 'agency',
            rank: 40,
        },
    ],
});

/** Paid plan keys — used by billing routes to validate upgrade targets. */
export const PAID_PLAN_KEYS = getPaidPlans(canvasBillingCatalog).map(
    (plan) => plan.key,
) as Exclude<PlanTier, 'free'>[];

/** Human-readable label for each tier, used in UI and email copy. */
export const TIER_LABELS = Object.fromEntries(
    canvasBillingCatalog.plans.map((plan) => [plan.key, plan.label]),
) as Record<string, string>;

/** Marketing bullets per tier, used in billing page plan cards. */
export const PLAN_FEATURE_COPY = Object.fromEntries(
    canvasBillingCatalog.plans.map((plan) => [plan.key, plan.featureBullets]),
) as Record<string, string[]>;

/**
 * Validates and narrows an arbitrary value to a paid plan key.
 * Returns null for unknown keys, 'free', or non-string inputs.
 */
export function parsePaidPlanKey(value: unknown): Exclude<PlanTier, 'free'> | null {
    if (typeof value !== 'string') return null;
    const plan = getPlan(canvasBillingCatalog, value);
    return plan && !plan.isFree ? plan.key as Exclude<PlanTier, 'free'> : null;
}

/**
 * Maps a BC Unified Billing `productLevel` string to the internal PlanTier.
 * Bridge between BC's identifiers and Canvas's internal tier vocabulary.
 */
export function mapProductLevelToPlanTier(productLevel: string): PlanTier {
    return resolveBillingProductLevel(canvasBillingCatalog, productLevel).planKey;
}

export type CanvasBillingCatalog = BillingCatalog<PlanTier, PlanFeatures>;
