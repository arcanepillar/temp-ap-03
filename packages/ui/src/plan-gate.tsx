'use client';

import type { ReactNode } from 'react';

export type PlanTier = 'free' | 'starter' | 'pro' | 'plus';

const TIER_RANK: Record<PlanTier, number> = { free: 0, starter: 1, pro: 2, plus: 3 };

interface Props {
    /** The merchant's current plan tier. Treated as 'free' when undefined. */
    currentTier: PlanTier | undefined;
    requiredTier: PlanTier;
    children: ReactNode;
    /** Rendered when the tier requirement is not met. Defaults to null. */
    fallback?: ReactNode;
}

/**
 * Presentational plan gate. Renders `children` when `currentTier` meets or exceeds
 * `requiredTier`, otherwise renders `fallback`. No hooks — caller is responsible for
 * passing the current tier from their own plan hook.
 *
 * Server routes still enforce the same entitlements before performing any privileged
 * action — this gate is for UI affordances only.
 */
export function PlanGate({ currentTier, requiredTier, children, fallback = null }: Props) {
    const currentRank = TIER_RANK[currentTier ?? 'free'] ?? 0;
    const requiredRank = TIER_RANK[requiredTier];

    if (currentRank >= requiredRank) return <>{children}</>;

    return <>{fallback}</>;
}
