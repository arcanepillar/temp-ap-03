import { CHANNEL_ADDON_RATE, PLAN_BASE_PRICES } from '../plan-enforcer';
import { normalizeChannelIds } from '@/lib/utils';
import type { Plan } from '@/lib/generated/prisma/client';
import type { BillingChangeKind, BillingQuote, PlanTier } from '@/types';

// ── Pricing ───────────────────────────────────────────────────────────────────

export function getBasePlanPrice(tier: Exclude<PlanTier, 'free'>): number {
    return PLAN_BASE_PRICES[tier];
}

export function getAddonPricePerChannel(tier: Exclude<PlanTier, 'free'>): number {
    return getBasePlanPrice(tier) * CHANNEL_ADDON_RATE;
}

export function quotePlan(
    tier: Exclude<PlanTier, 'free'>,
    channelIds: number[],
): BillingQuote {
    const normalizedChannelIds = normalizeChannelIds(channelIds);
    const basePrice = getBasePlanPrice(tier);
    const addonPricePerChannel = getAddonPricePerChannel(tier);
    const extraChannels = Math.max(0, normalizedChannelIds.length - 1);

    return {
        addonPricePerChannel,
        basePrice,
        channelIds: normalizedChannelIds,
        currencyCode: 'USD',
        interval: 'MONTH',
        monthlyTotal: basePrice + extraChannels * addonPricePerChannel,
        tier,
    };
}

// ── Change classification ─────────────────────────────────────────────────────

const TIER_RANK: Record<PlanTier, number> = {
    free: 0,
    starter: 1,
    pro: 2,
    plus: 3,
};

export function classifyBillingChange(
    currentPlan: Pick<Plan, 'activatedChannelIds' | 'channelCount' | 'subscriptionId' | 'tier'>,
    targetTier: PlanTier,
    targetChannelIds: number[],
): BillingChangeKind | null {
    const normalizedTargetChannels = normalizeChannelIds(targetChannelIds);
    const currentTier = (currentPlan.tier as PlanTier) ?? 'free';
    const currentRank = TIER_RANK[currentTier] ?? 0;
    const targetRank = TIER_RANK[targetTier] ?? 0;
    const currentChannelCount =
        currentTier === 'free'
            ? 1
            : currentPlan.activatedChannelIds.length > 0
              ? currentPlan.activatedChannelIds.length
              : currentPlan.channelCount;
    const targetChannelCount = targetTier === 'free' ? 1 : normalizedTargetChannels.length;

    if (!currentPlan.subscriptionId && targetTier !== 'free') {
        return 'initial_purchase';
    }

    if (targetRank > currentRank) {
        return 'upgrade';
    }

    if (targetRank < currentRank) {
        return 'downgrade';
    }

    if (targetChannelCount > currentChannelCount) {
        return 'add_channels';
    }

    if (targetChannelCount < currentChannelCount) {
        return 'remove_channels';
    }

    return null;
}
