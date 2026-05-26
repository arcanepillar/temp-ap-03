'use client';

import Link from '@/lib/navigation';
import { Lock } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { useAppShell } from '@/context/app-shell';
import { useSession } from '@/context/session';
import type { PlanTier } from '@/types';
import { TIER_LABELS, meetsRequirement } from '@/lib/plan-tier';

interface Props {
    title: string;
    description: string;
    icon: LucideIcon;
    href: string;
    requiredTier: PlanTier;
    comingSoon?: boolean;
}

/**
 * Clickable feature card on the home grid. Locked cards (insufficient plan tier)
 * redirect to /billing instead of the feature route and render at full opacity with
 * a tier badge so they look upgradeable rather than broken/disabled.
 */
export function FeatureCard({ title, description, icon: Icon, href, requiredTier, comingSoon }: Props) {
    const { plan } = useAppShell();
    const { withContext } = useSession();

    const isFree = requiredTier === 'free';
    const locked = !isFree && !meetsRequirement(plan?.tier, requiredTier);
    const destination = comingSoon ? null : locked ? withContext('/billing') : withContext(href);

    const content = (
        <div
            className={cn(
                'group relative flex flex-col gap-3 rounded-xl border border-border bg-card p-5 transition-all',
                !comingSoon && 'hover:border-primary/50 hover:shadow-sm cursor-pointer',
                comingSoon && 'opacity-60',
            )}
        >
            <div className="flex items-start justify-between">
                <div className={cn(
                    'flex size-10 items-center justify-center rounded-lg transition-colors',
                    locked || comingSoon ? 'bg-muted' : 'bg-primary/10 group-hover:bg-primary/15',
                )}>
                    <Icon className={cn('size-5', locked || comingSoon ? 'text-foreground' : 'text-primary')} />
                </div>
                <div className="flex items-center gap-1.5">
                    {comingSoon ? (
                        <Badge variant="outline" className="text-[10px]">Soon</Badge>
                    ) : locked ? (
                        <>
                            <Lock className="size-3 text-muted-foreground" />
                            <Badge variant="outline" className="text-[10px]">
                                {TIER_LABELS[requiredTier]}
                            </Badge>
                        </>
                    ) : !isFree ? (
                        <Badge variant="secondary" className="text-[10px]">
                            {TIER_LABELS[requiredTier]}
                        </Badge>
                    ) : null}
                </div>
            </div>
            <div>
                <p className="text-sm font-semibold">{title}</p>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{description}</p>
            </div>
        </div>
    );

    if (!destination) return content;

    return <Link href={destination}>{content}</Link>;
}
