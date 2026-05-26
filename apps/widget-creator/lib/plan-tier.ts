import type { PlanTier } from '@/types';

export const TIER_RANK: Record<PlanTier, number> = { free: 0, starter: 1, pro: 2, plus: 3 };
export const TIER_LABELS: Record<PlanTier, string> = { free: 'Free', starter: 'Starter', pro: 'Pro', plus: 'Plus' };

/**
 * Returns true when `tier` meets or exceeds `required`. Fails closed by treating
 * an undefined tier as free so callers don't need null guards.
 */
export function meetsRequirement(tier: PlanTier | undefined, required: PlanTier): boolean {
    return (TIER_RANK[tier ?? 'free'] ?? 0) >= TIER_RANK[required];
}
