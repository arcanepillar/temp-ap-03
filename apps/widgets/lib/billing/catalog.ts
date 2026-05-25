import {
    defineBillingCatalog,
    getPaidPlans,
    getPlan,
    resolveBillingProductLevel,
    type BillingCatalog,
} from '@arcane/billing';
import type { PlanFeatures, PlanTier } from '@/types';

export const WIDGETS_CATALOG_VERSION = '2026-05-24';

export const WIDGETS_PLAN_FEATURES: Record<PlanTier, PlanFeatures> = {
    free: {
        maxChannels: 1,
        maxEnabledTemplates: 2,
        premiumTemplates: false,
        pageTemplates: false,
        placementHistory: false,
    },
    starter: {
        maxChannels: null,
        maxEnabledTemplates: 10,
        premiumTemplates: false,
        pageTemplates: false,
        placementHistory: true,
    },
    pro: {
        maxChannels: null,
        maxEnabledTemplates: 30,
        premiumTemplates: true,
        pageTemplates: true,
        placementHistory: true,
    },
    plus: {
        maxChannels: null,
        maxEnabledTemplates: null,
        premiumTemplates: true,
        pageTemplates: true,
        placementHistory: true,
    },
};

export const widgetsBillingCatalog = defineBillingCatalog<PlanTier, PlanFeatures>({
    appName: 'Widgets',
    appSlug: 'widgets',
    defaultCurrencyCode: 'USD',
    defaultInterval: 'MONTH',
    version: WIDGETS_CATALOG_VERSION,
    plans: [
        {
            channelPolicy: {
                freeMode: 'first_use_lock',
                includedChannels: 1,
                maxChannels: 1,
                mode: 'selected_with_addons',
            },
            description: 'Browse and enable up to 2 widget templates on one locked channel.',
            entitlements: WIDGETS_PLAN_FEATURES.free,
            featureBullets: ['Browse widget templates', 'Enable up to 2 templates on 1 channel', 'Create active placements'],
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
            description: 'Up to 10 enabled templates, placement history, and multi-channel add-ons.',
            entitlements: WIDGETS_PLAN_FEATURES.starter,
            featureBullets: ['Everything in Free', 'Enable up to 10 templates', 'Placement history', 'Multi-channel add-ons ($9.50/channel)'],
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
            description: 'Up to 30 templates, premium templates, and one-click page template installs.',
            entitlements: WIDGETS_PLAN_FEATURES.pro,
            featureBullets: ['Everything in Starter', 'Enable up to 30 templates', 'Premium template library', 'One-click page template installs', 'Multi-channel add-ons ($24.50/channel)'],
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
            description: 'Unlimited templates, all premium content, and page template installs.',
            entitlements: WIDGETS_PLAN_FEATURES.plus,
            featureBullets: ['Everything in Pro', 'Unlimited enabled templates', 'All premium templates', 'Multi-channel add-ons ($39.50/channel)'],
            key: 'plus',
            label: 'Plus',
            prices: { MONTH: { amountCents: 7900, currencyCode: 'USD', interval: 'MONTH' } },
            providerProductLevel: process.env.BC_PLAN_ID_PLUS ?? 'plus',
            rank: 30,
        },
    ],
});

export const PAID_PLAN_KEYS = getPaidPlans(widgetsBillingCatalog).map((plan) => plan.key) as Exclude<PlanTier, 'free'>[];

export const TIER_LABELS = Object.fromEntries(
    widgetsBillingCatalog.plans.map((plan) => [plan.key, plan.label]),
) as Record<string, string>;

export const PLAN_FEATURE_COPY = Object.fromEntries(
    widgetsBillingCatalog.plans.map((plan) => [plan.key, plan.featureBullets]),
) as Record<string, string[]>;

export function parsePaidPlanKey(value: unknown): Exclude<PlanTier, 'free'> | null {
    if (typeof value !== 'string') return null;
    const plan = getPlan(widgetsBillingCatalog, value);
    return plan && !plan.isFree ? plan.key as Exclude<PlanTier, 'free'> : null;
}

export function mapProductLevelToPlanTier(productLevel: string): PlanTier {
    return resolveBillingProductLevel(widgetsBillingCatalog, productLevel).planKey;
}

export type WidgetsBillingCatalog = BillingCatalog<PlanTier, PlanFeatures>;
