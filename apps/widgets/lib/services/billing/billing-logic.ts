import {
    centsToDollars,
    classifyBillingChange as classifyCatalogBillingChange,
    getChannelAddonPriceCents,
    getPlan,
    quoteBillingPlan,
} from '@arcane/billing';
import { normalizeChannelIds } from '@/lib/utils';
import type { Plan } from '@/lib/generated/prisma/client';
import type { BillingChangeKind, BillingQuote, PlanTier } from '@/types';
import { widgetsBillingCatalog } from '@/lib/billing/catalog';

// ── Pricing ───────────────────────────────────────────────────────────────────

export function getBasePlanPrice(tier: Exclude<PlanTier, 'free'>): number {
    return centsToDollars(getPlan(widgetsBillingCatalog, tier)?.prices.MONTH?.amountCents ?? 0);
}

export function getAddonPricePerChannel(tier: Exclude<PlanTier, 'free'>): number {
    const plan = getPlan(widgetsBillingCatalog, tier);
    return plan ? centsToDollars(getChannelAddonPriceCents(plan, 'MONTH')) : 0;
}

export function quotePlan(
    tier: Exclude<PlanTier, 'free'>,
    channelIds: number[],
): BillingQuote {
    const quote = quoteBillingPlan(widgetsBillingCatalog, { channelIds, planKey: tier });

    return {
        addonPricePerChannel: centsToDollars(quote.addonPricePerChannelCents),
        basePrice: centsToDollars(quote.basePriceCents),
        channelIds: quote.channelIds,
        currencyCode: quote.currencyCode,
        interval: quote.interval,
        monthlyTotal: centsToDollars(quote.totalCents),
        providerProductLevel: quote.providerProductLevel,
        tier: quote.planKey as Exclude<PlanTier, 'free'>,
        trialDays: quote.trialDays,
    };
}

export function classifyBillingChange(
    currentPlan: Pick<Plan, 'activatedChannelIds' | 'channelCount' | 'subscriptionId' | 'tier'>,
    targetTier: PlanTier,
    targetChannelIds: number[],
): BillingChangeKind | null {
    return classifyCatalogBillingChange(
        widgetsBillingCatalog,
        {
            activatedChannelIds: currentPlan.activatedChannelIds,
            channelCount: currentPlan.channelCount,
            planKey: currentPlan.tier,
            subscriptionId: currentPlan.subscriptionId,
        },
        targetTier,
        normalizeChannelIds(targetChannelIds),
    );
}

export function getCheckoutDescription(quote: BillingQuote): string {
    return `${quote.tier} plan for ${quote.channelIds.length} channel${quote.channelIds.length === 1 ? '' : 's'}`;
}
