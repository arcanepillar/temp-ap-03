/**
 * @module services/billing/billing-logic
 * Canvas billing pricing and checkout helpers.
 *
 * Canvas does not have per-channel add-ons — pricing is flat per plan tier.
 * This simplifies the billing logic compared to Duplicator.
 *
 * `CanvasBillingQuote` extends the shared `BillingQuote` interface required by
 * `@arcane/billing-routes`. The extra `basePrice` and `tier` fields are
 * Canvas-specific conveniences used by the checkout UI.
 */
import { centsToDollars, classifyBillingChange as classifyCatalogBillingChange, getPlan, quoteBillingPlan } from '@arcane/billing';
import type { BillingQuote } from '@arcane/billing-routes';
import type { Plan } from '@/lib/generated/prisma/client';
import type { BillingChangeKind, PlanTier } from '@/types';
import { canvasBillingCatalog } from '@/lib/billing/catalog';

/**
 * Canvas-specific billing quote.
 * Extends the shared BillingQuote interface (required by billing-routes)
 * with Canvas UI helpers.
 */
export interface CanvasBillingQuote extends BillingQuote {
    basePrice: number;
    tier: Exclude<PlanTier, 'free'>;
}

export function getBasePlanPrice(tier: Exclude<PlanTier, 'free'>): number {
    return centsToDollars(getPlan(canvasBillingCatalog, tier)?.prices.MONTH?.amountCents ?? 0);
}

/**
 * Canvas has no channel add-ons so this always returns 0.
 * Required by the shared billing-routes package interface.
 */
export function getAddonPricePerChannel(_tier: Exclude<PlanTier, 'free'>): number {
    return 0;
}

export function quotePlan(
    tier: Exclude<PlanTier, 'free'>,
    channelIds: number[],
): CanvasBillingQuote {
    // Canvas quotes ignore channel count — pass a single placeholder channel
    // so the shared billing package can compute the quote without errors.
    const quote = quoteBillingPlan(canvasBillingCatalog, {
        channelIds: channelIds.length > 0 ? channelIds : [1],
        planKey: tier,
    });

    return {
        // Required by BillingQuote (billing-routes interface).
        channelIds: quote.channelIds,
        currencyCode: quote.currencyCode as 'USD',
        interval: 'MONTH',
        monthlyTotal: centsToDollars(quote.totalCents),
        providerProductLevel: quote.providerProductLevel,
        trialDays: quote.trialDays,
        // Canvas UI extras — not part of the shared interface.
        basePrice: centsToDollars(quote.basePriceCents),
        tier: quote.planKey as Exclude<PlanTier, 'free'>,
    };
}

export function classifyBillingChange(
    currentPlan: Pick<Plan, 'subscriptionId' | 'tier'>,
    targetTier: PlanTier,
    targetChannelIds: number[],
): BillingChangeKind | null {
    return classifyCatalogBillingChange(
        canvasBillingCatalog,
        {
            activatedChannelIds: [],
            channelCount: 1,
            planKey: currentPlan.tier,
            subscriptionId: currentPlan.subscriptionId,
        },
        targetTier,
        targetChannelIds,
    ) as BillingChangeKind | null;
}

export function getCheckoutDescription(quote: CanvasBillingQuote): string {
    return `Canvas ${quote.tier} plan`;
}
