'use client';

import { Badge } from '@/components/ui/badge';
import { usePlan } from '@/hooks/use-plan';

const TIER_LABELS: Record<string, string> = {
    free: 'Free',
    starter: 'Starter',
    pro: 'Pro',
    plus: 'Plus',
};

const TIER_VARIANTS: Record<string, 'default' | 'secondary' | 'outline'> = {
    free: 'outline',
    starter: 'secondary',
    pro: 'default',
    plus: 'default',
};

/**
 * Inline plan tier badge shown in the app header. Renders a pulse skeleton while the
 * plan is loading so the header layout doesn't shift. Reads plan state from `usePlan`
 * so it automatically updates when the plan changes without needing prop drilling.
 */
export function PlanBadge() {
    const { data: plan, isLoading } = usePlan();

    if (isLoading || !plan) {
        return <div className="h-6 w-16 animate-pulse rounded-full bg-muted" />;
    }

    return (
        <Badge variant={TIER_VARIANTS[plan.tier] ?? 'outline'}>
            {TIER_LABELS[plan.tier] ?? plan.tier}
        </Badge>
    );
}
