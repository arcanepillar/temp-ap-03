'use client';

import { Badge } from '@/components/ui/badge';
import { usePlan } from '@/hooks/use-plan';

const TIER_LABELS: Record<string, string> = {
    free: 'Free',
    starter: 'Starter',
    pro: 'Pro',
};

const TIER_VARIANTS: Record<string, 'default' | 'secondary' | 'outline'> = {
    free: 'outline',
    starter: 'secondary',
    pro: 'default',
};

/**
 * Small entitlement summary for the page header.
 */
export function PlanBadge() {
    const { data: plan, isLoading } = usePlan();

    if (isLoading || !plan) {
        return <div className="h-6 w-24 animate-pulse rounded-full bg-muted" />;
    }

    return (
        <div className="flex items-center gap-2">
            <Badge variant={TIER_VARIANTS[plan.tier] ?? 'outline'}>
                {TIER_LABELS[plan.tier] ?? plan.tier}
            </Badge>
            {plan.tier === 'free' && (
                <span className="text-xs text-muted-foreground">
                    {plan.remaining ?? 0} / 5 duplications remaining
                </span>
            )}
        </div>
    );
}
