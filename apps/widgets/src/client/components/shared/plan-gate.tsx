'use client';

import type { ReactNode } from 'react';
import { usePlan } from '@/hooks/use-plan';
import { UpgradePrompt } from './upgrade-prompt';
import type { PlanTier } from '@/types';

const TIER_RANK: Record<PlanTier, number> = { free: 0, starter: 1, pro: 2, plus: 3 };

interface Props {
    requiredTier: PlanTier;
    children: ReactNode;
    fallback?: ReactNode;
    message?: string;
}

/**
 * Client-side convenience gate for optional UI affordances. Server routes still enforce
 * the same entitlements before performing any privileged action.
 */
export function PlanGate({ requiredTier, children, fallback, message }: Props) {
    const { data: plan } = usePlan();

    if (!plan) return null;

    const currentRank = TIER_RANK[plan.tier as PlanTier] ?? 0;
    const requiredRank = TIER_RANK[requiredTier];

    if (currentRank >= requiredRank) return <>{children}</>;

    return (
        <>
            {fallback ?? (
                <UpgradePrompt
                    requiredTier={requiredTier === 'free' ? 'starter' : requiredTier === 'plus' ? 'pro' : requiredTier}
                    message={message}
                />
            )}
        </>
    );
}
