'use client';

import { Lock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

const TIER_LABELS: Record<string, string> = {
    free: 'Free', starter: 'Starter', pro: 'Pro', plus: 'Plus',
};

interface Props {
    minTier: string;
    locked: boolean;
}

export function TemplateTierBadge({ minTier, locked }: Props) {
    if (minTier === 'free') return null;

    return (
        <Badge
            variant={locked ? 'outline' : 'secondary'}
            className="flex items-center gap-1 text-xs"
        >
            {locked && <Lock className="size-2.5" />}
            {TIER_LABELS[minTier] ?? minTier}
        </Badge>
    );
}
