/**
 * @module billing/catalog
 *
 * Single source of truth for Widget Creator's plan catalog. Defines all tiers
 * (free/starter/pro/plus), their feature entitlements, channel policies, and
 * pricing. Every other module that needs plan limits or pricing should derive
 * from this catalog via the `@arcane/billing` helpers rather than hard-coding values.
 *
 * `providerProductLevel` values are read from env vars so the same catalog
 * works across dev (with fake IDs) and production (with real BC marketplace IDs).
 */
import {
    defineBillingCatalog,
    getPaidPlans,
    getPlan,
    resolveBillingProductLevel,
    type BillingCatalog,
} from '@arcane/billing';
import type { PlanFeatures, PlanTier } from '@/types';

/** Semver-style catalog version. Bump when plan prices or features change so reconciliation can detect stale snapshots. */
export const WIDGET_CREATOR_CATALOG_VERSION = '2026-05-16';

export const WIDGET_CREATOR_PLAN_FEATURES: Record<PlanTier, PlanFeatures> = {
    free: {
        importExport: false,
        maxChannels: 1,
        maxPublishedTemplates: 1,
        merchantTemplates: true,
        placementHistory: false,
        rollback: false,
        versionHistoryLimit: 0,
    },
    starter: {
        importExport: false,
        maxChannels: null,
        maxPublishedTemplates: 5,
        merchantTemplates: true,
        placementHistory: true,
        rollback: true,
        versionHistoryLimit: 3,
    },
    pro: {
        importExport: true,
        maxChannels: null,
        maxPublishedTemplates: 25,
        merchantTemplates: true,
        placementHistory: true,
        rollback: true,
        versionHistoryLimit: 25,
    },
    plus: {
        importExport: true,
        maxChannels: null,
        maxPublishedTemplates: 100,
        merchantTemplates: true,
        placementHistory: true,
        rollback: true,
        versionHistoryLimit: 100,
    },
};

export const widgetCreatorBillingCatalog = defineBillingCatalog<PlanTier, PlanFeatures>({
    appName: 'Widget Creator',
    appSlug: 'widget-creator',
    defaultCurrencyCode: 'USD',
    defaultInterval: 'MONTH',
    version: WIDGET_CREATOR_CATALOG_VERSION,
    plans: [
        {
            channelPolicy: {
                freeMode: 'first_use_lock',
                includedChannels: 1,
                maxChannels: 1,
                mode: 'selected_with_addons',
            },
            description: 'Create and publish one custom widget on one locked channel.',
            entitlements: WIDGET_CREATOR_PLAN_FEATURES.free,
            featureBullets: ['1 published custom widget', 'Unlimited edits', '1 channel'],
            isFree: true,
            key: 'free',
            label: 'Free',
            prices: {},
            rank: 0,
        },
        {
            channelPolicy: {
                addonPriceCents: { MONTH: 600 },
                includedChannels: 1,
                maxChannels: null,
                mode: 'selected_with_addons',
            },
            description: 'More custom widgets with lightweight version history.',
            entitlements: WIDGET_CREATOR_PLAN_FEATURES.starter,
            featureBullets: ['5 published widgets', 'Last 3 versions', 'Multi-channel add-ons'],
            key: 'starter',
            label: 'Starter',
            prices: { MONTH: { amountCents: 1200, currencyCode: 'USD', interval: 'MONTH' } },
            providerProductLevel: process.env.BC_PLAN_ID_STARTER ?? 'starter',
            rank: 10,
        },
        {
            channelPolicy: {
                addonPriceCents: { MONTH: 1450 },
                includedChannels: 1,
                maxChannels: null,
                mode: 'selected_with_addons',
            },
            description: 'Advanced widget creation with import/export and deeper history.',
            entitlements: WIDGET_CREATOR_PLAN_FEATURES.pro,
            featureBullets: ['25 published widgets', 'Last 25 versions', 'Import and export'],
            key: 'pro',
            label: 'Pro',
            prices: { MONTH: { amountCents: 2900, currencyCode: 'USD', interval: 'MONTH' } },
            providerProductLevel: process.env.BC_PLAN_ID_PRO ?? 'pro',
            rank: 20,
        },
        {
            channelPolicy: {
                addonPriceCents: { MONTH: 3450 },
                includedChannels: 1,
                maxChannels: null,
                mode: 'selected_with_addons',
            },
            description: 'High-volume custom widget creation for larger storefronts.',
            entitlements: WIDGET_CREATOR_PLAN_FEATURES.plus,
            featureBullets: ['100 published widgets', 'Last 100 versions', 'Import and export'],
            key: 'plus',
            label: 'Plus',
            prices: { MONTH: { amountCents: 6900, currencyCode: 'USD', interval: 'MONTH' } },
            providerProductLevel: process.env.BC_PLAN_ID_PLUS ?? 'plus',
            rank: 30,
        },
    ],
});

/** Ordered list of non-free plan keys, used for route validation. */
export const PAID_PLAN_KEYS = getPaidPlans(widgetCreatorBillingCatalog).map((plan) => plan.key) as Exclude<PlanTier, 'free'>[];

/** Human-readable tier labels keyed by plan key, used by billing UI components. */
export const TIER_LABELS = Object.fromEntries(
    widgetCreatorBillingCatalog.plans.map((plan) => [plan.key, plan.label]),
) as Record<string, string>;

/** Short marketing bullet strings shown on plan cards in the billing selector. */
export const PLAN_FEATURE_COPY = Object.fromEntries(
    widgetCreatorBillingCatalog.plans.map((plan) => [plan.key, plan.featureBullets]),
) as Record<string, string[]>;

/**
 * Validates and returns a paid plan key from an arbitrary incoming value (e.g.
 * a request body field). Returns null if the value is not a recognised paid plan
 * key so route handlers can reject invalid input with a 400 before touching the DB.
 */
export function parsePaidPlanKey(value: unknown): Exclude<PlanTier, 'free'> | null {
    if (typeof value !== 'string') return null;
    const plan = getPlan(widgetCreatorBillingCatalog, value);
    return plan && !plan.isFree ? plan.key as Exclude<PlanTier, 'free'> : null;
}

/**
 * Maps a BigCommerce marketplace product level string to the app's internal
 * PlanTier. Used during webhook processing where BC sends `productLevel`
 * rather than the app's tier keys.
 */
export function mapProductLevelToPlanTier(productLevel: string): PlanTier {
    return resolveBillingProductLevel(widgetCreatorBillingCatalog, productLevel).planKey;
}

export type WidgetCreatorBillingCatalog = BillingCatalog<PlanTier, PlanFeatures>;

// Backward-compatible aliases while copied Widgets modules are narrowed to Widget Creator.
export const WIDGETS_CATALOG_VERSION = WIDGET_CREATOR_CATALOG_VERSION;
export const WIDGETS_PLAN_FEATURES = WIDGET_CREATOR_PLAN_FEATURES;
export const widgetsBillingCatalog = widgetCreatorBillingCatalog;
