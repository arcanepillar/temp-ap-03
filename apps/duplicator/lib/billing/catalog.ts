/**
 * @module billing/catalog
 * Defines the Duplicator billing catalog: plan tiers, feature gates, pricing,
 * and channel-add-on policy.
 *
 * This is the single source of truth for everything billing-related in the
 * Duplicator app. Route handlers, service helpers, and UI components all
 * read from this module rather than hard-coding plan logic inline.
 *
 * `providerProductLevel` values are sourced from environment variables so the
 * same codebase can target both BC sandbox and production billing plans without
 * code changes. They fall back to the plain tier name for local development
 * where `BC_PLAN_ID_*` vars are not set.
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
 * Monotonically increasing catalog version. Bump this string whenever the
 * pricing or plan structure changes so audit logs can reference the catalog
 * version that was active when a billing event occurred.
 */
export const DUPLICATOR_CATALOG_VERSION = '2026-05-10';

/**
 * Feature entitlement matrix for each plan tier. Used by `plan-enforcer.ts`
 * to gate server-side actions and by client `PlanGate` components to
 * conditionally render or lock UI affordances.
 *
 * `maxChannels: null` means unlimited; `maxDuplications: Infinity` means
 * no quota enforcement is needed beyond the free-tier counter.
 */
export const DUPLICATOR_PLAN_FEATURES: Record<PlanTier, PlanFeatures> = {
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
        maxChannels: null,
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

export const duplicatorBillingCatalog = defineBillingCatalog<PlanTier, PlanFeatures>({
    appName: 'Duplicator',
    appSlug: 'duplicator',
    defaultCurrencyCode: 'USD',
    defaultInterval: 'MONTH',
    version: DUPLICATOR_CATALOG_VERSION,
    plans: [
        {
            channelPolicy: {
                freeMode: 'first_use_lock',
                includedChannels: 1,
                maxChannels: 1,
                mode: 'selected_with_addons',
            },
            description: 'Try Duplicator on one channel with five total duplications.',
            entitlements: DUPLICATOR_PLAN_FEATURES.free,
            featureBullets: ['5 total duplications', '1 locked channel', 'Full page copy'],
            isFree: true,
            key: 'free',
            label: 'Free',
            prices: {},
            rank: 0,
        },
        {
            channelPolicy: {
                addonPriceCents: { MONTH: 950 },
                includedChannels: 1,
                maxChannels: null,
                mode: 'selected_with_addons',
            },
            description: 'Unlimited duplications, history, restore, and paid multi-channel add-ons.',
            entitlements: DUPLICATOR_PLAN_FEATURES.starter,
            featureBullets: ['Unlimited duplications', 'Multi-channel add-ons', 'Duplication history'],
            key: 'starter',
            label: 'Starter',
            prices: { MONTH: { amountCents: 1900, currencyCode: 'USD', interval: 'MONTH' } },
            providerProductLevel: process.env.BC_PLAN_ID_STARTER ?? 'starter',
            rank: 10,
        },
        {
            channelPolicy: {
                addonPriceCents: { MONTH: 2450 },
                includedChannels: 1,
                maxChannels: null,
                mode: 'selected_with_addons',
            },
            description: 'Advanced widget selection, drag-and-drop rearrange, layouts, compare, and SEO copy.',
            entitlements: DUPLICATOR_PLAN_FEATURES.pro,
            featureBullets: ['Everything in Starter', 'Selective widget copy', 'Drag-and-drop reorder'],
            key: 'pro',
            label: 'Pro',
            prices: { MONTH: { amountCents: 4900, currencyCode: 'USD', interval: 'MONTH' } },
            providerProductLevel: process.env.BC_PLAN_ID_PRO ?? 'pro',
            rank: 20,
        },
        {
            channelPolicy: {
                addonPriceCents: { MONTH: 3950 },
                includedChannels: 1,
                maxChannels: null,
                mode: 'selected_with_addons',
            },
            description: 'Multi-page destination workflows on top of every Pro feature.',
            entitlements: DUPLICATOR_PLAN_FEATURES.plus,
            featureBullets: ['Everything in Pro', 'Multi-page destinations', 'Per-page save progress'],
            key: 'plus',
            label: 'Plus',
            prices: { MONTH: { amountCents: 7900, currencyCode: 'USD', interval: 'MONTH' } },
            providerProductLevel: process.env.BC_PLAN_ID_PLUS ?? 'plus',
            rank: 30,
        },
    ],
});

/** Convenience list of plan keys that require a paid subscription. */
export const PAID_PLAN_KEYS = getPaidPlans(duplicatorBillingCatalog).map((plan) => plan.key) as Exclude<PlanTier, 'free'>[];

/** Human-readable label for each plan tier (e.g. `'Pro'`). Used in UI and email copy. */
export const TIER_LABELS = Object.fromEntries(
    duplicatorBillingCatalog.plans.map((plan) => [plan.key, plan.label]),
) as Record<string, string>;

/** Marketing feature bullets for each plan tier, used in the billing page plan cards. */
export const PLAN_FEATURE_COPY = Object.fromEntries(
    duplicatorBillingCatalog.plans.map((plan) => [plan.key, plan.featureBullets]),
) as Record<string, string[]>;

/**
 * Validates and narrows an arbitrary value to a paid plan key.
 * Returns `null` for unknown keys, the `'free'` key, or non-string inputs.
 * Used when deserializing the `planKey` field from billing request bodies.
 */
export function parsePaidPlanKey(value: unknown): Exclude<PlanTier, 'free'> | null {
    if (typeof value !== 'string') return null;
    const plan = getPlan(duplicatorBillingCatalog, value);
    return plan && !plan.isFree ? plan.key as Exclude<PlanTier, 'free'> : null;
}

/**
 * Maps a BC Unified Billing `productLevel` string to the internal `PlanTier`.
 * The product level is stored on the `BillingSubscription` and included in
 * webhook payloads; this function is the bridge between BC's identifiers and
 * the app's internal tier vocabulary.
 *
 * @param productLevel - The `productLevel` value from a BC subscription or webhook
 */
export function mapProductLevelToPlanTier(productLevel: string): PlanTier {
    return resolveBillingProductLevel(duplicatorBillingCatalog, productLevel).planKey;
}

export type DuplicatorBillingCatalog = BillingCatalog<PlanTier, PlanFeatures>;
